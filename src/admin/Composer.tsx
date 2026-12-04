import { useEffect, useRef, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { firebase } from '../lib/firebase';
import type { EmailPreset } from './parts';
import { errorMessage, type AdminProfile, type Inquiry } from './shared';

/**
 * The email composer, as a panel that slides over the client page (full
 * screen on phones) so writing never takes you away from where you were.
 * Closing it keeps the draft until it is sent or something new is started.
 * Quick starts fill it in; admins can save their own (emailTemplates).
 */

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
export function splitButtons(text: string): { body: string; buttons: string[] } {
  const m = text.match(/\n*((?:\[[^\]\n]+ button\]\s*)+)$/);
  if (!m) return { body: text, buttons: [] };
  const buttons = (m[1].match(/\[[^\]]+ button\]/g) ?? []).map((t) => BUTTON_TAGS[t] ?? t.slice(1, -1));
  return { body: text.slice(0, m.index).trimEnd(), buttons };
}

const fill = (text: string, i: Inquiry) =>
  text.replace(/\{first\}/g, i.name.split(/\s+/)[0]).replace(/\{company\}/g, i.company || 'your company');


export default function ComposerPanel({
  open,
  onClose,
  inquiry,
  profile,
  onProfile,
  preset,
  composeKey,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  inquiry: Inquiry;
  profile: AdminProfile;
  onProfile: (p: Partial<AdminProfile>) => void;
  preset: EmailPreset | null;
  /** Changes when the draft should start over (a new preset, or after sending). */
  composeKey: number;
  onSent: () => void;
}) {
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

  // Esc closes; the page behind does not scroll while the panel is open.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  return (
    <div className={`fixed inset-0 z-40 ${open ? '' : 'pointer-events-none'}`} inert={!open}>
      <div className={`absolute inset-0 bg-black/60 transition-opacity duration-200 ${open ? 'opacity-100' : 'opacity-0'}`} onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="composer-h"
        className={`absolute inset-y-0 right-0 w-full overflow-y-auto overscroll-contain bg-ink-2 p-5 shadow-2xl transition-transform duration-200 ease-out sm:max-w-xl sm:border-l sm:border-line sm:p-7 ${open ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <Composer
          key={`${inquiry.id}-${composeKey}`}
          inquiry={inquiry}
          profile={profile}
          onProfile={onProfile}
          preset={preset}
          quickStarts={[...BUILT_IN, ...saved]}
          open={open}
          onClose={onClose}
          onSent={onSent}
        />
      </aside>
    </div>
  );
}

function Composer({
  inquiry: i,
  profile,
  onProfile,
  preset,
  quickStarts,
  open,
  onClose,
  onSent,
}: {
  inquiry: Inquiry;
  profile: AdminProfile;
  onProfile: (p: Partial<AdminProfile>) => void;
  preset: EmailPreset | null;
  quickStarts: QuickStart[];
  open: boolean;
  onClose: () => void;
  onSent: () => void;
}) {
  const first = i.name.split(/\s+/)[0];
  const [subject, setSubject] = useState(preset?.subject ?? (i.intent === 'call' ? 'Your discovery call with Praxis RPT' : 'Your idea'));
  const [body, setBody] = useState(preset?.body ?? `Hi ${first},\n\n`);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(!profile.displayName);
  const [name, setName] = useState(profile.displayName);
  const [saving, setSaving] = useState<null | string>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // "Book a call": offered when there is a booking link and no upcoming call.
  const hasUpcomingCall = i.booking?.status === 'booked' && !!i.booking.startTime && i.booking.startTime.toMillis() > Date.now();
  const canOfferBooking = Boolean(import.meta.env.PUBLIC_CAL_LINK) && !hasUpcomingCall;
  const [includeBooking, setIncludeBooking] = useState(
    canOfferBooking && (preset?.includeBooking ?? (i.intent === 'call' && !preset?.includeQuestionnaire)),
  );
  // "Answer the questions": offered while there are pre-call questions the team has not answered.
  const openBefore = (i.discovery?.questions ?? []).filter((q) => q.timing === 'before' && q.kind !== 'idea' && !(q.answered && q.answeredBy !== 'client')).length;
  const canOfferQuestions = openBefore > 0;
  const [includeQuestionnaire, setIncludeQuestionnaire] = useState(canOfferQuestions && !!preset?.includeQuestionnaire);

  // Opening the panel puts the cursor at the end of the message.
  useEffect(() => {
    if (!open) return;
    const t = bodyRef.current;
    const id = window.setTimeout(() => {
      t?.focus({ preventScroll: true });
      t?.setSelectionRange(t.value.length, t.value.length);
    }, 200);
    return () => window.clearTimeout(id);
  }, [open]);

  const applyQuickStart = (q: QuickStart) => {
    setSubject(fill(q.subject, i));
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
      });
      onSent();
    } catch (e) {
      setError(errorMessage(e, 'The email could not be sent.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="composer-h" className="text-xl">Email {first}</h2>
          <p className="mt-0.5 text-xs text-muted-2">To {i.email}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="-mr-1 grid h-9 w-9 flex-none place-items-center rounded-lg text-muted hover:bg-white/[0.06] hover:text-white"
          aria-label="Close. Your draft is kept."
          title="Close (Esc). Your draft is kept."
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>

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
        className="input mt-1 min-h-[14rem]"
        rows={11}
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
          {sending ? 'Sending…' : 'Send email'}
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
    </div>
  );
}
