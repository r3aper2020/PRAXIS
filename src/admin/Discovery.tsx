import { useMemo, useState } from 'react';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { firebase } from '../lib/firebase';
import type { EmailPreset } from './parts';
import {
  dayLabel,
  errorMessage,
  fmt,
  newQuestionId,
  READINESS_LABEL,
  type DiscoveryQuestion,
  type Inquiry,
  type Priority,
  type Readiness,
} from './shared';

const TOPIC_ORDER = [
  'Business objective',
  'Decision and success criteria',
  'Users and priorities',
  'Core workflow',
  'Features and functionality',
  'Data and reporting',
  'User experience',
  'Constraints and dependencies',
  // Earlier analyses used these:
  'Goal of the prototype',
  'Who uses it',
  'Screens and steps',
  'Data and examples',
  'Look and feel',
  'Fit with how they work',
  'Showing it off',
  'Timing and decisions',
  // Drafts from before December 2026 used these:
  'Goals and outcomes',
  'Users and workflow',
  'Data and content',
  'Scope and must-haves',
  'Integrations and constraints',
  'Success and next steps',
  'Timeline, budget and decisions',
  'Your questions',
];
const topicRank = (t: string) => {
  const n = TOPIC_ORDER.indexOf(t);
  return n === -1 ? 99 : n;
};
const PRIORITY_RANK: Record<Priority, number> = { critical: 0, important: 1, optional: 2 };
const byPriority = (a: DiscoveryQuestion, b: DiscoveryQuestion) => PRIORITY_RANK[a.priority ?? 'important'] - PRIORITY_RANK[b.priority ?? 'important'];
const PRIORITY_STYLE: Record<Priority, string> = {
  critical: 'bg-red-400/15 text-red-200',
  important: 'bg-sky-400/15 text-sky-200',
  optional: 'bg-white/[0.06] text-muted',
};
const READINESS_STYLE: Record<Readiness, string> = {
  'needs-discovery': 'border-amber-400/40 bg-amber-400/10 text-amber-100',
  'needs-clarification': 'border-sky-400/40 bg-sky-400/10 text-sky-100',
  ready: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-100',
};

/**
 * The Discovery tab: Claude's read of the request, then the questions in two
 * sections that match how they are used: "Before the call" (emailed to the
 * client after review) and "On the call" (talked through, copied as notes).
 * Tick questions off and record answers as you learn them; edit, add or
 * remove questions; send the client a private link to answer the pre-call
 * ones, or paste their email reply and let Claude match it to the questions.
 */
export default function Discovery({
  inquiry: i,
  by,
  onEmail,
}: {
  inquiry: Inquiry;
  /** The signed-in admin's email, for notes. */
  by: string;
  onEmail: (preset: EmailPreset) => void;
}) {
  const d = i.discovery;
  const [hideAnswered, setHideAnswered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState<'notes' | 'link' | null>(null);
  const [pasting, setPasting] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  /** Shown when the browser will not let us copy the link. */
  const [shownLink, setShownLink] = useState<string | null>(null);
  const questions = d?.questions ?? [];
  const first = i.name.split(/\s+/)[0];
  const drafting = busy || d?.status === 'drafting';

  const needs = useMemo(() => questions.filter((q) => q.kind !== 'idea'), [questions]);
  const before = useMemo(() => needs.filter((q) => q.timing === 'before'), [needs]);
  const onCall = useMemo(() => needs.filter((q) => q.timing === 'call'), [needs]);
  const ideas = useMemo(() => questions.filter((q) => q.kind === 'idea'), [questions]);

  const save = async (next: DiscoveryQuestion[]) => {
    setProblem(null);
    try {
      await updateDoc(doc(firebase().db, 'inquiries', i.id), { discovery: { ...d, questions: next }, updatedAt: serverTimestamp() });
    } catch {
      setProblem('Could not save. Please try again.');
    }
  };
  const update = (id: string, change: Partial<DiscoveryQuestion>) => save(questions.map((q) => (q.id === id ? { ...q, ...change } : q)));
  const remove = (id: string) => save(questions.filter((q) => q.id !== id));
  const add = (timing: DiscoveryQuestion['timing'], question: string, kind: 'need' | 'idea' = 'need') =>
    save([
      ...questions,
      { id: newQuestionId(), kind, topic: kind === 'idea' ? 'Ideas to make it stronger' : 'Your questions', question, why: '', timing, answered: false, answer: '', source: 'you' },
    ]);
  const notify = (text: string) => {
    setFlash(text);
    setTimeout(() => setFlash(null), 4000);
  };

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

  const emailBefore = () =>
    onEmail({
      subject: 'A few questions before we talk',
      body: [
        `Hi ${first},`,
        '',
        "Thanks again for getting in touch. To make the most of our conversation, could you answer a few quick questions beforehand? The button below opens them on a private page. Short answers are perfect, and skip anything you're not sure about.",
        '',
        'Thanks!',
      ].join('\n'),
      includeQuestionnaire: true,
    });

  const flashCopied = (what: 'notes' | 'link') => {
    setCopied(what);
    setTimeout(() => setCopied(null), 2500);
  };

  const copyCallNotes = async () => {
    const open = onCall.filter((q) => !q.answered);
    const raise = ideas.filter((q) => !q.answered);
    const text = [
      `Discovery call: ${i.name}${i.company ? `, ${i.company}` : ''}`,
      '',
      ...open.map((q) => `- ${q.question}\n  `),
      ...(raise.length ? ['', 'Ideas to raise:', ...raise.map((q) => `- ${q.question}\n  `)] : []),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      flashCopied('notes');
    } catch {
      setProblem('Could not copy. Your browser blocked the clipboard.');
    }
  };

  // Always asks the server: copying restarts the link's 30 days.
  const copyLink = async () => {
    setProblem(null);
    let url: string;
    try {
      url = ((await httpsCallable(firebase().functions, 'questionnaireLink')({ inquiryId: i.id })).data as { url: string }).url;
    } catch (e) {
      setProblem(errorMessage(e, 'Could not get the link. Please try again.'));
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setShownLink(null);
      flashCopied('link');
    } catch {
      setShownLink(url);
    }
  };

  /* -------------------------------------------------- Empty, drafting, failed */

  if (!d || drafting || d.status === 'failed') {
    return (
      <div className="rounded-xl border border-line p-6 text-center">
        {drafting ? (
          <>
            <Spark className="mx-auto h-8 w-8 animate-pulse text-emerald-300" />
            <p className="mt-3 text-white/90">Claude is analyzing the request and suggesting questions…</p>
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
            <p className="mt-1 text-sm text-muted">Claude analyzes {first}'s request in about a minute.</p>
            <button type="button" className="btn btn-primary btn-sm mt-4" onClick={regenerate}>
              Analyze the request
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="read-h" className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-emerald-300/90">
              <Spark className="h-4 w-4" />
              Discovery analysis
            </h2>
          </div>
          {d.readiness && (
            <div className={`mt-3 rounded-lg border px-3.5 py-2.5 ${READINESS_STYLE[d.readiness.status]}`}>
              <p className="text-sm font-medium">{READINESS_LABEL[d.readiness.status]}</p>
              {d.readiness.reason && <p className="mt-0.5 text-sm opacity-85">{d.readiness.reason}</p>}
            </div>
          )}
          {d.summary && (
            <>
              <p className="mt-4 text-xs font-medium text-white/70">Project understanding</p>
              <p className="mt-1.5 text-[0.95rem] leading-relaxed text-white/90">{d.summary}</p>
            </>
          )}
          <Bullets title="Recommended assumptions" note="Decisions we can make without asking. Not confirmed by the client." items={d.assumptions} dot="bg-sky-300" />
          <Bullets title="Scope considerations" items={d.scope ?? d.flags} dot="bg-amber-300" titleTone="text-amber-200/90" />
          {(d.sketch ?? []).length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-medium text-white/70">First prototype, as Claude pictures it</p>
              <ol className="mt-2 grid gap-1.5">
                {d.sketch!.map((step, n) => (
                  <li key={n} className="flex gap-3 text-sm leading-snug text-white/80">
                    <span className="num mt-px grid h-5 w-5 flex-none place-items-center rounded-full bg-white/[0.07] text-[0.65rem] text-white/70">{n + 1}</span>
                    {step}
                  </li>
                ))}
              </ol>
              <p className="mt-2 text-xs text-muted-2">The questions below are meant to confirm or correct this.</p>
            </div>
          )}
        </div>
        {i.message && (
          <details className="group border-t border-line px-5 py-3">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-sm text-muted hover:text-white [&::-webkit-details-marker]:hidden">
              <svg className="h-3 w-3 transition-transform group-open:rotate-90" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 3.5L10.5 8 6 12.5" />
              </svg>
              What {first} wrote
            </summary>
            <p className="mt-2 whitespace-pre-wrap border-l-2 border-line-strong pl-3 text-sm leading-relaxed text-white/80">{i.message}</p>
          </details>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-5 py-2.5 text-xs text-muted-2">
          <span>
            By Claude{d.generatedAt ? ` · ${fmt(d.generatedAt)}` : ''}. Suggestions only: review before sending anything. Reassesses on its own when {first} sends answers.
          </span>
          <button
            type="button"
            className="ml-auto text-xs text-muted hover:text-white"
            onClick={regenerate}
            title="Rereads the request, your notes, emails and every answer so far, and updates the questions. Answers, your questions and your edits are kept."
          >
            Reassess
          </button>
        </div>
      </section>

      {problem && <p className="-mt-3 text-sm text-red-300" role="alert">{problem}</p>}
      {flash && (
        <p className="-mt-3 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-100" role="status">
          {flash}
        </p>
      )}

      {/* Progress */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Meter label="Before the call" list={before} target="before-h" />
        <Meter label="On the call" list={onCall} target="call-h" />
      </div>

      {pasting ? (
        <ReplyMatcher
          inquiry={i}
          questions={questions}
          by={by}
          onSave={save}
          onClose={(saved) => {
            setPasting(false);
            if (saved) notify(saved);
          }}
        />
      ) : (
        <div className="-my-2 flex flex-wrap items-center gap-x-5 gap-y-2">
          <button type="button" className="flex items-center gap-2 text-sm text-accent hover:text-accent-hover" onClick={() => setPasting(true)}>
            <Spark className="h-4 w-4" />
            Paste {first}'s email reply
          </button>
          <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm text-muted">
            <input type="checkbox" className="h-4 w-4 accent-[#3b7bff]" checked={hideAnswered} onChange={(e) => setHideAnswered(e.target.checked)} />
            Hide answered
          </label>
        </div>
      )}

      <Section
        id="before-h"
        timing="before"
        title="Before the call"
        subtitle={`Quick questions ${first} can answer ahead of time.`}
        first={first}
        list={before}
        hideAnswered={hideAnswered}
        onUpdate={update}
        onRemove={remove}
        onAdd={add}
        action={
          before.some((q) => !q.answered) ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={emailBefore}>
              Email {before.filter((q) => !q.answered).length === 1 ? 'it' : 'them'} to {first}
            </button>
          ) : null
        }
        status={<LinkStatus inquiry={i} first={first} copied={copied === 'link'} onCopy={copyLink} shownLink={shownLink} />}
      />

      <Section
        id="call-h"
        timing="call"
        title="On the call"
        subtitle="Talk these through on the discovery call."
        first={first}
        list={onCall}
        hideAnswered={hideAnswered}
        onUpdate={update}
        onRemove={remove}
        onAdd={add}
        action={
          onCall.some((q) => !q.answered) || ideas.some((q) => !q.answered) ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={copyCallNotes}>
              {copied === 'notes' ? 'Copied' : 'Copy as call notes'}
            </button>
          ) : null
        }
      />

      <Section
        id="ideas-h"
        timing="call"
        kind="idea"
        title="Ideas to make it stronger"
        subtitle={`Suggestions to raise on the call. Tick the ones ${first} wants, and note what they said.`}
        first={first}
        list={ideas}
        hideAnswered={hideAnswered}
        onUpdate={update}
        onRemove={remove}
        onAdd={add}
        action={null}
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

type Timing = DiscoveryQuestion['timing'];

function Section({
  id,
  timing,
  title,
  subtitle,
  first,
  list,
  hideAnswered,
  onUpdate,
  onRemove,
  onAdd,
  action,
  status,
  kind = 'need',
}: {
  id: string;
  timing: Timing;
  /** Ideas are listed without topic headings, and new ones are ideas too. */
  kind?: 'need' | 'idea';
  title: string;
  subtitle: string;
  first: string;
  list: DiscoveryQuestion[];
  hideAnswered: boolean;
  onUpdate: (id: string, change: Partial<DiscoveryQuestion>) => void;
  onRemove: (id: string) => void;
  onAdd: (timing: Timing, question: string, kind?: 'need' | 'idea') => void;
  action: React.ReactNode;
  status?: React.ReactNode;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const shown = hideAnswered ? list.filter((q) => !q.answered) : list;
  const groups = [...shown.reduce((m, q) => m.set(q.topic, [...(m.get(q.topic) ?? []), q]), new Map<string, DiscoveryQuestion[]>())]
    .sort((a, b) => topicRank(a[0]) - topicRank(b[0]))
    .map(([topic, qs]) => [topic, [...qs].sort(byPriority)] as [string, DiscoveryQuestion[]]);
  const addIt = () => {
    const text = draft.trim();
    if (!text) return;
    onAdd(timing, text, kind);
    setDraft('');
    setAdding(false);
  };
  return (
    <section aria-labelledby={id} className="scroll-mt-4">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2 border-b border-line pb-3">
        <div className="min-w-[14rem] flex-1">
          <h2 id={id} className="text-base text-white">{title}</h2>
          <p className="text-sm text-muted">{subtitle}</p>
        </div>
        {action}
      </div>
      {status}
      {list.length === 0 && <p className="mt-3 text-sm text-muted-2">None yet.</p>}
      {list.length > 0 && shown.length === 0 && <p className="mt-3 text-sm text-emerald-300/90">All answered.</p>}
      <div className="mt-2 grid gap-4">
        {groups.map(([topic, qs]) => (
          <div key={topic}>
            {kind === 'need' && <h3 className="mt-2 text-[0.7rem] font-medium uppercase tracking-wider text-muted-2">{topic}</h3>}
            <ul className="mt-1">
              {qs.map((q) => (
                <QuestionRow key={q.id} q={q} first={first} onUpdate={onUpdate} onRemove={onRemove} />
              ))}
            </ul>
          </div>
        ))}
      </div>
      {adding ? (
        <div className="mt-3 rounded-lg border border-line p-3">
          <label htmlFor={`add-${id}`} className="text-sm text-muted">{kind === 'idea' ? 'Your idea, as a question to them' : 'Your question'}</label>
          <textarea
            id={`add-${id}`}
            className="input mt-1 min-h-[3.5rem]"
            rows={2}
            maxLength={500}
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                addIt();
              }
              if (e.key === 'Escape') setAdding(false);
            }}
          />
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn btn-primary btn-sm" onClick={addIt} disabled={!draft.trim()}>
              Add question
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="mt-2 px-1 text-sm text-accent/90 hover:text-accent" onClick={() => setAdding(true)}>
          {kind === 'idea' ? '+ Add an idea' : '+ Add a question'}
        </button>
      )}
    </section>
  );
}

/** Where the client's questions link stands: not sent, sent, or answered. */
function LinkStatus({
  inquiry: i,
  first,
  copied,
  onCopy,
  shownLink,
}: {
  inquiry: Inquiry;
  first: string;
  copied: boolean;
  onCopy: () => void;
  shownLink: string | null;
}) {
  const q = i.questionnaire;
  const day = (t: { toDate(): Date } | null | undefined) => (t ? dayLabel.format(t.toDate()) : '');
  const expired = !!q?.expiresAt && q.expiresAt.toMillis() <= Date.now();
  const lasts = q?.expiresAt && !expired ? ` The link works until ${day(q.expiresAt)}.` : '';
  const text = expired
    ? `The questions link expired ${day(q!.expiresAt)}. Email or copy it again to reopen it for 30 days.`
    : q?.submittedAt
      ? `${first} answered ${q.answers ?? 'some'} question${q.answers === 1 ? '' : 's'} through the questions link on ${day(q.submittedAt)}.${lasts}`
      : q?.sentAt
        ? `Questions link sent ${day(q.sentAt)}. No answers yet.${lasts}`
        : `${first} can answer these on a private page that works for 30 days. Email them, or copy the link.`;
  return (
    <div className={`mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-sm ${expired ? 'bg-amber-400/[0.08] text-amber-100/90' : q?.submittedAt ? 'bg-emerald-400/[0.07] text-emerald-100/90' : 'bg-white/[0.03] text-muted'}`}>
      <span className="min-w-0 flex-1">{text}</span>
      <button type="button" className="flex-none text-sm text-accent hover:text-accent-hover" onClick={onCopy}>
        {copied ? 'Link copied' : 'Copy link'}
      </button>
      {shownLink && (
        <label className="block w-full pt-1 text-xs text-muted">
          Your browser blocked copying. Select the link and copy it:
          <input className="input mt-1 h-9 py-0 font-mono text-xs" readOnly value={shownLink} onFocus={(e) => e.currentTarget.select()} autoFocus />
        </label>
      )}
    </div>
  );
}

function QuestionRow({
  q,
  first,
  onUpdate,
  onRemove,
}: {
  q: DiscoveryQuestion;
  first: string;
  onUpdate: (id: string, change: Partial<DiscoveryQuestion>) => void;
  onRemove: (id: string) => void;
}) {
  const [mode, setMode] = useState<'view' | 'answer' | 'edit' | 'remove'>('view');
  const [text, setText] = useState(q.answer);
  const [wording, setWording] = useState(q.question);
  const [timing, setTiming] = useState<Timing>(q.timing);

  const commitAnswer = () => {
    setMode('view');
    const value = text.trim();
    if (value !== q.answer) onUpdate(q.id, value ? { answer: value, answered: true, answeredBy: 'admin' } : { answer: '' });
  };
  const commitEdit = () => {
    const value = wording.trim();
    if (!value) return;
    setMode('view');
    if (value !== q.question || timing !== q.timing) onUpdate(q.id, { question: value, timing, edited: q.source !== 'you' });
  };
  const source =
    q.answeredBy === 'client' ? `From ${first}, through the questions link` : q.answeredBy === 'email' ? `From ${first}'s email` : null;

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
        {mode === 'edit' ? (
          <div>
            <textarea
              className="input min-h-[3.5rem]"
              rows={2}
              maxLength={500}
              autoFocus
              aria-label="Question"
              value={wording}
              onChange={(e) => setWording(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  commitEdit();
                }
                if (e.key === 'Escape') setMode('view');
              }}
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {q.kind !== 'idea' && (
                <div className="inline-flex rounded-lg border border-line p-0.5 text-xs" role="group" aria-label="When to ask">
                  {(['before', 'call'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={timing === t}
                      onClick={() => setTiming(t)}
                      className={`rounded-md px-2.5 py-1 ${timing === t ? 'bg-white/10 text-white' : 'text-muted hover:text-white'}`}
                    >
                      {t === 'before' ? 'Before the call' : 'On the call'}
                    </button>
                  ))}
                </div>
              )}
              <button type="button" className="btn btn-primary btn-sm" onClick={commitEdit} disabled={!wording.trim()}>
                Save
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setWording(q.question);
                  setTiming(q.timing);
                  setMode('view');
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3">
            <p className={`min-w-0 flex-1 text-[0.95rem] leading-snug ${q.answered ? 'text-white/60' : 'text-white/90'}`}>
              {q.question}
              {q.source === 'you' && <span className="ml-2 align-middle text-[0.65rem] uppercase tracking-wider text-muted-2">Yours</span>}
              {q.edited && <span className="ml-2 align-middle text-[0.65rem] uppercase tracking-wider text-muted-2">Edited</span>}
            </p>
            {mode === 'remove' ? (
              <span className="flex flex-none items-center gap-2 text-xs">
                <span className="text-muted">Remove?</span>
                <button type="button" className="text-red-300 hover:text-red-200" onClick={() => onRemove(q.id)}>
                  Remove
                </button>
                <button type="button" className="text-muted hover:text-white" onClick={() => setMode('view')}>
                  Keep
                </button>
              </span>
            ) : (
              <span className="flex flex-none gap-3 text-xs text-muted-2 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
                <button type="button" className="hover:text-white" onClick={() => setMode('edit')}>
                  Edit
                </button>
                <button type="button" className="hover:text-red-300" onClick={() => setMode('remove')}>
                  Remove
                </button>
              </span>
            )}
          </div>
        )}
        {mode !== 'edit' && (q.priority || q.why) && (
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-muted-2">
            {q.priority && q.kind !== 'idea' && (
              <span className={`rounded px-1.5 py-px text-[0.65rem] font-medium uppercase tracking-wider ${PRIORITY_STYLE[q.priority]}`}>{q.priority}</span>
            )}
            {q.why && <span>{q.why}</span>}
          </p>
        )}

        {mode === 'answer' ? (
          <div className="mt-2">
            <textarea
              className="input min-h-[4.5rem]"
              rows={2}
              maxLength={3000}
              autoFocus
              placeholder="What they said"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onBlur={commitAnswer}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) commitAnswer();
                if (e.key === 'Escape') {
                  setText(q.answer);
                  setMode('view');
                }
              }}
            />
            <p className="mt-1 text-[0.7rem] text-muted-2">Saves when you click away. Esc to cancel.</p>
          </div>
        ) : q.answer ? (
          <div className="mt-2">
            <button
              type="button"
              onClick={() => {
                setText(q.answer);
                setMode('answer');
              }}
              className="block w-full whitespace-pre-wrap border-l-2 border-emerald-400/60 bg-emerald-400/[0.05] py-1.5 pl-3 pr-2 text-left text-sm text-white/85 hover:bg-emerald-400/[0.09]"
              title="Edit answer"
            >
              {q.answer}
            </button>
            {source && <p className="mt-1 text-[0.7rem] text-emerald-300/70">{source}</p>}
          </div>
        ) : (
          mode !== 'edit' && (
            <button type="button" className="mt-1 text-xs text-accent/80 hover:text-accent" onClick={() => setMode('answer')}>
              + Add their answer
            </button>
          )
        )}
      </div>
    </li>
  );
}

/**
 * "Paste their email reply": Claude matches the reply to the questions
 * (extractAnswers, which saves nothing); you review, edit and save.
 */
function ReplyMatcher({
  inquiry: i,
  questions,
  by,
  onSave,
  onClose,
}: {
  inquiry: Inquiry;
  questions: DiscoveryQuestion[];
  by: string;
  onSave: (next: DiscoveryQuestion[]) => Promise<void>;
  onClose: (savedMessage?: string) => void;
}) {
  const first = i.name.split(/\s+/)[0];
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<'input' | 'matching' | 'review' | 'saving'>('input');
  const [found, setFound] = useState<{ questionId: string; answer: string; include: boolean }[]>([]);
  const [other, setOther] = useState('');
  const [keepOther, setKeepOther] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const byId = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);

  const match = async () => {
    setPhase('matching');
    setError(null);
    try {
      const res = await httpsCallable(firebase().functions, 'extractAnswers', { timeout: 150_000 })({ inquiryId: i.id, text });
      const data = res.data as { answers: { questionId: string; answer: string }[]; other: string };
      setFound(data.answers.map((a) => ({ ...a, include: true })));
      setOther(data.other);
      setPhase('review');
    } catch (e) {
      setError(errorMessage(e, 'Claude could not match this reply. Please try again.'));
      setPhase('input');
    }
  };

  const saveAll = async () => {
    const chosen = new Map(found.filter((f) => f.include && f.answer.trim()).map((f) => [f.questionId, f.answer.trim()]));
    setPhase('saving');
    setError(null);
    try {
      if (chosen.size) {
        await onSave(questions.map((q) => (chosen.has(q.id) ? { ...q, answer: chosen.get(q.id)!, answered: true, answeredBy: 'email' as const } : q)));
      }
      if (keepOther && other.trim()) {
        await addDoc(collection(doc(firebase().db, 'inquiries', i.id), 'activity'), {
          type: 'note',
          text: `From ${first}'s email: ${other.trim()}`,
          by,
          at: serverTimestamp(),
        });
      }
      onClose(
        chosen.size
          ? `Saved ${chosen.size} answer${chosen.size === 1 ? '' : 's'} from ${first}'s email.`
          : keepOther && other.trim()
            ? 'Saved the rest of their reply as a note.'
            : undefined,
      );
    } catch {
      setError('Could not save. Please try again.');
      setPhase('review');
    }
  };

  const chosenCount = found.filter((f) => f.include && f.answer.trim()).length;

  return (
    <section className="rounded-xl border border-accent/30 bg-accent/[0.04] p-4 sm:p-5" aria-labelledby="paste-h">
      <div className="flex items-center justify-between gap-3">
        <h2 id="paste-h" className="flex items-center gap-2 text-base text-white">
          <Spark className="h-4 w-4 text-emerald-300" />
          {phase === 'review' || phase === 'saving' ? 'Check the answers Claude found' : `Paste ${first}'s email reply`}
        </h2>
        <button type="button" className="text-sm text-muted hover:text-white" onClick={() => onClose()}>
          Cancel
        </button>
      </div>

      {(phase === 'input' || phase === 'matching') && (
        <>
          <p className="mt-1 text-sm text-muted">Claude matches each part of the reply to your questions. Nothing is saved until you check it.</p>
          <textarea
            className="input mt-3 min-h-[10rem]"
            rows={8}
            maxLength={20000}
            autoFocus
            aria-label={`${first}'s reply`}
            placeholder="Paste the whole reply here"
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={phase === 'matching'}
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-primary btn-sm" onClick={match} disabled={text.trim().length < 5 || phase === 'matching'} aria-busy={phase === 'matching'}>
              {phase === 'matching' ? 'Matching…' : 'Match to questions'}
            </button>
            {phase === 'matching' && <span className="text-xs text-muted-2">This takes a few seconds.</span>}
          </div>
        </>
      )}

      {(phase === 'review' || phase === 'saving') && (
        <>
          {found.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Claude didn't find answers to any of the questions in that reply.</p>
          ) : (
            <ul className="mt-3 grid gap-3">
              {found.map((f, n) => {
                const q = byId.get(f.questionId);
                if (!q) return null;
                const set = (change: Partial<typeof f>) => setFound((list) => list.map((x, k) => (k === n ? { ...x, ...change } : x)));
                return (
                  <li key={`${f.questionId}-${n}`} className={`rounded-lg border border-line bg-ink/40 p-3 ${f.include ? '' : 'opacity-50'}`}>
                    <label className="flex cursor-pointer items-start gap-3">
                      <input type="checkbox" className="mt-0.5 h-4 w-4 flex-none accent-[#3b7bff]" checked={f.include} onChange={(e) => set({ include: e.target.checked })} />
                      <span className="text-sm text-white/90">{q.question}</span>
                    </label>
                    <textarea
                      className="input mt-2 min-h-[3.5rem] text-sm"
                      rows={2}
                      maxLength={3000}
                      aria-label={`Answer to: ${q.question}`}
                      value={f.answer}
                      onChange={(e) => set({ answer: e.target.value })}
                      disabled={!f.include}
                    />
                    {q.answer && q.answer !== f.answer && f.include && <p className="mt-1 text-[0.7rem] text-amber-200/80">Replaces the answer you have now.</p>}
                  </li>
                );
              })}
            </ul>
          )}
          {other && (
            <div className="mt-3 rounded-lg border border-line bg-ink/40 p-3">
              <p className="text-xs text-muted">Also in their reply</p>
              <p className="mt-1 text-sm text-white/85">{other}</p>
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm text-muted">
                <input type="checkbox" className="h-4 w-4 accent-[#3b7bff]" checked={keepOther} onChange={(e) => setKeepOther(e.target.checked)} />
                Save this as a note
              </label>
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={saveAll}
              disabled={phase === 'saving' || (!chosenCount && !(keepOther && other.trim()))}
              aria-busy={phase === 'saving'}
            >
              {phase === 'saving' ? 'Saving…' : chosenCount ? `Save ${chosenCount} answer${chosenCount === 1 ? '' : 's'}` : 'Save note'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPhase('input')} disabled={phase === 'saving'}>
              Back to the reply
            </button>
          </div>
        </>
      )}
      {error && <p className="mt-3 text-sm text-red-300" role="alert">{error}</p>}
    </section>
  );
}

/** A titled list in the analysis card; nothing when empty. */
function Bullets({ title, note, items, dot, titleTone = 'text-white/70' }: { title: string; note?: string; items?: string[]; dot: string; titleTone?: string }) {
  if (!items?.length) return null;
  return (
    <div className="mt-4">
      <p className={`text-xs font-medium ${titleTone}`}>
        {title}
        {note && <span className="font-normal text-muted-2"> · {note}</span>}
      </p>
      <ul className="mt-1.5 grid gap-1.5">
        {items.map((t) => (
          <li key={t} className="flex gap-2.5 text-sm leading-snug text-white/75">
            <span className={`mt-[0.45rem] h-1.5 w-1.5 flex-none rounded-full ${dot}`} aria-hidden="true" />
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Spark({ className = '' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z" />
    </svg>
  );
}
