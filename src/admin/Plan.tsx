import { useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { firebase } from '../lib/firebase';
import Build from './Build';
import type { EmailPreset } from './parts';
import {
  changeLabel,
  dayLabel,
  errorMessage,
  estimateHours,
  fmt,
  planToText,
  READINESS_LABEL,
  readyBlockers,
  SOW_STATE_LABEL,
  sowHeading,
  sowSections,
  sowState,
  SPRINT_TERMS,
  usd,
  type Inquiry,
  type ScopeChange,
  type SowSection,
} from './shared';

/**
 * The Plan tab: the project scope and its statement of work
 * (functions/src/plan.ts). Claude drafts the scope once. After that it changes
 * only when the engineer accepts a change Claude proposed, and the document is
 * rendered from the scope by plain code (sowSections), never rewritten. The engineer reviews it, revises it with Claude,
 * sets the price and delivery, and sends it to the client through the email
 * panel, where the text can still be edited. It moves from draft (sent for
 * review) to ready for approval to approved. The deliverables and terms come
 * from SPRINT_TERMS, not from Claude. The internal assessment never leaves this page.
 */


type Props = { inquiry: Inquiry; onEmail: (preset: EmailPreset) => void; onTab: (t: 'discovery') => void };

/** The Plan tab: the statement of work and, once the client signs it off, the build plan. */
export default function Plan(props: Props) {
  const i = props.inquiry;
  const hasPlan = i.plan?.status === 'ready' && !!i.plan.title;
  const [view, setView] = useState<'plan' | 'build'>(() => (i.plan?.approvedAt && i.build ? 'build' : 'plan'));
  if (!hasPlan) return <ClientPlan {...props} onApproved={() => setView('build')} />;
  return (
    <div className="grid gap-5">
      <div className="inline-flex justify-self-start rounded-lg border border-line p-0.5 text-sm" role="tablist" aria-label="Plan views">
        {(
          [
            ['plan', 'Statement of work'],
            ['build', 'Build plan'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            onClick={() => setView(id)}
            className={`rounded-md px-3 py-1.5 transition-colors ${view === id ? 'bg-white/10 text-white' : 'text-muted hover:text-white'}`}
          >
            {label}
            {id === 'build' && i.build?.status === 'drafting' && <span className="ml-1.5 text-xs text-muted-2">writing…</span>}
          </button>
        ))}
      </div>
      {view === 'build' ? <Build inquiry={i} /> : <ClientPlan {...props} onApproved={() => setView('build')} />}
    </div>
  );
}

function ClientPlan({ inquiry: i, onEmail, onTab, onApproved }: Props & { onApproved: () => void }) {
  const p = i.plan;
  const first = i.name.split(/\s+/)[0];
  const [busy, setBusy] = useState(false);
  const [revising, setRevising] = useState(false);
  const [guidance, setGuidance] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const readiness = i.discovery?.readiness;
  const drafting = busy || p?.status === 'drafting';
  const client = i.company || i.name;
  const [price, setPrice] = useState(p?.price ? String(p.price) : '');
  const [delivery, setDelivery] = useState(p?.delivery ?? '');
  const [termsSaved, setTermsSaved] = useState(false);
  const [proposing, setProposing] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const saveTerms = async () => {
    setProblem(null);
    const n = Math.round(Number(price.replace(/[$,\s]/g, '')));
    if (price.trim() && !(n > 0 && n <= 1_000_000)) {
      setProblem('Enter the price in whole dollars, e.g. 995.');
      return;
    }
    try {
      await updateDoc(doc(firebase().db, 'inquiries', i.id), {
        'plan.price': price.trim() ? n : null,
        'plan.delivery': delivery.trim() || null,
        updatedAt: serverTimestamp(),
      });
      setPrice(price.trim() ? String(n) : '');
      setTermsSaved(true);
      setTimeout(() => setTermsSaved(false), 2500);
    } catch {
      setProblem('Could not save the price. Please try again.');
    }
  };

  /** Moves the statement of work between draft, ready for approval and approved. */
  const mark = async (field: 'readyAt' | 'approvedAt', on: boolean) => {
    setProblem(null);
    try {
      await updateDoc(doc(firebase().db, 'inquiries', i.id), { [`plan.${field}`]: on ? serverTimestamp() : null, updatedAt: serverTimestamp() });
      if (field === 'approvedAt' && on) onApproved();
    } catch {
      setProblem('Could not save. Please try again.');
    }
  };

  /** Drafts the first scope, or (fresh) starts over from discovery, replacing the current one. */
  const draft = async (fresh = false) => {
    setBusy(true);
    setProblem(null);
    try {
      await httpsCallable(firebase().functions, 'draftPlan', { timeout: 300_000 })({ inquiryId: i.id, fresh });
      setRevising(false);
      setGuidance('');
    } catch (e) {
      setProblem(errorMessage(e, 'The statement of work failed. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  /** Asks Claude to propose changes to the scope. Nothing changes until one is accepted. */
  const propose = async () => {
    setProposing(true);
    setProblem(null);
    setNotice(null);
    try {
      const res = await httpsCallable<unknown, { changes: number }>(firebase().functions, 'reviseScope', { timeout: 300_000 })({ inquiryId: i.id, guidance });
      setRevising(false);
      setGuidance('');
      if (!res.data.changes) setNotice('Claude checked the scope and found nothing to change.');
    } catch (e) {
      setProblem(errorMessage(e, 'Claude could not review the scope. Please try again.'));
    } finally {
      setProposing(false);
    }
  };

  /** Accepts or dismisses proposed changes. Accepted ones are applied by the server, exactly as written. */
  const decide = async (ids: string[], accept: boolean) => {
    setDeciding(true);
    setProblem(null);
    setNotice(null);
    try {
      await httpsCallable(firebase().functions, 'applyScopeChanges')({ inquiryId: i.id, ids, accept });
    } catch (e) {
      setProblem(errorMessage(e, 'Could not save. Please try again.'));
    } finally {
      setDeciding(false);
    }
  };

  const copy = async () => {
    if (!p) return;
    try {
      await navigator.clipboard.writeText(planToText(p, client));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setProblem('Could not copy. Your browser blocked the clipboard.');
    }
  };

  const send = () => {
    if (!p) return;
    const ready = sowState(p) === 'ready';
    onEmail({
      kind: 'plan',
      subject: ready ? `Statement of work for your approval: ${p.title ?? 'your prototype'}` : `Draft statement of work for your review: ${p.title ?? 'your prototype'}`,
      body: [
        `Hi ${first},`,
        '',
        ready
          ? "Here's the final statement of work for your prototype. Please read it through and reply to approve it, or tell us what should change."
          : "Here's a draft statement of work for your prototype, based on your idea and your answers. Please review the proposed scope and let us know what you would like to change.",
        '',
        planToText(p, client),
      ].join('\n'),
    });
  };

  /* ---------------------------------------------- No plan, drafting, failed */

  if (!p || drafting || p.status === 'failed' || !p.title) {
    return (
      <div className="rounded-xl border border-line p-6 text-center">
        {drafting ? (
          <>
            <p className="text-white/90">Claude is drafting the statement of work…</p>
            <p className="mt-1 text-sm text-muted">This takes up to a minute. You can leave this page.</p>
          </>
        ) : p?.status === 'failed' ? (
          <>
            <p className="text-white/90">The statement of work didn't work this time.</p>
            <p className="mt-1 text-sm text-muted">{p.error ?? 'Unknown error.'}</p>
            <button type="button" className="btn btn-primary btn-sm mt-4" onClick={() => draft()}>
              Try again
            </button>
          </>
        ) : (
          <>
            <p className="text-white/90">No statement of work yet</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              {readiness?.status === 'ready'
                ? 'Discovery is ready for scoping. Claude turns it into a statement of work you can review and send for approval.'
                : readiness
                  ? `Discovery says "${READINESS_LABEL[readiness.status]}". Claude will still draft a statement of work and list what's open, and it drafts one on its own once discovery is ready.`
                  : `Claude drafts a statement of work from ${first}'s idea and answers.`}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button type="button" className={`btn btn-sm ${readiness?.status === 'ready' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => draft()}>
                Draft the statement of work
              </button>
              {readiness?.status !== 'ready' && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onTab('discovery')}>
                  Go to discovery
                </button>
              )}
            </div>
          </>
        )}
        {problem && <p className="mt-3 text-sm text-red-300" role="alert">{problem}</p>}
      </div>
    );
  }

  /* ---------------------------------------------- Ready */

  const stale = !!(i.discovery?.generatedAt && p.basedOn && i.discovery.generatedAt.toMillis() > p.basedOn.toMillis());
  const state = sowState(p);
  const blockers = state === 'draft' ? readyBlockers(p) : [];
  const open = p.openQuestions?.length ?? 0;
  const markReady = () => {
    const unsettled = [
      ...(open ? [`${open === 1 ? 'one question is' : `${open} questions are`} still open`] : []),
      ...(p.objectiveStatus === 'proposed' ? ["the objective is Claude's proposal, not yet confirmed by the client"] : []),
      ...(p.proposedChanges?.length ? [`${p.proposedChanges.length} proposed scope change${p.proposedChanges.length === 1 ? ' is' : 's are'} undecided`] : []),
    ];
    if (unsettled.length && !window.confirm(`Before you mark it ready: ${unsettled.join('; ')}. Mark it ready for approval anyway?`)) return;
    void mark('readyAt', true);
  };

  return (
    <div className="grid gap-6">
      <section className="rounded-xl border border-line bg-white/[0.02] p-5" aria-labelledby="plan-h">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p id="plan-h" className="text-xs font-medium uppercase tracking-wider text-emerald-300/90">
            Statement of work{p.version ? <span className="normal-case tracking-normal text-muted-2"> · Scope version {p.version}</span> : null}
          </p>
          <span className={`rounded-full px-2.5 py-0.5 text-xs ${state === 'approved' ? 'bg-emerald-400/15 text-emerald-200' : state === 'ready' ? 'bg-sky-400/15 text-sky-200' : 'bg-white/[0.07] text-white/80'}`}>
            {SOW_STATE_LABEL[state]}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {state !== 'approved' && (
            <button type="button" className="btn btn-primary btn-sm" onClick={send}>
              {state === 'ready' ? 'Send for approval' : 'Send draft for review'}
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>
            {copied ? 'Copied' : 'Copy as text'}
          </button>
          {state === 'draft' && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRevising((r) => !r)} aria-expanded={revising}>
              Change the scope
            </button>
          )}
        </div>
        <p className="mt-3 text-xs text-muted-2">
          Drafted by Claude{p.generatedAt ? ` · ${fmt(p.generatedAt)}` : ''}
          {p.sentAt ? ` · Last sent to ${first} ${dayLabel.format(p.sentAt.toDate())}` : ' · Not sent yet'}. You can edit the email before it goes out.
        </p>

        {state === 'draft' && (
          <div className="mt-4 grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-[9rem_1fr_auto] sm:items-end">
            <label className="text-sm text-muted">
              Price (USD)
              <input className="input mt-1" inputMode="numeric" placeholder="e.g. 995" value={price} onChange={(e) => setPrice(e.target.value)} />
            </label>
            <label className="text-sm text-muted">
              Delivery
              <input className="input mt-1" maxLength={200} placeholder="e.g. Within 5 business days of approval and payment" value={delivery} onChange={(e) => setDelivery(e.target.value)} />
            </label>
            <button type="button" className="btn btn-ghost btn-sm" onClick={saveTerms}>
              {termsSaved ? 'Saved' : 'Save'}
            </button>
            <p className="text-xs text-muted-2 sm:col-span-3">
              Use the{' '}
              <button type="button" className="underline hover:text-white" onClick={() => setDelivery(SPRINT_TERMS.standardDelivery)}>
                standard Sprint timing
              </button>{' '}
              only if you're confident it qualifies. Until both are set, the client sees them as pending.
            </p>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-3 text-sm">
          {state === 'draft' && (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={markReady} disabled={blockers.length > 0}>
                Mark ready for approval
              </button>
              <span className="text-xs text-muted-2">When you've reviewed the scope and the client's feedback, and the price and delivery are final.</span>
            </>
          )}
          {state === 'ready' && (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => mark('approvedAt', true)}>
                Mark approved
              </button>
              <span className="text-xs text-muted-2">When {first} replies to approve it. Claude then writes the build plan.</span>
              <button type="button" className="text-xs text-muted hover:text-white" onClick={() => mark('readyAt', false)}>
                Back to draft
              </button>
            </>
          )}
          {state === 'approved' && (
            <>
              <span className="text-emerald-200">
                Approved by {first} · {dayLabel.format(p.approvedAt!.toDate())}
                {p.price ? ` · ${usd(p.price)}` : ''}
              </span>
              <button type="button" className="text-xs text-muted hover:text-white" onClick={() => mark('approvedAt', false)}>
                Undo
              </button>
              <span className="w-full text-xs text-muted-2">A copy is kept as approved. Changes to the scope from here need the client's approval again.</span>
            </>
          )}
        </div>

        {blockers.length > 0 && (
          <ul className="mt-3 grid gap-1 rounded-lg bg-amber-400/[0.08] px-3 py-2 text-sm text-amber-100/90">
            <li className="font-medium">Before it's ready for approval:</li>
            {blockers.map((b) => (
              <li key={b}>· {b}</li>
            ))}
          </ul>
        )}
        {stale && state === 'draft' && (
          <p className="mt-3 rounded-lg bg-amber-400/[0.08] px-3 py-2 text-sm text-amber-100/90">
            Discovery has changed since the scope was last checked. Use Change the scope to have Claude propose any updates.
          </p>
        )}
        {revising && state === 'draft' && (
          <div className="mt-4 rounded-lg border border-line p-3">
            <label htmlFor="plan-guidance" className="text-sm text-muted">
              What should change? Claude turns this into a list of changes for you to accept or dismiss. Nothing else in the scope is touched. Leave it empty to check the scope against the latest discovery.
            </label>
            <textarea
              id="plan-guidance"
              className="input mt-1 min-h-[5rem]"
              rows={3}
              maxLength={3000}
              autoFocus
              placeholder="e.g. The client wants owners to approve big repairs. Add that, and drop the weekly email preview."
              value={guidance}
              onChange={(e) => setGuidance(e.target.value)}
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-primary btn-sm" onClick={propose} disabled={proposing}>
                {proposing ? 'Claude is working…' : 'Propose changes'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRevising(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="ml-auto text-xs text-muted hover:text-white"
                onClick={() =>
                  window.confirm('Start over from discovery? Claude writes a whole new scope without looking at this one, so what the client is offered may change. The price and delivery you set are kept.') &&
                  draft(true)
                }
              >
                Start over from discovery…
              </button>
            </div>
          </div>
        )}
        {notice && <p className="mt-3 text-sm text-muted">{notice}</p>}
        {problem && <p className="mt-3 text-sm text-red-300" role="alert">{problem}</p>}
      </section>

      <Changes
        changes={p.proposedChanges ?? []}
        working={!!p.proposing && !proposing}
        error={p.proposeError}
        editable={state === 'draft' && !deciding}
        onDecide={decide}
      />

      <section aria-labelledby="sow-doc-h">
        <p id="sow-doc-h" className="text-xs font-medium uppercase tracking-wider text-muted-2">What {first} will read</p>
        <article className="mt-2 rounded-xl border border-line bg-white/[0.03] px-6 py-7 sm:px-9">
          <p className="text-xs uppercase tracking-wider text-muted-2">Praxis RPT · Statement of work</p>
          <h2 className="mt-1.5 text-2xl leading-snug text-white">{p.title}</h2>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-2">Client</dt>
            <dd className="text-white/85">{client}</dd>
            <dt className="text-muted-2">Engagement</dt>
            <dd className="text-white/85">Prototype Sprint</dd>
            <dt className="text-muted-2">Status</dt>
            <dd className="text-white/85">{SOW_STATE_LABEL[state]}</dd>
          </dl>
          {sowSections(p).map((sec, n) => (
            <section key={sec.title} className="mt-8">
              <h3 className="text-base text-white">{sowHeading(n, sec.title)}</h3>
              <SowBody sec={sec} />
            </section>
          ))}
        </article>
      </section>

      <Internal
        plan={p}
        editable={state === 'draft' && !drafting}
        onConfirmObjective={() =>
          updateDoc(doc(firebase().db, 'inquiries', i.id), { 'plan.objectiveStatus': 'confirmed', updatedAt: serverTimestamp() }).catch(() => setProblem('Could not save. Please try again.'))
        }
      />
    </div>
  );
}

const CHANGE_TONE = { add: 'bg-emerald-400/15 text-emerald-200', remove: 'bg-red-400/15 text-red-200', modify: 'bg-sky-400/15 text-sky-200' } as const;

/** Scope changes Claude proposes. The scope stays as it is until the engineer accepts one. Never sent to the client. */
function Changes({ changes, working, error, editable, onDecide }: { changes: ScopeChange[]; working: boolean; error?: string; editable: boolean; onDecide: (ids: string[], accept: boolean) => void }) {
  if (!changes.length && !working && !error) return null;
  const minutes = changes.reduce((t, c) => t + (Number(c.minutes) || 0), 0);
  return (
    <section className="rounded-xl border border-sky-300/25 bg-sky-400/[0.03] p-5" aria-labelledby="changes-h">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="changes-h" className="text-sm text-white">
          Proposed scope changes{changes.length ? ` · ${changes.length}` : ''}
        </h3>
        {changes.length > 1 && editable && (
          <span className="flex gap-3 text-xs">
            <button type="button" className="text-muted underline hover:text-white" onClick={() => onDecide(changes.map((c) => c.id), true)}>
              Accept all
            </button>
            <button type="button" className="text-muted underline hover:text-white" onClick={() => onDecide(changes.map((c) => c.id), false)}>
              Dismiss all
            </button>
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-muted-2">
        {working
          ? 'Claude is checking the scope against the latest discovery…'
          : 'From Claude, for you to decide. The scope and the statement of work stay exactly as they are until you accept a change.'}
        {minutes !== 0 && !working ? ` Together: about ${minutes > 0 ? '+' : ''}${minutes} minutes of work.` : ''}
      </p>
      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
      <ul className="mt-3 grid gap-3">
        {changes.map((c) => {
          const { verb, where } = changeLabel(c);
          return (
            <li key={c.id} className="rounded-lg border border-line p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="flex flex-wrap items-center gap-2 text-xs text-muted-2">
                    <span className={`rounded-full px-2 py-0.5 ${CHANGE_TONE[c.kind]}`}>{verb}</span>
                    {where}
                    {c.target ? ` · ${c.target}` : ''}
                  </p>
                  {c.was && <p className="mt-1.5 text-white/55 line-through decoration-white/30">{c.was}</p>}
                  {c.text && <p className="mt-1 text-white/90">{c.text}</p>}
                  <p className="mt-1.5 text-xs text-muted-2">
                    {c.reason}
                    {c.impact ? ` · ${c.impact}` : ''}
                  </p>
                </div>
                {editable && (
                  <span className="flex flex-none items-center gap-3">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDecide([c.id], true)}>
                      Accept
                    </button>
                    <button type="button" className="text-xs text-muted hover:text-white" onClick={() => onDecide([c.id], false)}>
                      Dismiss
                    </button>
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const REC_LABEL = { sprint: 'Fits a Sprint', 'sprint-if-simplified': 'Fits a Sprint only if simplified', larger: 'Larger than a Sprint' } as const;

type InternalProps = { plan: NonNullable<Inquiry['plan']>; editable: boolean; onConfirmObjective: () => void };

/** Everything only the team sees: the objective's status, Claude's effort estimate, open questions, defaults, suggestions and notes. */
function Internal({ plan: p, editable, onConfirmObjective }: InternalProps) {
  const e = p.estimate;
  const hours = e ? estimateHours(e) : null;
  const lists: [string, string[] | undefined, string][] = [
    ['Still open', p.openQuestions, 'bg-amber-300'],
    ['Engineering decisions (no client approval needed)', p.decisions, 'bg-white/30'],
    ['Suggestions (not in scope)', p.suggestions, 'bg-sky-300'],
    ['Notes for the build', p.teamNotes, 'bg-white/30'],
  ];
  const objective = p.objectiveStatus ?? (p.objective ? 'confirmed' : 'missing');
  return (
    <section className="rounded-xl border border-dashed border-line p-4" aria-labelledby="team-h">
      <h3 id="team-h" className="text-xs font-medium uppercase tracking-wider text-muted-2">For the team · never sent</h3>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="text-white">Objective:</span>
        {objective === 'confirmed' ? (
          <span className="text-emerald-200">Confirmed by the client</span>
        ) : objective === 'proposed' ? (
          <>
            <span className="text-amber-100/90">Proposed by Claude, awaiting the client's confirmation</span>
            {editable && (
              <button type="button" className="text-xs text-muted underline hover:text-white" onClick={onConfirmObjective}>
                Mark confirmed
              </button>
            )}
          </>
        ) : (
          <span className="text-amber-100/90">Missing. Ask the client what decision the prototype should help them make.</span>
        )}
      </div>
      {e && hours && (
        <div className="mt-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm text-white">Scope assessment</p>
            <span className={`rounded-full px-2.5 py-0.5 text-xs ${e.recommendation === 'sprint' ? 'bg-white/[0.07] text-white/80' : 'bg-amber-400/15 text-amber-200'}`}>
              {REC_LABEL[e.recommendation]}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-2">Claude's illustrative estimate, not a measured time. You decide the engagement and price.</p>
          <table className="mt-3 w-full text-sm">
            <tbody>
              {e.breakdown.map((r) => (
                <tr key={r.area} className="border-t border-line align-top">
                  <td className="py-1.5 pr-3 text-white/85">
                    {r.area}
                    <span className="block text-xs text-muted-2">{r.drivers}</span>
                  </td>
                  <td className="num py-1.5 text-right text-white/80">{r.minutes} min</td>
                </tr>
              ))}
              <tr className="border-t border-line">
                <td className="py-1.5 pr-3 text-white">Estimated implementation</td>
                <td className="num py-1.5 text-right text-white">{hours.work} h</td>
              </tr>
              <tr>
                <td className="py-1 pr-3 text-white/80">With {e.contingencyPercent}% contingency</td>
                <td className="num py-1 text-right text-white/80">{hours.withContingency} h</td>
              </tr>
            </tbody>
          </table>
          {e.basis && <p className="mt-2 text-sm text-white/75">{e.basis}</p>}
          <p className="mt-1 text-xs text-muted-2">Discovery, client communication and the round of changes can take more time.</p>
          <Bullets title="Risks" items={e.risks} dot="bg-amber-300" />
          <Bullets title="Could be simplified or deferred" items={e.simplify} dot="bg-white/30" />
        </div>
      )}
      {lists.map(([title, items, dot]) => (
        <Bullets key={title} title={title} items={items} dot={dot} />
      ))}
    </section>
  );
}

function Bullets({ title, items, dot }: { title: string; items?: string[]; dot: string }) {
  if (!items?.length) return null;
  return (
    <>
      <p className="mt-4 text-xs font-medium text-white/70">{title}</p>
      <ul className="mt-1.5 grid gap-1.5 text-sm text-white/80">
        {items.map((t) => (
          <li key={t} className="flex gap-2.5">
            <span className={`mt-[0.45rem] h-1.5 w-1.5 flex-none rounded-full ${dot}`} aria-hidden="true" />
            {t}
          </li>
        ))}
      </ul>
    </>
  );
}

const dot = <span className="mt-[0.6rem] h-1.5 w-1.5 flex-none rounded-full bg-accent/80" aria-hidden="true" />;

/** One section of the statement of work, laid out for reading. */
function SowBody({ sec }: { sec: SowSection }) {
  if (sec.kind === 'text')
    return (
      <div className="mt-2 grid gap-3 text-[0.95rem] leading-relaxed text-white/80">
        {sec.items.map((t) => (
          <p key={t}>{t}</p>
        ))}
      </div>
    );
  if (sec.kind === 'terms')
    return (
      <dl className="mt-3 grid gap-x-5 gap-y-2 text-[0.95rem] leading-relaxed sm:grid-cols-[minmax(7rem,13rem)_1fr]">
        {sec.items.map((r) => (
          <div key={r.name} className="contents">
            <dt className="text-muted">{r.name}</dt>
            <dd className="text-white/85">{r.text}</dd>
          </div>
        ))}
      </dl>
    );
  if (sec.kind === 'objective')
    return (
      <div className="mt-2 text-[0.95rem] leading-relaxed text-white/85">
        {sec.items.map((o) => (
          <div key={o.primary}>
            <p>{o.primary}</p>
            {o.note && <p className="mt-2 text-sm italic text-white/60">{o.note}</p>}
            {o.secondary.length > 0 && (
              <>
                <p className="mt-3 text-white/70">It will also help you evaluate:</p>
                <ul className="mt-1.5 grid gap-2">
                  {o.secondary.map((t) => (
                    <li key={t} className="flex gap-3">
                      {dot}
                      {t}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ))}
      </div>
    );
  if (sec.kind === 'parts')
    return (
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {sec.items.map((a) => (
          <div key={a.name}>
            <p className="text-white">{a.name}</p>
            <ul className="mt-1.5 grid gap-1.5 text-[0.9rem] leading-relaxed text-white/80">
              {a.bullets.map((b) => (
                <li key={b} className="flex gap-2.5">
                  <span className="mt-[0.55rem] h-1 w-1 flex-none rounded-full bg-white/50" aria-hidden="true" />
                  {b}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    );
  return (
    <>
      {sec.intro && <p className="mt-2 text-[0.95rem] leading-relaxed text-white/80">{sec.intro}</p>}
      <ul className="mt-2.5 grid gap-2 text-[0.95rem] leading-relaxed text-white/85">
        {sec.items.map((t) => (
          <li key={t} className="flex gap-3">
            {dot}
            {t}
          </li>
        ))}
      </ul>
    </>
  );
}
