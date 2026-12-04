import { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { firebase } from '../lib/firebase';
import { errorMessage, fmt, type DiscoveryQuestion, type Inquiry } from './shared';

const TOPIC_ORDER = [
  'Goals and outcomes',
  'Users and workflow',
  'Data and content',
  'Scope and must-haves',
  'Integrations and constraints',
  'Success and next steps',
  'Timeline, budget and decisions',
];
const topicRank = (t: string) => {
  const n = TOPIC_ORDER.indexOf(t);
  return n === -1 ? 99 : n;
};

/**
 * The Discovery tab: Claude's read of the request, then the questions in two
 * sections that match how they are used: "Before the call" (emailed to the
 * client after review) and "On the call" (talked through, copied as notes).
 * Tick questions off and record answers as you learn them.
 */
export default function Discovery({
  inquiry: i,
  onEmail,
}: {
  inquiry: Inquiry;
  onEmail: (preset: { subject: string; body: string }) => void;
}) {
  const d = i.discovery;
  const [hideAnswered, setHideAnswered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const questions = d?.questions ?? [];
  const first = i.name.split(/\s+/)[0];
  const drafting = busy || d?.status === 'drafting';

  const before = useMemo(() => questions.filter((q) => q.timing === 'before'), [questions]);
  const onCall = useMemo(() => questions.filter((q) => q.timing === 'call'), [questions]);

  const save = async (next: DiscoveryQuestion[]) => {
    setProblem(null);
    try {
      await updateDoc(doc(firebase().db, 'inquiries', i.id), { discovery: { ...d, questions: next }, updatedAt: serverTimestamp() });
    } catch {
      setProblem('Could not save. Please try again.');
    }
  };
  const update = (id: string, change: Partial<DiscoveryQuestion>) => save(questions.map((q) => (q.id === id ? { ...q, ...change } : q)));

  const regenerate = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await httpsCallable(firebase().functions, 'regenerateDiscovery', { timeout: 300_000 })({ inquiryId: i.id });
    } catch (e) {
      setProblem(errorMessage(e, 'The draft failed. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const emailBefore = () => {
    const list = before.filter((q) => !q.answered);
    onEmail({
      subject: 'A few questions before we talk',
      body: [
        `Hi ${first},`,
        '',
        'Thanks again for getting in touch. To make the most of our conversation, could you answer a few quick questions beforehand? Short answers are perfect, and skip anything you are not sure about.',
        '',
        list.map((q, n) => `${n + 1}. ${q.question}`).join('\n'),
        '',
        'Thanks!',
      ].join('\n'),
    });
  };

  const copyCallNotes = async () => {
    const open = onCall.filter((q) => !q.answered);
    const text = [`Discovery call: ${i.name}${i.company ? `, ${i.company}` : ''}`, '', ...open.map((q) => `- ${q.question}\n  `)].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setProblem('Could not copy. Your browser blocked the clipboard.');
    }
  };

  /* -------------------------------------------------- Empty, drafting, failed */

  if (!d || drafting || d.status === 'failed') {
    return (
      <div className="rounded-xl border border-line p-6 text-center">
        {drafting ? (
          <>
            <Spark className="mx-auto h-8 w-8 animate-pulse text-emerald-300" />
            <p className="mt-3 text-white/90">Claude is reading the request and drafting questions…</p>
            <p className="mt-1 text-sm text-muted">This takes up to a minute. You can leave this page.</p>
          </>
        ) : d?.status === 'failed' ? (
          <>
            <p className="text-white/90">The draft didn't work this time.</p>
            <p className="mt-1 text-sm text-muted">{d.error ?? 'Unknown error.'}</p>
            <button type="button" className="btn btn-primary btn-sm mt-4" onClick={regenerate}>
              Try again
            </button>
          </>
        ) : (
          <>
            <Spark className="mx-auto h-8 w-8 text-emerald-300" />
            <p className="mt-3 text-white/90">No discovery questions yet</p>
            <p className="mt-1 text-sm text-muted">Claude drafts them from {first}'s request in about a minute.</p>
            <button type="button" className="btn btn-primary btn-sm mt-4" onClick={regenerate}>
              Draft questions
            </button>
          </>
        )}
        {problem && <p className="mt-3 text-sm text-red-300" role="alert">{problem}</p>}
      </div>
    );
  }

  /* -------------------------------------------------- Ready */

  return (
    <div className="grid gap-7">
      {/* Claude's read */}
      <section className="overflow-hidden rounded-xl border border-line bg-white/[0.02]" aria-labelledby="read-h">
        <div className="p-5">
          <h2 id="read-h" className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-emerald-300/90">
            <Spark className="h-4 w-4" />
            Claude's read
          </h2>
          {d.summary && <p className="mt-3 text-[0.95rem] leading-relaxed text-white/90">{d.summary}</p>}
          {(d.flags ?? []).length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-medium text-amber-200/90">Worth checking</p>
              <ul className="mt-1.5 grid gap-1.5">
                {d.flags!.map((f) => (
                  <li key={f} className="flex gap-2.5 text-sm leading-snug text-white/75">
                    <span className="mt-[0.45rem] h-1.5 w-1.5 flex-none rounded-full bg-amber-300" aria-hidden="true" />
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-5 py-2.5 text-xs text-muted-2">
          <span>Drafted by Claude{d.generatedAt ? ` · ${fmt(d.generatedAt)}` : ''}. Review before sending anything.</span>
          <button type="button" className="ml-auto text-xs text-muted hover:text-white" onClick={regenerate} title="Uses your notes, emails and answers so far, and keeps recorded answers">
            Draft again
          </button>
        </div>
      </section>

      {problem && <p className="-mt-3 text-sm text-red-300" role="alert">{problem}</p>}

      {/* Progress */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Meter label="Before the call" list={before} target="before-h" />
        <Meter label="On the call" list={onCall} target="call-h" />
      </div>

      <label className="-mb-3 flex cursor-pointer items-center gap-2 justify-self-end text-sm text-muted">
        <input type="checkbox" className="h-4 w-4 accent-[#3b7bff]" checked={hideAnswered} onChange={(e) => setHideAnswered(e.target.checked)} />
        Hide answered
      </label>

      <Section
        id="before-h"
        title="Before the call"
        subtitle={`Quick questions ${first} can answer by email.`}
        list={before}
        hideAnswered={hideAnswered}
        onUpdate={update}
        action={
          before.some((q) => !q.answered) ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={emailBefore}>
              Email {before.filter((q) => !q.answered).length === 1 ? 'this' : 'these'} to {first}
            </button>
          ) : null
        }
      />

      <Section
        id="call-h"
        title="On the call"
        subtitle="Talk these through on the discovery call."
        list={onCall}
        hideAnswered={hideAnswered}
        onUpdate={update}
        action={
          onCall.some((q) => !q.answered) ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={copyCallNotes}>
              {copied ? 'Copied' : 'Copy as call notes'}
            </button>
          ) : null
        }
      />
    </div>
  );
}

/* ------------------------------------------------------------ Pieces */

function Meter({ label, list, target }: { label: string; list: DiscoveryQuestion[]; target: string }) {
  const done = list.filter((q) => q.answered).length;
  const pct = list.length ? (done / list.length) * 100 : 0;
  const complete = list.length > 0 && done === list.length;
  return (
    <button
      type="button"
      onClick={() => document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      className="rounded-xl border border-line px-4 py-3 text-left transition-colors hover:border-line-strong"
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-white/90">{label}</span>
        <span className={`num text-xs ${complete ? 'text-emerald-300' : 'text-muted'}`}>
          {done} of {list.length} answered
        </span>
      </span>
      <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">
        <span className="block h-full rounded-full bg-emerald-400/80 transition-all" style={{ width: `${pct}%` }} />
      </span>
    </button>
  );
}

function Section({
  id,
  title,
  subtitle,
  list,
  hideAnswered,
  onUpdate,
  action,
}: {
  id: string;
  title: string;
  subtitle: string;
  list: DiscoveryQuestion[];
  hideAnswered: boolean;
  onUpdate: (id: string, change: Partial<DiscoveryQuestion>) => void;
  action: React.ReactNode;
}) {
  const shown = hideAnswered ? list.filter((q) => !q.answered) : list;
  const groups = [...shown.reduce((m, q) => m.set(q.topic, [...(m.get(q.topic) ?? []), q]), new Map<string, DiscoveryQuestion[]>())].sort(
    (a, b) => topicRank(a[0]) - topicRank(b[0]),
  );
  return (
    <section aria-labelledby={id} className="scroll-mt-4">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2 border-b border-line pb-3">
        <div className="min-w-0 flex-1">
          <h2 id={id} className="text-base text-white">{title}</h2>
          <p className="text-sm text-muted">{subtitle}</p>
        </div>
        {action}
      </div>
      {list.length === 0 && <p className="mt-3 text-sm text-muted-2">None for this request.</p>}
      {list.length > 0 && shown.length === 0 && <p className="mt-3 text-sm text-emerald-300/90">All answered.</p>}
      <div className="mt-2 grid gap-4">
        {groups.map(([topic, qs]) => (
          <div key={topic}>
            <h3 className="mt-2 text-[0.7rem] font-medium uppercase tracking-wider text-muted-2">{topic}</h3>
            <ul className="mt-1">
              {qs.map((q) => (
                <QuestionRow key={q.id} q={q} onUpdate={onUpdate} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function QuestionRow({ q, onUpdate }: { q: DiscoveryQuestion; onUpdate: (id: string, change: Partial<DiscoveryQuestion>) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(q.answer);

  const commit = () => {
    setEditing(false);
    const value = text.trim();
    if (value !== q.answer) onUpdate(q.id, { answer: value, answered: value ? true : q.answered });
  };

  return (
    <li className="group flex gap-3 rounded-lg px-1 py-2.5 hover:bg-white/[0.02]">
      <button
        type="button"
        role="checkbox"
        aria-checked={q.answered}
        aria-label={q.answered ? 'Mark as not answered' : 'Mark as answered'}
        onClick={() => onUpdate(q.id, { answered: !q.answered })}
        className={`mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full border transition-colors ${q.answered ? 'border-emerald-400 bg-emerald-400 text-ink' : 'border-white/25 hover:border-white/60'}`}
      >
        {q.answered && (
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 8.5l2.5 2.5L12 5.5" />
          </svg>
        )}
      </button>
      <div className="min-w-0 flex-1">
        <p className={`text-[0.95rem] leading-snug ${q.answered ? 'text-white/60' : 'text-white/90'}`}>{q.question}</p>
        {q.why && <p className="mt-0.5 text-xs text-muted-2">{q.why}</p>}

        {editing ? (
          <div className="mt-2">
            <textarea
              className="input min-h-[4.5rem]"
              rows={2}
              maxLength={2000}
              autoFocus
              placeholder="What they said"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) commit();
                if (e.key === 'Escape') {
                  setText(q.answer);
                  setEditing(false);
                }
              }}
            />
            <p className="mt-1 text-[0.7rem] text-muted-2">Saves when you click away. Esc to cancel.</p>
          </div>
        ) : q.answer ? (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="mt-2 block w-full whitespace-pre-wrap border-l-2 border-emerald-400/60 bg-emerald-400/[0.05] py-1.5 pl-3 pr-2 text-left text-sm text-white/85 hover:bg-emerald-400/[0.09]"
            title="Edit answer"
          >
            {q.answer}
          </button>
        ) : (
          <button type="button" className="mt-1 text-xs text-accent/80 hover:text-accent" onClick={() => setEditing(true)}>
            + Add their answer
          </button>
        )}
      </div>
    </li>
  );
}

function Spark({ className = '' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z" />
    </svg>
  );
}
