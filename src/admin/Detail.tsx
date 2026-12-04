import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { addDoc, collection, doc, onSnapshot, orderBy, query, serverTimestamp, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { firebase } from '../lib/firebase';
import Discovery from './Discovery';
import { useCaseLabels } from '../data/useCases';
import {
  INTERESTS,
  STATUSES,
  addDays,
  dateTime,
  dayLabel,
  errorMessage,
  fmt,
  followUpState,
  setStatus,
  startOfDay,
  statusOf,
  type Activity,
  type AdminProfile,
  type Inquiry,
  type StatusId,
} from './shared';

/** Cal.com's own pages for a booking. Whatever is changed there comes back through the webhook. */
const calLinks = (uid: string) => {
  const id = encodeURIComponent(uid);
  return {
    view: `https://app.cal.com/booking/${id}`,
    reschedule: `https://app.cal.com/reschedule/${id}`,
    cancel: `https://app.cal.com/booking/${id}?cancel=true`,
  };
};

/** One inquiry: contact, status, follow-up, booking, message, email, notes and history. */
export default function Detail({
  inquiry: i,
  user,
  profile,
  projectNames,
  onBack,
  onDeleted,
  onProfile,
}: {
  inquiry: Inquiry;
  user: User;
  profile: AdminProfile;
  projectNames: Record<string, string>;
  onBack: () => void;
  onDeleted: () => void;
  onProfile: (p: Partial<AdminProfile>) => void;
}) {
  const [timeline, setTimeline] = useState<Activity[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [preset, setPreset] = useState<{ subject: string; body: string } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const { db } = firebase();
  const ref = doc(db, 'inquiries', i.id);
  const by = user.email ?? '';

  useEffect(() => {
    const q = query(collection(ref, 'activity'), orderBy('at', 'desc'));
    return onSnapshot(q, (snap) => setTimeline(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Activity, 'id'>) }))));
  }, [i.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 4000);
    return () => clearTimeout(t);
  }, [flash]);

  const run = async (work: () => Promise<unknown>, message: string) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
      return true;
    } catch {
      setProblem(message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addNote = async () => {
    const text = note.trim();
    if (!text) return;
    if (await run(() => addDoc(collection(ref, 'activity'), { type: 'note', text, by, at: serverTimestamp() }), 'Could not save the note.')) setNote('');
  };

  const upcomingCall =
    i.booking?.status === 'booked' && i.booking.startTime && i.booking.startTime.toMillis() > Date.now() ? i.booking.startTime : null;
  const [deleteProblem, setDeleteProblem] = useState<string | null>(null);
  /** The delete confirmation dialog: closed, or open for a normal delete or a keep-the-call delete. */
  const [confirming, setConfirming] = useState<null | { keepCall: boolean }>(null);

  /** Deletes through the server, which cancels an upcoming Cal.com call first. */
  const remove = async (keepCall = false) => {
    setBusy(true);
    setDeleteProblem(null);
    try {
      await httpsCallable(firebase().functions, 'deleteInquiry')({ inquiryId: i.id, keepCall });
      onDeleted();
    } catch (e) {
      setDeleteProblem(errorMessage(e, 'Could not delete the inquiry.'));
      setConfirming(null);
    } finally {
      setBusy(false);
    }
  };

  const first = i.name.split(/\s+/)[0];
  const sourceRows: [string, string][] = [
    ['Came in through', i.source?.channel === 'cal.com' ? 'Cal.com booking link' : 'Website contact form'],
    ['Showcase project', i.source?.project ? (projectNames[i.source.project] ?? i.source.project) : ''],
    ['Use case', i.source?.useCase ? (useCaseLabels[i.source.useCase] ?? i.source.useCase) : ''],
    ['Interested in', i.source?.interest ? (INTERESTS[i.source.interest] ?? i.source.interest) : ''],
  ];

  return (
    <article className="mx-auto max-w-3xl p-5 sm:p-8">
      <button type="button" className="link-quiet mb-4 text-sm md:hidden" onClick={onBack}>
        ← All inquiries
      </button>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="label">{i.intent === 'call' ? 'Discovery call request' : 'Idea'}</p>
          <h1 className="mt-2 text-2xl sm:text-3xl">{i.name}</h1>
          <p className="mt-1 text-muted">
            {i.company && <span className="text-white/85">{i.company} · </span>}
            <a className="link" href={`mailto:${i.email}`}>{i.email}</a>
          </p>
          <p className="mt-1 text-xs text-muted-2">
            Received {fmt(i.createdAt) || 'just now'}
            {i.lastEmailAt && ` · last emailed ${fmt(i.lastEmailAt)}`}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => {
            setPreset(null);
            setComposing(true);
          }}
          disabled={composing}
        >
          Email {first}
        </button>
      </div>

      {flash && (
        <p className="mt-4 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-200" role="status">
          {flash}
        </p>
      )}

      {composing && (
        <Composer
          key={preset?.body ?? 'blank'}
          inquiry={i}
          profile={profile}
          onProfile={onProfile}
          preset={preset}
          onClose={() => setComposing(false)}
          onSent={() => {
            setComposing(false);
            setFlash(`Email sent to ${i.email}.`);
          }}
        />
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-[auto_1fr] sm:items-start sm:gap-x-6">
        <label htmlFor="status" className="pt-2 text-sm text-muted">Status</label>
        <select
          id="status"
          className="input h-9 w-auto py-0"
          value={i.status}
          disabled={busy}
          onChange={(e) => run(() => setStatus(i.id, e.target.value as StatusId, by), 'Could not change the status.')}
        >
          {STATUSES.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
        <span className="pt-2 text-sm text-muted">Follow up</span>
        <FollowUp inquiry={i} by={by} />
      </div>

      {i.booking && (
        <div className={`mt-6 rounded-xl border p-4 ${i.booking.status === 'booked' ? 'border-violet-400/30 bg-violet-400/[0.06]' : 'border-line'}`}>
          <p className="label-muted">{i.booking.status === 'booked' ? 'Discovery call booked' : 'Discovery call canceled'}</p>
          <p className={`mt-1 text-lg ${i.booking.status === 'cancelled' ? 'text-muted line-through' : 'text-white'}`}>{fmt(i.booking.startTime) || 'Time not given'}</p>
          {i.booking.timeZone && <p className="text-xs text-muted-2">Their time zone: {i.booking.timeZone}</p>}
          {i.booking.status === 'booked' && (
            <div className="mt-3 flex flex-wrap gap-2">
              {i.booking.meetingUrl && (
                <a className="btn btn-primary btn-sm" href={i.booking.meetingUrl} target="_blank" rel="noopener">
                  Join call
                </a>
              )}
              <a className="btn btn-ghost btn-sm" href={calLinks(i.booking.uid).reschedule} target="_blank" rel="noopener">
                Reschedule
              </a>
              <a className="btn btn-ghost btn-sm text-red-200 hover:text-red-100" href={calLinks(i.booking.uid).cancel} target="_blank" rel="noopener">
                Cancel call
              </a>
            </div>
          )}
          <p className="mt-3 text-xs text-muted-2">
            {i.booking.status === 'booked' ? 'Reschedule and cancel open Cal.com, which emails them the change. ' : ''}
            Changes made in Cal.com update here automatically.{' '}
            <a className="link" href={calLinks(i.booking.uid).view} target="_blank" rel="noopener">
              Open in Cal.com
            </a>
          </p>
        </div>
      )}

      <section className="mt-6">
        <h2 className="label-muted">{i.intent === 'call' ? 'What they want to discuss' : 'Their idea'}</h2>
        <div className="card mt-2 whitespace-pre-wrap p-4 text-white/90">{i.message || <span className="text-muted">Nothing added.</span>}</div>
      </section>

      <Discovery
        inquiry={i}
        onEmail={(p) => {
          setPreset(p);
          setComposing(true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
          document.querySelector('article')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
      />

      <dl className="mt-6 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-[max-content_1fr]">
        {sourceRows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-2">{k}</dt>
            <dd className="text-white/85">{v}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-8 border-t border-line pt-6">
        <h2 className="label-muted">Notes and history</h2>
        <div className="mt-3">
          <label htmlFor="note" className="sr-only">Add a private note</label>
          <textarea
            id="note"
            className="input min-h-[5rem]"
            rows={3}
            maxLength={5000}
            placeholder="Add a private note (only admins see this)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) addNote();
            }}
          />
          <button type="button" className="btn btn-ghost btn-sm mt-2" onClick={addNote} disabled={busy || !note.trim()}>
            Add note
          </button>
        </div>
        {problem && <p className="mt-3 text-sm text-red-300" role="alert">{problem}</p>}
        <ol className="mt-5 grid gap-3">
          {timeline.map((a) => (
            <TimelineEntry key={a.id} entry={a} />
          ))}
        </ol>
      </section>

      <div className="mt-10 border-t border-line pt-6">
        <button type="button" className="text-sm text-red-300/80 hover:text-red-200" onClick={() => setConfirming({ keepCall: false })} disabled={busy}>
          Delete this inquiry permanently
        </button>
        <p className="mt-1 text-xs text-muted-2">
          For deletion requests. To close it, set the status to Archived instead.
          {upcomingCall && ` Deleting also cancels their call on ${fmt(upcomingCall)} in Cal.com.`}
        </p>
        {deleteProblem && (
          <div className="mt-3 rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200" role="alert">
            {deleteProblem}
            {upcomingCall && (
              <button type="button" className="ml-2 underline underline-offset-2" onClick={() => setConfirming({ keepCall: true })} disabled={busy}>
                Delete and keep the call
              </button>
            )}
          </div>
        )}
      </div>

      {confirming && (
        <ConfirmDelete
          inquiry={i}
          upcomingCall={upcomingCall?.toDate() ?? null}
          keepCall={confirming.keepCall}
          busy={busy}
          onCancel={() => setConfirming(null)}
          onConfirm={() => remove(confirming.keepCall)}
        />
      )}
    </article>
  );
}

/** The delete confirmation: who is deleted, what is removed, and what happens to their call. */
function ConfirmDelete({
  inquiry: i,
  upcomingCall,
  keepCall,
  busy,
  onCancel,
  onConfirm,
}: {
  inquiry: Inquiry;
  upcomingCall: Date | null;
  keepCall: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // A native modal dialog: traps focus, closes on Escape, and blocks the page behind it.
    d.showModal();
    cancelRef.current?.focus();
    return () => d.close();
  }, []);

  const first = i.name.split(/\s+/)[0];
  const cancelsCall = upcomingCall && !keepCall;
  const items = [
    'The inquiry and their message',
    'All notes, emails logged and history on it',
    ...(cancelsCall ? [`Their discovery call on ${dateTime.format(upcomingCall!)}`] : []),
  ];

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-delete-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => e.target === ref.current && onCancel()}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-line-strong bg-ink-2 p-0 text-white shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <div className="p-6">
        <div className="flex items-start gap-4">
          <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-red-400/15 text-red-300" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 id="confirm-delete-title" className="text-lg leading-snug">
              Delete {i.name}'s inquiry?
            </h2>
            <p className="mt-1 text-sm text-muted">This is permanent and cannot be undone.</p>
          </div>
        </div>

        <div className="mt-5 rounded-xl border border-line bg-white/[0.02] p-4">
          <p className="text-xs uppercase tracking-wider text-muted-2">This removes</p>
          <ul className="mt-2 grid gap-1.5 text-sm text-white/85">
            {items.map((t) => (
              <li key={t} className="flex gap-2.5">
                <span className="mt-2 h-1 w-1 flex-none rounded-full bg-red-300" aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
        </div>

        {cancelsCall && (
          <p className="mt-4 rounded-lg border border-amber-400/25 bg-amber-400/[0.07] px-3 py-2.5 text-sm text-amber-100/90">
            The call is canceled in Cal.com, and Cal.com emails {first} the cancellation.
          </p>
        )}
        {upcomingCall && keepCall && (
          <p className="mt-4 rounded-lg border border-line px-3 py-2.5 text-sm text-muted">
            Their call on {dateTime.format(upcomingCall)} stays booked in Cal.com.
          </p>
        )}
      </div>

      <div className="flex flex-col-reverse gap-2 border-t border-line bg-white/[0.02] px-6 py-4 sm:flex-row sm:justify-end">
        <button ref={cancelRef} type="button" className="btn btn-ghost btn-sm" onClick={onCancel} disabled={busy}>
          Keep it
        </button>
        <button
          type="button"
          className="btn btn-sm border-transparent bg-red-500 text-white hover:bg-red-600 focus-visible:outline-red-400"
          onClick={onConfirm}
          disabled={busy}
          aria-busy={busy}
        >
          {busy ? 'Deleting…' : cancelsCall ? 'Delete and cancel call' : 'Delete permanently'}
        </button>
      </div>
    </dialog>
  );
}

export function TimelineEntry({ entry: a }: { entry: Activity }) {
  if (a.type === 'email') {
    return (
      <li className="rounded-lg border border-accent/30 bg-accent-soft/40 p-3 text-sm">
        <details>
          <summary className="cursor-pointer text-white/90">
            <span className="text-accent">Email sent</span> · {a.subject}
          </summary>
          <p className="mt-2 whitespace-pre-wrap text-white/85">{a.text}</p>
        </details>
        <p className="mt-1 text-xs text-muted-2">
          {a.by} to {a.to} · {fmt(a.at) || 'just now'}
        </p>
      </li>
    );
  }
  const isNote = a.type === 'note';
  return (
    <li className={`rounded-lg p-3 text-sm ${isNote ? 'card' : 'border border-transparent'}`}>
      <p className={isNote ? 'whitespace-pre-wrap text-white/90' : a.type === 'followup' ? 'text-amber-200/80' : 'text-muted'}>
        {a.text}
        {a.type === 'booking' && a.startTime ? ` for ${fmt(a.startTime)}` : ''}
        {a.reason ? ` (${a.reason})` : ''}
      </p>
      <p className="mt-1 text-xs text-muted-2">
        {a.by} · {fmt(a.at) || 'just now'}
      </p>
    </li>
  );
}

/* ------------------------------------------------------------ Follow-up */

/** Local date string for an <input type="date">. */
const inputDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function FollowUp({ inquiry: i, by }: { inquiry: Inquiry; by: string }) {
  const [note, setNote] = useState(i.followUpNote ?? '');
  const [error, setError] = useState(false);
  const due = i.followUpAt?.toDate() ?? null;
  const state = followUpState(i);
  useEffect(() => setNote(i.followUpNote ?? ''), [i.id, i.followUpNote]);

  const save = async (date: Date | null, noteText = note) => {
    setError(false);
    const { db } = firebase();
    const ref = doc(db, 'inquiries', i.id);
    try {
      const batch = writeBatch(db);
      // 9 AM local on the chosen day: it then sorts sensibly and reads as "that day".
      const at = date ? Timestamp.fromDate(new Date(date.getFullYear(), date.getMonth(), date.getDate(), 9)) : null;
      batch.update(ref, { followUpAt: at, followUpNote: date ? noteText.trim().slice(0, 500) : '', updatedAt: serverTimestamp() });
      const changed = (date?.getTime() ?? null) !== (due ? startOfDay(due).getTime() : null);
      if (changed) {
        batch.set(doc(collection(ref, 'activity')), {
          type: 'followup',
          text: date ? `Follow-up set for ${dayLabel.format(date)}${noteText.trim() ? `: ${noteText.trim().slice(0, 200)}` : ''}` : 'Follow-up cleared',
          by,
          at: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch {
      setError(true);
    }
  };

  const today = startOfDay(new Date());
  const quick: [string, Date][] = [
    ['Tomorrow', addDays(today, 1)],
    ['In 3 days', addDays(today, 3)],
    ['Next week', addDays(today, 7)],
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          className="input h-9 w-auto py-0"
          aria-label="Follow-up date"
          value={due ? inputDate(due) : ''}
          onChange={(e) => {
            const [y, m, d] = e.target.value.split('-').map(Number);
            save(e.target.value ? new Date(y, m - 1, d) : null);
          }}
        />
        {quick.map(([label, date]) => (
          <button key={label} type="button" className="rounded-full bg-white/[0.06] px-2.5 py-1 text-xs text-muted hover:text-white" onClick={() => save(date)}>
            {label}
          </button>
        ))}
        {due && (
          <button type="button" className="text-xs text-muted-2 hover:text-white" onClick={() => save(null, '')}>
            Clear
          </button>
        )}
      </div>
      {due && (
        <>
          <p className={`mt-2 text-xs ${state === 'overdue' ? 'text-red-300' : state === 'today' ? 'text-amber-200' : 'text-muted-2'}`}>
            {state === 'overdue' ? 'Overdue since ' : state === 'today' ? 'Due today, ' : 'Due '}
            {dayLabel.format(due)}
            {' · also listed in the weekday 8 AM reminder email'}
          </p>
          <input
            className="input mt-2 h-9"
            placeholder="What to follow up about (optional)"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => note !== (i.followUpNote ?? '') && due && save(startOfDay(due), note)}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        </>
      )}
      {error && <p className="mt-2 text-xs text-red-300" role="alert">Could not save the follow-up.</p>}
    </div>
  );
}

/* ------------------------------------------------------------ Composer */

export function Composer({
  inquiry: i,
  profile,
  onProfile,
  onClose,
  onSent,
  preset,
}: {
  inquiry: Inquiry;
  profile: AdminProfile;
  onProfile: (p: Partial<AdminProfile>) => void;
  onClose: () => void;
  onSent: () => void;
  /** A prefilled subject and message (e.g. the pre-call discovery questions). */
  preset?: { subject: string; body: string } | null;
}) {
  const first = i.name.split(/\s+/)[0];
  const [subject, setSubject] = useState(preset?.subject ?? (i.intent === 'call' ? 'Your discovery call with Praxis RPT' : 'Your idea'));
  const [body, setBody] = useState(preset?.body ?? `Hi ${first},\n\n`);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(!profile.displayName);
  const [name, setName] = useState(profile.displayName);
  // "Book a call" button: offered when there is a booking link and no upcoming call;
  // ticked by default for call requests that have not booked yet.
  const hasUpcomingCall = i.booking?.status === 'booked' && !!i.booking.startTime && i.booking.startTime.toMillis() > Date.now();
  const canOfferBooking = Boolean(import.meta.env.PUBLIC_CAL_LINK) && !hasUpcomingCall;
  const [includeBooking, setIncludeBooking] = useState(canOfferBooking && i.intent === 'call');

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
      await httpsCallable(firebase().functions, 'sendLeadEmail')({ inquiryId: i.id, subject: subject.trim(), body: body.trim(), includeBooking: canOfferBooking && includeBooking });
      onSent();
    } catch (e) {
      setError(errorMessage(e, 'The email could not be sent.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="card mt-5 p-4 sm:p-5" aria-label={`Email ${i.name}`}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg">Email {first}</h2>
        <button type="button" className="text-sm text-muted hover:text-white" onClick={onClose}>
          Cancel
        </button>
      </div>
      <p className="mt-1 text-xs text-muted-2">To {i.email}</p>
      <label htmlFor="subject" className="mt-4 block text-sm text-muted">Subject</label>
      <input id="subject" className="input mt-1" maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} />
      <label htmlFor="body" className="mt-4 block text-sm text-muted">Message</label>
      <textarea
        id="body"
        className="input mt-1 min-h-[12rem]"
        rows={10}
        maxLength={20000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send();
        }}
      />
      {canOfferBooking && (
        <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-white/[0.02] p-3">
          <input type="checkbox" className="mt-0.5 h-4 w-4 flex-none accent-[#3b7bff]" checked={includeBooking} onChange={(e) => setIncludeBooking(e.target.checked)} />
          <span className="text-sm">
            <span className="text-white/90">Add a "Book a call" button</span>
            <span className="mt-0.5 block text-xs text-muted-2">
              Opens your Cal.com calendar with {first}'s name and email filled in. The call they book is linked to this inquiry.
            </span>
          </span>
        </label>
      )}
      {hasUpcomingCall && <p className="mt-3 text-xs text-muted-2">{first} already has a call booked, so no booking button is offered.</p>}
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
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary btn-sm" onClick={send} disabled={sending} aria-busy={sending}>
          {sending ? 'Sending…' : 'Send email'}
        </button>
        <span className="text-xs text-muted-2">
          Sent in your branded email design. Replies, and a copy of this email, go to contact@praxis-rpt.com.
        </span>
      </div>
    </section>
  );
}
