import { useEffect, useRef, useState } from 'react';
import { addDoc, collection, doc, serverTimestamp, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { firebase } from '../lib/firebase';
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

/**
 * Building blocks for an inquiry, used by the client page's tabs
 * (src/admin/Clients.tsx): status, booking, the request itself, notes,
 * deletion, the email composer and history entries.
 */

/** Where the inquiry came from, as label/value rows (empty values left out). */
export function sourceRows(i: Inquiry, projectNames: Record<string, string>): [string, string][] {
  return [
    ['Came in through', i.source?.channel === 'cal.com' ? 'Cal.com booking link' : 'Website contact form'],
    ['Showcase project', i.source?.project ? (projectNames[i.source.project] ?? i.source.project) : ''],
    ['Use case', i.source?.useCase ? (useCaseLabels[i.source.useCase] ?? i.source.useCase) : ''],
    ['Interested in', i.source?.interest ? (INTERESTS[i.source.interest] ?? i.source.interest) : ''],
  ].filter(([, v]) => v) as [string, string][];
}

/** The pipeline stage of one inquiry, changed and logged in one write. */
export function StatusSelect({ inquiry: i, by }: { inquiry: Inquiry; by: string }) {
  const [problem, setProblem] = useState(false);
  return (
    <div>
      <select
        aria-label="Stage"
        className="input h-9 w-auto py-0"
        value={i.status}
        onChange={(e) => {
          setProblem(false);
          setStatus(i.id, e.target.value as StatusId, by).catch(() => setProblem(true));
        }}
      >
        {STATUSES.map((s) => (
          <option key={s.id} value={s.id}>{s.label}</option>
        ))}
      </select>
      {problem && <p className="mt-1 text-xs text-red-300" role="alert">Could not change the stage.</p>}
    </div>
  );
}

/** The discovery call: time, join, reschedule and cancel (through Cal.com). */
export function BookingCard({ inquiry: i }: { inquiry: Inquiry }) {
  if (!i.booking) return null;
  const b = i.booking;
  // A call in the past is history: no join, reschedule or cancel.
  const past = !!b.startTime && (b.endTime ?? b.startTime).toMillis() < Date.now();
  const live = b.status === 'booked' && !past;
  return (
    <div className={`rounded-xl border p-4 ${live ? 'border-violet-400/30 bg-violet-400/[0.06]' : 'border-line'}`}>
      <p className="text-xs uppercase tracking-wider text-muted-2">{b.status === 'cancelled' ? 'Discovery call canceled' : past ? 'Discovery call · done' : 'Discovery call'}</p>
      <p className={`mt-1 text-lg ${b.status === 'cancelled' ? 'text-muted line-through' : live ? 'text-white' : 'text-white/75'}`}>{fmt(b.startTime) || 'Time not given'}</p>
      {b.timeZone && live && <p className="text-xs text-muted-2">Their time zone: {b.timeZone}</p>}
      {live && (
        <div className="mt-3 flex flex-wrap gap-2">
          {b.meetingUrl && (
            <a className="btn btn-primary btn-sm" href={b.meetingUrl} target="_blank" rel="noopener">
              Join call
            </a>
          )}
          <a className="btn btn-ghost btn-sm" href={calLinks(b.uid).reschedule} target="_blank" rel="noopener">
            Reschedule
          </a>
          <a className="btn btn-ghost btn-sm text-red-200 hover:text-red-100" href={calLinks(b.uid).cancel} target="_blank" rel="noopener">
            Cancel call
          </a>
        </div>
      )}
      <p className="mt-3 text-xs text-muted-2">
        {live ? 'Reschedule and cancel open Cal.com, which emails them the change. Changes in Cal.com show up here automatically. ' : ''}
        <a className="link" href={calLinks(b.uid).view} target="_blank" rel="noopener">
          Open in Cal.com
        </a>
      </p>
    </div>
  );
}

/** Add a private note to an inquiry. */
export function NoteBox({ inquiry: i, by }: { inquiry: Inquiry; by: string }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);
  const add = async () => {
    const text = note.trim();
    if (!text) return;
    setBusy(true);
    setProblem(false);
    try {
      await addDoc(collection(doc(firebase().db, 'inquiries', i.id), 'activity'), { type: 'note', text, by, at: serverTimestamp() });
      setNote('');
    } catch {
      setProblem(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <label htmlFor={`note-${i.id}`} className="sr-only">Add a private note</label>
      <textarea
        id={`note-${i.id}`}
        className="input min-h-[5rem]"
        rows={3}
        maxLength={5000}
        placeholder="Add a private note (only admins see this). Cmd+Enter to save."
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) add();
        }}
      />
      <div className="mt-2 flex items-center gap-3">
        <button type="button" className="btn btn-ghost btn-sm" onClick={add} disabled={busy || !note.trim()}>
          Add note
        </button>
        {problem && <span className="text-sm text-red-300" role="alert">Could not save the note.</span>}
      </div>
    </div>
  );
}

/** Permanent deletion through the server, which cancels an upcoming Cal.com call first. */
export function DeleteInquiry({ inquiry: i, onDeleted }: { inquiry: Inquiry; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<null | { keepCall: boolean }>(null);
  const upcomingCall =
    i.booking?.status === 'booked' && i.booking.startTime && i.booking.startTime.toMillis() > Date.now() ? i.booking.startTime : null;

  const remove = async (keepCall = false) => {
    setBusy(true);
    setProblem(null);
    try {
      await httpsCallable(firebase().functions, 'deleteInquiry')({ inquiryId: i.id, keepCall });
      onDeleted();
    } catch (e) {
      setProblem(errorMessage(e, 'Could not delete the inquiry.'));
      setConfirming(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button type="button" className="text-sm text-red-300/80 hover:text-red-200" onClick={() => setConfirming({ keepCall: false })} disabled={busy}>
        Delete this request permanently
      </button>
      <p className="mt-1 text-xs text-muted-2">
        For deletion requests. To close it, set the stage to Archived instead.
        {upcomingCall && ` Deleting also cancels their call on ${fmt(upcomingCall)} in Cal.com.`}
      </p>
      {problem && (
        <div className="mt-3 rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200" role="alert">
          {problem}
          {upcomingCall && (
            <button type="button" className="ml-2 underline underline-offset-2" onClick={() => setConfirming({ keepCall: true })} disabled={busy}>
              Delete and keep the call
            </button>
          )}
        </div>
      )}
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
    </div>
  );
}

/** The delete confirmation for one request: what is removed, and what happens to their call. */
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
  const first = i.name.split(/\s+/)[0];
  const cancelsCall = !!upcomingCall && !keepCall;
  return (
    <DangerDialog
      title={`Delete ${i.name}'s ${i.intent === 'call' ? 'call request' : 'idea'}?`}
      items={[
        'The request and their message',
        'Its notes, emails logged, discovery questions and history',
        ...(cancelsCall ? [`Their discovery call on ${dateTime.format(upcomingCall!)}`] : []),
      ]}
      note={
        cancelsCall
          ? { tone: 'warn', text: `The call is canceled in Cal.com, and Cal.com emails ${first} the cancellation.` }
          : upcomingCall && keepCall
            ? { tone: 'info', text: `Their call on ${dateTime.format(upcomingCall)} stays booked in Cal.com.` }
            : null
      }
      confirmLabel={cancelsCall ? 'Delete and cancel call' : 'Delete permanently'}
      busy={busy}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}

/** A modal confirmation for a permanent action, in the admin's design. */
export function DangerDialog({
  title,
  items,
  note,
  confirmLabel,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string;
  items: string[];
  note: { tone: 'warn' | 'info'; text: string } | null;
  confirmLabel: string;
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

  return (
    <dialog
      ref={ref}
      aria-labelledby="danger-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      onClick={(e) => e.target === ref.current && !busy && onCancel()}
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
            <h2 id="danger-title" className="text-lg leading-snug">{title}</h2>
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

        {note && (
          <p
            className={`mt-4 rounded-lg border px-3 py-2.5 text-sm ${note.tone === 'warn' ? 'border-amber-400/25 bg-amber-400/[0.07] text-amber-100/90' : 'border-line text-muted'}`}
          >
            {note.text}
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
          {busy ? 'Deleting…' : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}

/**
 * Deletes a person: every one of their requests, through the server (which
 * cancels any upcoming Cal.com call first). Stops at the first failure, so
 * nothing is left half-explained.
 */
export function DeletePerson({ name, inquiries, onDeleted }: { name: string; inquiries: Inquiry[]; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const first = name.split(/\s+/)[0];
  const calls = inquiries.filter((i) => i.booking?.status === 'booked' && i.booking.startTime && i.booking.startTime.toMillis() > Date.now());

  const remove = async () => {
    setBusy(true);
    setProblem(null);
    let done = 0;
    try {
      for (const i of inquiries) {
        await httpsCallable(firebase().functions, 'deleteInquiry')({ inquiryId: i.id });
        done++;
      }
      onDeleted();
    } catch (e) {
      setProblem(`${errorMessage(e, 'Could not delete.')}${done ? ` ${done} of ${inquiries.length} requests were already deleted.` : ''}`);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button type="button" className="text-sm text-red-300/80 hover:text-red-200" onClick={() => setOpen(true)} disabled={busy}>
        Delete {name} permanently
      </button>
      <p className="mt-1 text-xs text-muted-2">
        Removes them and everything about them, for example when they ask you to delete their data.
        {calls.length > 0 && ` Their upcoming call${calls.length === 1 ? ' is' : 's are'} canceled in Cal.com.`}
      </p>
      {problem && (
        <p className="mt-3 rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200" role="alert">
          {problem}
        </p>
      )}
      {open && (
        <DangerDialog
          title={`Delete ${name}?`}
          items={[
            `${inquiries.length === 1 ? 'Their request' : `All ${inquiries.length} of their requests`} and messages`,
            'All notes, emails logged, discovery questions and history',
            ...calls.map((i) => `Their discovery call on ${dateTime.format(i.booking!.startTime!.toDate())}`),
          ]}
          note={calls.length ? { tone: 'warn', text: `${calls.length === 1 ? 'The call is' : 'The calls are'} canceled in Cal.com, and Cal.com emails ${first} the cancellation.` } : null}
          confirmLabel={calls.length ? 'Delete and cancel calls' : `Delete ${first}`}
          busy={busy}
          onCancel={() => setOpen(false)}
          onConfirm={remove}
        />
      )}
    </div>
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

export function FollowUp({ inquiry: i, by }: { inquiry: Inquiry; by: string }) {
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

/** A prefilled email: subject, message, and whether to add the "Answer the questions" button. */
export interface EmailPreset {
  subject: string;
  body: string;
  includeQuestionnaire?: boolean;
}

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
  preset?: EmailPreset | null;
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
  const [includeBooking, setIncludeBooking] = useState(canOfferBooking && i.intent === 'call' && !preset?.includeQuestionnaire);
  // "Answer the questions" button: offered while there are pre-call questions the team has not answered.
  const openBefore = (i.discovery?.questions ?? []).filter((q) => q.timing === 'before' && !(q.answered && q.answeredBy !== 'client')).length;
  const canOfferQuestions = openBefore > 0;
  const [includeQuestionnaire, setIncludeQuestionnaire] = useState(canOfferQuestions && !!preset?.includeQuestionnaire);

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
      await httpsCallable(firebase().functions, 'sendLeadEmail')({ inquiryId: i.id, subject: subject.trim(), body: body.trim(), includeBooking: canOfferBooking && includeBooking, includeQuestionnaire: canOfferQuestions && includeQuestionnaire });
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
      {canOfferQuestions && (
        <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-white/[0.02] p-3">
          <input type="checkbox" className="mt-0.5 h-4 w-4 flex-none accent-[#3b7bff]" checked={includeQuestionnaire} onChange={(e) => setIncludeQuestionnaire(e.target.checked)} />
          <span className="text-sm">
            <span className="text-white/90">Add an "Answer the questions" button</span>
            <span className="mt-0.5 block text-xs text-muted-2">
              Opens a private page with {first}'s {openBefore} open pre-call question{openBefore === 1 ? '' : 's'}. Their answers land on the Discovery tab, and you get an email.
            </span>
          </span>
        </label>
      )}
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

export function Pill({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className={`inline-flex flex-none items-center rounded-full px-2 py-0.5 text-[0.7rem] font-medium ${className}`}>{children}</span>;
}

/** A small "Follow up Tue" / "Overdue" chip for lists, the board and the calendar. */
export function FollowUpChip({ inquiry }: { inquiry: Inquiry }) {
  const state = followUpState(inquiry);
  if (!state || !inquiry.followUpAt) return null;
  const tone = state === 'overdue' ? 'bg-red-400/15 text-red-200' : state === 'today' ? 'bg-amber-400/15 text-amber-200' : 'bg-white/[0.06] text-muted';
  const when = state === 'today' ? 'today' : dayLabel.format(inquiry.followUpAt.toDate());
  return <Pill className={tone}>{state === 'overdue' ? `Overdue ${when}` : `Follow up ${when}`}</Pill>;
}
