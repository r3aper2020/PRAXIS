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
type Filter = 'all' | 'open' | 'before' | 'call';

/**
 * The discovery questions Claude drafted for this inquiry: tick them off and
 * record answers as you learn them, email the pre-call ones to the client
 * (after review), or draft again with your notes taken into account.
 */
export default function Discovery({
  inquiry: i,
  onEmail,
}: {
  inquiry: Inquiry;
  onEmail: (preset: { subject: string; body: string }) => void;
}) {
  const d = i.discovery;
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const questions = d?.questions ?? [];
  const answered = questions.filter((q) => q.answered).length;
  const first = i.name.split(/\s+/)[0];

  const groups = useMemo(() => {
    const shown = questions.filter((q) =>
      filter === 'open' ? !q.answered : filter === 'before' ? q.timing === 'before' : filter === 'call' ? q.timing === 'call' : true,
    );
    const by = new Map<string, DiscoveryQuestion[]>();
    for (const q of shown) by.set(q.topic, [...(by.get(q.topic) ?? []), q]);
    return [...by.entries()].sort((a, b) => (TOPIC_ORDER.indexOf(a[0]) + 99) % 99 - (TOPIC_ORDER.indexOf(b[0]) + 99) % 99);
  }, [questions, filter]);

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
    const list = questions.filter((q) => q.timing === 'before' && !q.answered);
    const body = [
      `Hi ${first},`,
      '',
      'Thanks again for getting in touch. To make the most of our conversation, could you answer a few quick questions beforehand? Short answers are perfect, and skip anything you are not sure about.',
      '',
      list.map((q, n) => `${n + 1}. ${q.question}`).join('\n'),
      '',
      'Thanks!',
    ].join('\n');
    onEmail({ subject: 'A few questions before we talk', body });
  };

  const drafting = busy || d?.status === 'drafting';
  const beforeOpen = questions.filter((q) => q.timing === 'before' && !q.answered).length;

  return (
    <section className="mt-8 rounded-xl border border-line p-4 sm:p-5" aria-labelledby="discovery-h">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="discovery-h" className="text-lg">Discovery questions</h2>
        {d?.status === 'ready' && questions.length > 0 && (
          <span className="num text-sm text-muted">
            {answered} of {questions.length} answered
          </span>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          {d?.status === 'ready' && beforeOpen > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={emailBefore}>
              Email the {beforeOpen} pre-call question{beforeOpen === 1 ? '' : 's'}
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={regenerate} disabled={drafting}>
            {drafting ? 'Drafting…' : d ? 'Draft again' : 'Draft questions'}
          </button>
        </div>
      </div>

      {d?.status === 'ready' && questions.length > 0 && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">
          <div className="h-full rounded-full bg-emerald-400/70 transition-all" style={{ width: `${(answered / questions.length) * 100}%` }} />
        </div>
      )}

      {problem && <p className="mt-3 text-sm text-red-300" role="alert">{problem}</p>}

      {!d && !drafting && <p className="mt-3 text-sm text-muted">No questions drafted yet.</p>}
      {drafting && (
        <p className="mt-4 flex items-center gap-2.5 text-sm text-muted" role="status">
          <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
          Claude is reading the inquiry and drafting questions. This takes up to a minute.
        </p>
      )}
      {d?.status === 'failed' && !drafting && (
        <p className="mt-3 rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-200" role="alert">
          The draft failed: {d.error ?? 'unknown error'}. Use "Draft again" to retry.
        </p>
      )}

      {d?.status === 'ready' && !drafting && (
        <>
          {d.summary && <p className="mt-4 text-sm leading-relaxed text-white/85">{d.summary}</p>}
          {(d.flags ?? []).length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Flags">
              {d.flags!.map((f) => (
                <li key={f} className="rounded-full bg-amber-400/15 px-2.5 py-1 text-xs text-amber-100">{f}</li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Show">
            {(
              [
                ['all', 'All'],
                ['open', 'Unanswered'],
                ['before', 'Before the call'],
                ['call', 'On the call'],
              ] as [Filter, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={filter === id}
                onClick={() => setFilter(id)}
                className={`rounded-full px-2.5 py-1 text-xs ${filter === id ? 'bg-white text-ink' : 'bg-white/[0.05] text-muted hover:text-white'}`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-5">
            {groups.map(([topic, list]) => (
              <div key={topic}>
                <h3 className="text-xs uppercase tracking-wider text-muted-2">{topic}</h3>
                <ul className="mt-2 grid gap-2">
                  {list.map((q) => {
                    const editing = open === q.id;
                    const value = drafts[q.id] ?? q.answer;
                    return (
                      <li key={q.id} className={`rounded-lg border p-3 ${q.answered ? 'border-emerald-400/20 bg-emerald-400/[0.04]' : 'border-line'}`}>
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            className="mt-1 h-4 w-4 flex-none accent-[#34d399]"
                            checked={q.answered}
                            onChange={(e) => update(q.id, { answered: e.target.checked })}
                            aria-label={`Answered: ${q.question}`}
                          />
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm ${q.answered ? 'text-white/70' : 'text-white/90'}`}>{q.question}</p>
                            <p className="mt-1 text-xs text-muted-2">
                              <span className={q.timing === 'before' ? 'text-sky-200/80' : 'text-violet-200/80'}>{q.timing === 'before' ? 'Before the call' : 'On the call'}</span>
                              {q.why ? ` · ${q.why}` : ''}
                            </p>
                            {q.answer && !editing && (
                              <button type="button" onClick={() => setOpen(q.id)} className="mt-2 block w-full whitespace-pre-wrap rounded-md bg-white/[0.04] px-2.5 py-1.5 text-left text-sm text-white/85 hover:bg-white/[0.07]">
                                {q.answer}
                              </button>
                            )}
                            {editing ? (
                              <textarea
                                className="input mt-2 min-h-[4rem]"
                                rows={2}
                                maxLength={2000}
                                autoFocus
                                placeholder="Their answer"
                                value={value}
                                onChange={(e) => setDrafts((x) => ({ ...x, [q.id]: e.target.value }))}
                                onBlur={() => {
                                  setOpen(null);
                                  const text = value.trim();
                                  if (text !== q.answer) update(q.id, { answer: text, answered: text ? true : q.answered });
                                }}
                              />
                            ) : (
                              !q.answer && (
                                <button type="button" className="link mt-1.5 text-xs" onClick={() => setOpen(q.id)}>
                                  Add answer
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            {groups.length === 0 && <p className="text-sm text-muted-2">Nothing here.</p>}
          </div>
          <p className="mt-4 text-xs text-muted-2">
            Drafted by Claude{d.generatedAt ? ` on ${fmt(d.generatedAt)}` : ''}. Review before sending anything to the client. "Draft again" takes your notes, emails and answers into account.
          </p>
        </>
      )}
    </section>
  );
}
