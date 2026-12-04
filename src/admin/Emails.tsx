import { useEffect, useMemo, useRef, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { firebase } from '../lib/firebase';
import type { EmailPreset } from './parts';
import { dateTime, dayLabel, errorMessage, type Activity, type AdminProfile, type Inquiry, type Person } from './shared';

/**
 * The Emails tab: everything sent to and from this person as one thread
 * (emails from the admin, the automatic confirmation, and their replies,
 * which arrive through functions/src/received.ts), with the composer under
 * it. Quick starts fill the composer; admins can save their own.
 */

type Entry = Activity & { inquiryId: string };

interface QuickStart {
  id: string;
  name: string;
  subject: string;
  body: string;
  includeBooking: boolean;
  includeQuestionnaire: boolean;
  /** Saved by an admin (deletable), not built in. */
  saved?: boolean;
}

const BUILT_IN: QuickStart[] = [
  {
    id: 'talk',
    name: "Thanks, let's talk",
    subject: 'Thanks for reaching out',
    body: "Hi {first},\n\nThanks for telling us about your idea. I'd love to hear more. Pick a time that suits you with the button below and we can talk it through.\n\n",
    includeBooking: true,
    includeQuestionnaire: false,
  },
  {
    id: 'questions',
    name: 'Pre-call questions',
    subject: 'A few questions before we talk',
    body: "Hi {first},\n\nTo make the most of our conversation, could you answer a few quick questions beforehand? The button below opens them on a private page. Short answers are perfect, and skip anything you're not sure about.\n\nThanks!",
    includeBooking: false,
    includeQuestionnaire: true,
  },
  {
    id: 'checkin',
    name: 'Checking in',
    subject: 'Checking in',
    body: "Hi {first},\n\nJust checking in on your idea. Is it still on your mind? I'm happy to answer any questions, or you can pick a time to talk with the button below.\n\n",
    includeBooking: true,
    includeQuestionnaire: false,
  },
  {
    id: 'after',
    name: 'After our call',
    subject: 'Thanks for your time today',
    body: "Hi {first},\n\nThanks for your time today. Here's what we talked about and what happens next:\n\n- \n\nLet me know if I missed anything.\n\n",
    includeBooking: false,
    includeQuestionnaire: false,
  },
];

const BUTTON_TAGS: Record<string, string> = {
  '[Answer the questions button]': 'Answer the questions',
  '[Book a call button]': 'Book a call',
};

/** Splits the "[Book a call button]" tags the server appends into labels. */
function splitButtons(text: string): { body: string; buttons: string[] } {
  const m = text.match(/\n*((?:\[[^\]\n]+ button\]\s*)+)$/);
  if (!m) return { body: text, buttons: [] };
  const buttons = (m[1].match(/\[[^\]]+ button\]/g) ?? []).map((t) => BUTTON_TAGS[t] ?? t.slice(1, -1));
  return { body: text.slice(0, m.index).trimEnd(), buttons };
}

const fill = (text: string, i: Inquiry) =>
  text.replace(/\{first\}/g, i.name.split(/\s+/)[0]).replace(/\{company\}/g, i.company || 'your company');

interface Message {
  key: string;
  side: 'us' | 'them' | 'auto';
  who: string;
  at: Date | null;
  subject: string;
  body: string;
  buttons: string[];
  inquiryId: string;
  messageId?: string;
  note?: string;
}

export default function Emails({
  person: p,
  inquiry: current,
  entries,
  requestLabel,
  profile,
  onProfile,
  preset,
  composeKey,
  focus,
  onSent,
}: {
  person: Person;
  inquiry: Inquiry;
  entries: Entry[];
  requestLabel: ((inquiryId: string) => string) | null;
  profile: AdminProfile;
  onProfile: (p: Partial<AdminProfile>) => void;
  preset: EmailPreset | null;
  /** Changes when the composer should start over (a new preset, or after sending). */
  composeKey: number;
  /** Bring the composer into view (it was opened from another tab). */
  focus: boolean;
  onSent: () => void;
}) {
  const first = p.name.split(/\s+/)[0];
  const [showAll, setShowAll] = useState(false);
  const [saved, setSaved] = useState<QuickStart[]>([]);

  useEffect(
    () =>
      onSnapshot(collection(firebase().db, 'emailTemplates'), (snap) =>
        setSaved(
          snap.docs
            .map((d) => ({ id: d.id, saved: true, ...(d.data() as Omit<QuickStart, 'id' | 'saved'>) }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        ),
      ),
    [],
  );

  const messages = useMemo(() => {
    const list: Message[] = entries
      .filter((e) => e.type === 'email' || e.type === 'reply')
      .map((e) => {
        if (e.type === 'reply')
          return {
            key: `${e.inquiryId}-${e.id}`,
            side: 'them' as const,
            who: e.fromName || p.name,
            at: e.at?.toDate() ?? null,
            subject: e.subject ?? '',
            body: e.text,
            buttons: [],
            inquiryId: e.inquiryId,
            messageId: e.messageId,
          };
        const { body, buttons } = splitButtons(e.text);
        const mine = e.by.toLowerCase() === profile.email.toLowerCase();
        return {
          key: `${e.inquiryId}-${e.id}`,
          side: e.auto ? ('auto' as const) : ('us' as const),
          who: e.auto ? 'Automatic email' : mine ? `${profile.displayName || 'You'} (you)` : e.by.split('@')[0],
          at: e.at?.toDate() ?? null,
          subject: e.subject ?? '',
          body,
          buttons,
          inquiryId: e.inquiryId,
        };
      });
    // Requests from before confirmations were logged: show that one was sent.
    for (const i of p.inquiries) {
      if (i.emails?.confirmation && !entries.some((e) => e.auto && e.inquiryId === i.id))
        list.push({
          key: `${i.id}-confirmation`,
          side: 'auto',
          who: 'Automatic email',
          at: i.createdAt?.toDate() ?? null,
          subject: `Confirmation of their ${i.intent === 'call' ? 'call request' : 'idea'}`,
          body: '',
          buttons: [],
          inquiryId: i.id,
          note: 'Sent when they reached out. No copy was kept for requests from before December 4.',
        });
    }
    return list.sort((a, b) => (a.at?.getTime() ?? Date.now()) - (b.at?.getTime() ?? Date.now()));
  }, [entries, p.inquiries, p.name, profile.email, profile.displayName]);

  const hidden = showAll ? 0 : Math.max(0, messages.length - 6);
  const shown = messages.slice(hidden);
  const last = messages[messages.length - 1];
  const replyTo = last?.side === 'them' ? last : null;

  return (
    <div className="grid gap-6">
      <section aria-label={`Emails with ${first}`}>
        {messages.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
            No emails with {first} yet. Write the first one below.
          </p>
        ) : (
          <>
            {hidden > 0 && (
              <button type="button" className="link mb-3 text-sm" onClick={() => setShowAll(true)}>
                Show {hidden} earlier email{hidden === 1 ? '' : 's'}
              </button>
            )}
            <ol className="grid gap-3">
              {shown.map((m) => (
                <MessageCard key={m.key} m={m} first={first} name={p.name} request={requestLabel ? requestLabel(m.inquiryId) : null} />
              ))}
            </ol>
          </>
        )}
        <p className="mt-3 text-xs text-muted-2">
          {first}'s emails to contact@praxis-rpt.com show here. Emails you write in Gmail don't, so reply from here to keep the whole thread.
        </p>
      </section>

      <Composer
        key={`${current.id}-${composeKey}`}
        inquiry={current}
        profile={profile}
        onProfile={onProfile}
        preset={preset}
        replyTo={replyTo}
        quickStarts={[...BUILT_IN, ...saved]}
        focus={focus}
        onSent={onSent}
      />
    </div>
  );
}

/* ------------------------------------------------------------ Thread */

function MessageCard({ m, first, name, request }: { m: Message; first: string; name: string; request: string | null }) {
  const long = m.body.length > 700 || m.body.split('\n').length > 12;
  const [open, setOpen] = useState(false);
  const tone =
    m.side === 'them' ? 'border-line bg-white/[0.035]' : m.side === 'auto' ? 'border-dashed border-line' : 'border-accent/25 bg-accent/[0.04]';
  const initials = (m.side === 'them' ? name : m.who)
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <li className={`rounded-xl border p-4 ${tone}`}>
      <div className="flex items-start gap-3">
        <span
          className={`grid h-8 w-8 flex-none place-items-center rounded-full text-[0.7rem] font-medium ${m.side === 'them' ? 'bg-white/10 text-white' : m.side === 'auto' ? 'bg-white/[0.05] text-muted' : 'bg-accent/20 text-accent'}`}
          aria-hidden="true"
        >
          {m.side === 'auto' ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="M3 7l9 6 9-6" />
            </svg>
          ) : (
            initials
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <span className="text-sm text-white">{m.who}</span>
            <span className="text-xs text-muted-2">{m.side === 'them' ? 'to Praxis RPT' : `to ${first}`}</span>
            <span className="num ml-auto text-xs text-muted-2">{m.at ? dateTime.format(m.at) : 'now'}</span>
          </div>
          {m.subject && <p className="mt-0.5 text-sm font-medium text-white/80">{m.subject}</p>}
          {m.body && (
            <p className={`mt-2 whitespace-pre-wrap text-sm leading-relaxed text-white/85 ${long && !open ? 'line-clamp-[12]' : ''}`}>{m.body}</p>
          )}
          {long && (
            <button type="button" className="link mt-1 text-xs" onClick={() => setOpen((o) => !o)}>
              {open ? 'Show less' : 'Show all'}
            </button>
          )}
          {m.note && <p className="mt-1 text-xs text-muted">{m.note}</p>}
          {(m.buttons.length > 0 || request) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {m.buttons.map((b) => (
                <span key={b} className="rounded-md bg-accent/15 px-2 py-0.5 text-[0.7rem] font-medium text-accent">
                  {b} button
                </span>
              ))}
              {request && <span className="text-xs text-muted-2">{request}</span>}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

/* ------------------------------------------------------------ Composer */

function Composer({
  inquiry: i,
  profile,
  onProfile,
  preset,
  replyTo,
  quickStarts,
  focus,
  onSent,
}: {
  inquiry: Inquiry;
  profile: AdminProfile;
  onProfile: (p: Partial<AdminProfile>) => void;
  preset: EmailPreset | null;
  /** Their latest email, when it is the last one in the thread. */
  replyTo: Message | null;
  quickStarts: QuickStart[];
  focus: boolean;
  onSent: () => void;
}) {
  const first = i.name.split(/\s+/)[0];
  const [replying, setReplying] = useState(!!replyTo && !preset);
  const reSubject = replyTo ? `Re: ${replyTo.subject.replace(/^(re:\s*)+/i, '')}`.trim() : '';
  const [subject, setSubject] = useState(preset?.subject ?? (replying ? reSubject : i.intent === 'call' ? 'Your discovery call with Praxis RPT' : 'Your idea'));
  const [body, setBody] = useState(preset?.body ?? `Hi ${first},\n\n`);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(!profile.displayName);
  const [name, setName] = useState(profile.displayName);
  const [saving, setSaving] = useState<null | string>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const boxRef = useRef<HTMLElement>(null);

  // "Book a call": offered when there is a booking link and no upcoming call.
  const hasUpcomingCall = i.booking?.status === 'booked' && !!i.booking.startTime && i.booking.startTime.toMillis() > Date.now();
  const canOfferBooking = Boolean(import.meta.env.PUBLIC_CAL_LINK) && !hasUpcomingCall;
  const [includeBooking, setIncludeBooking] = useState(
    canOfferBooking && (preset?.includeBooking ?? (!replying && i.intent === 'call' && !preset?.includeQuestionnaire)),
  );
  // "Answer the questions": offered while there are pre-call questions the team has not answered.
  const openBefore = (i.discovery?.questions ?? []).filter((q) => q.timing === 'before' && !(q.answered && q.answeredBy !== 'client')).length;
  const canOfferQuestions = openBefore > 0;
  const [includeQuestionnaire, setIncludeQuestionnaire] = useState(canOfferQuestions && !!preset?.includeQuestionnaire);

  useEffect(() => {
    if (!focus) return;
    boxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const t = bodyRef.current;
    if (t) {
      t.focus({ preventScroll: true });
      t.setSelectionRange(t.value.length, t.value.length);
    }
  }, [focus]);

  const applyQuickStart = (q: QuickStart) => {
    if (!replying) setSubject(fill(q.subject, i));
    setBody(fill(q.body, i));
    setIncludeBooking(canOfferBooking && q.includeBooking);
    setIncludeQuestionnaire(canOfferQuestions && q.includeQuestionnaire);
    setError(null);
    bodyRef.current?.focus();
  };

  const saveQuickStart = async (label: string) => {
    const clean = label.trim().slice(0, 60);
    if (!clean) return;
    const escaped = first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
      await addDoc(collection(firebase().db, 'emailTemplates'), {
        name: clean,
        subject: subject.trim().slice(0, 200),
        body: body.replace(new RegExp(`\\b${escaped}\\b`, 'g'), '{first}').slice(0, 20000),
        includeBooking,
        includeQuestionnaire,
        by: profile.email,
        updatedAt: serverTimestamp(),
      });
      setSaving(null);
    } catch {
      setError('Could not save the quick start.');
    }
  };

  const removeQuickStart = async (q: QuickStart) => {
    try {
      await deleteDoc(doc(firebase().db, 'emailTemplates', q.id));
    } catch {
      setError('Could not delete the quick start.');
    }
  };

  const saveName = async () => {
    const clean = name.trim().slice(0, 80);
    if (!clean) return;
    try {
      await updateDoc(doc(firebase().db, 'admins', profile.email), { displayName: clean });
      onProfile({ displayName: clean });
      setEditingName(false);
    } catch {
      setError('Could not save your name.');
    }
  };

  const send = async () => {
    if (!subject.trim() || body.trim().length <= `Hi ${first},`.length) {
      setError('Write a subject and a message first.');
      return;
    }
    if (editingName || !profile.displayName) {
      setError('Save the name your email is signed with first.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      await httpsCallable(firebase().functions, 'sendLeadEmail')({
        inquiryId: i.id,
        subject: subject.trim(),
        body: body.trim(),
        includeBooking: canOfferBooking && includeBooking,
        includeQuestionnaire: canOfferQuestions && includeQuestionnaire,
        replyToMessageId: replying && replyTo?.messageId ? replyTo.messageId : undefined,
      });
      onSent();
    } catch (e) {
      setError(errorMessage(e, 'The email could not be sent.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <section ref={boxRef} className="card scroll-mt-4 p-4 sm:p-5" aria-label={`Email ${i.name}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg">{replying && replyTo ? `Reply to ${first}` : `Email ${first}`}</h2>
        {replyTo && (
          <button
            type="button"
            className="text-sm text-muted hover:text-white"
            onClick={() => {
              setReplying((r) => !r);
              setSubject(replying ? (i.intent === 'call' ? 'Your discovery call with Praxis RPT' : 'Your idea') : reSubject);
            }}
          >
            {replying ? 'Write a new email instead' : `Reply to their ${replyTo.at ? dayLabel.format(replyTo.at) : 'latest'} email instead`}
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-muted-2">
        To {i.email}
        {replying && replyTo ? ' · threads with their email in their inbox' : ''}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-1.5" aria-label="Quick starts">
        <span className="mr-1 text-xs text-muted-2">Quick start</span>
        {quickStarts.map((q) => (
          <span key={q.id} className="group inline-flex items-center rounded-full bg-white/[0.06] text-xs text-muted hover:bg-white/[0.1]">
            <button type="button" className="py-1 pl-2.5 pr-2.5 hover:text-white" onClick={() => applyQuickStart(q)} title={`Fill in "${q.name}"`}>
              {q.name}
            </button>
            {q.saved && (
              <button
                type="button"
                className="-ml-1.5 pr-2 text-muted-2 hover:text-red-300"
                onClick={() => removeQuickStart(q)}
                aria-label={`Delete the quick start ${q.name}`}
                title="Delete this quick start"
              >
                ×
              </button>
            )}
          </span>
        ))}
      </div>

      <label htmlFor="subject" className="mt-4 block text-sm text-muted">Subject</label>
      <input id="subject" className="input mt-1" maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} />
      <label htmlFor="body" className="mt-4 block text-sm text-muted">Message</label>
      <textarea
        id="body"
        ref={bodyRef}
        className="input mt-1 min-h-[11rem]"
        rows={9}
        maxLength={20000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send();
        }}
      />

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {canOfferQuestions && (
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-white/[0.02] p-3">
            <input type="checkbox" className="mt-0.5 h-4 w-4 flex-none accent-[#3b7bff]" checked={includeQuestionnaire} onChange={(e) => setIncludeQuestionnaire(e.target.checked)} />
            <span className="text-sm">
              <span className="text-white/90">"Answer the questions" button</span>
              <span className="mt-0.5 block text-xs text-muted-2">
                A private page with {first}'s {openBefore} open pre-call question{openBefore === 1 ? '' : 's'}.
              </span>
            </span>
          </label>
        )}
        {canOfferBooking && (
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-white/[0.02] p-3">
            <input type="checkbox" className="mt-0.5 h-4 w-4 flex-none accent-[#3b7bff]" checked={includeBooking} onChange={(e) => setIncludeBooking(e.target.checked)} />
            <span className="text-sm">
              <span className="text-white/90">"Book a call" button</span>
              <span className="mt-0.5 block text-xs text-muted-2">Your Cal.com calendar, with {first}'s name and email filled in.</span>
            </span>
          </label>
        )}
      </div>
      {hasUpcomingCall && <p className="mt-2 text-xs text-muted-2">{first} already has a call booked, so no booking button is offered.</p>}

      <div className="mt-3 text-sm text-muted">
        {editingName ? (
          <span className="flex flex-wrap items-center gap-2">
            Signed as
            <input className="input h-8 w-56 py-0" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Your name for the sign-off" />
            <button type="button" className="btn btn-ghost btn-sm" onClick={saveName} disabled={!name.trim()}>
              Save
            </button>
          </span>
        ) : (
          <span>
            Signed <span className="text-white/85">{profile.displayName}</span>, Praxis RPT ·{' '}
            <button type="button" className="link" onClick={() => setEditingName(true)}>
              change
            </button>
          </span>
        )}
      </div>

      {error && <p className="mt-3 text-sm text-red-300" role="alert">{error}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className="btn btn-primary btn-sm" onClick={send} disabled={sending} aria-busy={sending}>
          {sending ? 'Sending…' : replying && replyTo ? 'Send reply' : 'Send email'}
        </button>
        {saving === null ? (
          <button type="button" className="text-sm text-muted hover:text-white" onClick={() => setSaving('')} disabled={body.trim().length <= `Hi ${first},`.length}>
            Save as a quick start
          </button>
        ) : (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <input
              className="input h-8 w-48 py-0"
              placeholder="Name it"
              maxLength={60}
              autoFocus
              value={saving}
              onChange={(e) => setSaving(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveQuickStart(saving);
                if (e.key === 'Escape') setSaving(null);
              }}
              aria-label="Quick start name"
            />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => saveQuickStart(saving)} disabled={!saving.trim()}>
              Save
            </button>
            <button type="button" className="text-muted hover:text-white" onClick={() => setSaving(null)}>
              Cancel
            </button>
            <span className="basis-full text-xs text-muted-2">{first}'s name is saved as {'{first}'}, so it fits anyone.</span>
          </span>
        )}
      </div>
      <p className="mt-3 text-xs text-muted-2">Sent in your branded design. Replies, and a copy, go to contact@praxis-rpt.com.</p>
    </section>
  );
}
