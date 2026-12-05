import { useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { firebase } from '../lib/firebase';
import Build from './Build';
import type { EmailPreset } from './parts';
import { dayLabel, errorMessage, fmt, planToText, READINESS_LABEL, sowSections, type Inquiry, type SowSection } from './shared';

/**
 * The Plan tab: the statement of work Claude drafts from discovery
 * (functions/src/plan.ts). The engineer reviews it, revises it with Claude,
 * copies it, or sends it to the client through the email panel, where the
 * text can still be edited. Team notes never leave this page.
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

  const setApproved = async (approved: boolean) => {
    setProblem(null);
    try {
      await updateDoc(doc(firebase().db, 'inquiries', i.id), { 'plan.approvedAt': approved ? serverTimestamp() : null, updatedAt: serverTimestamp() });
      if (approved) onApproved();
    } catch {
      setProblem('Could not save. Please try again.');
    }
  };

  const draft = async (withGuidance = '') => {
    setBusy(true);
    setProblem(null);
    try {
      await httpsCallable(firebase().functions, 'draftPlan', { timeout: 300_000 })({ inquiryId: i.id, guidance: withGuidance });
      setRevising(false);
      setGuidance('');
    } catch (e) {
      setProblem(errorMessage(e, 'The statement of work failed. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!p) return;
    try {
      await navigator.clipboard.writeText(planToText(p));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setProblem('Could not copy. Your browser blocked the clipboard.');
    }
  };

  const send = () => {
    if (!p) return;
    onEmail({
      kind: 'plan',
      subject: `Statement of work for your sign-off: ${p.title ?? 'your prototype'}`,
      body: [
        `Hi ${first},`,
        '',
        "Here's the statement of work for your prototype, based on your idea and your answers. Please have a read through.",
        '',
        planToText(p),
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
                ? 'Discovery is ready for scoping. Claude turns it into a statement of work you can review and send for sign-off.'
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

  return (
    <div className="grid gap-6">
      <section className="rounded-xl border border-line bg-white/[0.02] p-5" aria-labelledby="plan-h">
        <p id="plan-h" className="text-xs font-medium uppercase tracking-wider text-emerald-300/90">Statement of work · draft by Claude</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-primary btn-sm" onClick={send}>
            {p.sentAt ? 'Send for sign-off again' : 'Send for sign-off'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>
            {copied ? 'Copied' : 'Copy as text'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRevising((r) => !r)} aria-expanded={revising}>
            Revise with Claude
          </button>
        </div>
        <p className="mt-3 text-xs text-muted-2">
          Drafted by Claude{p.generatedAt ? ` · ${fmt(p.generatedAt)}` : ''}
          {p.sentAt ? ` · Sent to ${first} ${dayLabel.format(p.sentAt.toDate())}` : ' · Not sent yet'}. You can edit the email before it goes out.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-3 text-sm">
          {p.approvedAt ? (
            <>
              <span className="text-emerald-200">Signed off by {first} · {dayLabel.format(p.approvedAt.toDate())}</span>
              <button type="button" className="text-xs text-muted hover:text-white" onClick={() => setApproved(false)}>
                Undo
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setApproved(true)}>
                Mark signed off
              </button>
              <span className="text-xs text-muted-2">When {first} confirms. Claude then writes the build plan.</span>
            </>
          )}
        </div>
        {stale && (
          <p className="mt-3 rounded-lg bg-amber-400/[0.08] px-3 py-2 text-sm text-amber-100/90">
            Discovery has new answers since this was drafted. Revise to bring it up to date.
          </p>
        )}
        {revising && (
          <div className="mt-4 rounded-lg border border-line p-3">
            <label htmlFor="plan-guidance" className="text-sm text-muted">What should change? Leave it empty to redraft from the latest discovery.</label>
            <textarea
              id="plan-guidance"
              className="input mt-1 min-h-[5rem]"
              rows={3}
              maxLength={3000}
              autoFocus
              placeholder="e.g. Make the patient side phone-first, and drop the reports screen."
              value={guidance}
              onChange={(e) => setGuidance(e.target.value)}
            />
            <div className="mt-2 flex gap-2">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => draft(guidance)}>
                Revise the statement of work
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRevising(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
        {problem && <p className="mt-3 text-sm text-red-300" role="alert">{problem}</p>}
      </section>

      <section aria-labelledby="sow-doc-h">
        <p id="sow-doc-h" className="text-xs font-medium uppercase tracking-wider text-muted-2">What {first} will read</p>
        <article className="mt-2 rounded-xl border border-line bg-white/[0.03] px-6 py-7 sm:px-9">
          <p className="text-xs uppercase tracking-wider text-muted-2">Statement of work</p>
          <h2 className="mt-1.5 text-2xl leading-snug text-white">{p.title}</h2>
          {p.overview && <p className="mt-3 text-base leading-relaxed text-white/85">{p.overview}</p>}
          {sowSections(p).map((sec) => (
            <section key={sec.title} className="mt-8">
              <h3 className="text-base text-white">{sec.title}</h3>
              <SowBody sec={sec} />
            </section>
          ))}
        </article>
      </section>

      {(!!p.openQuestions?.length || !!p.teamNotes?.length) && (
        <section className="rounded-xl border border-dashed border-line p-4" aria-labelledby="team-h">
          <h3 id="team-h" className="text-xs font-medium uppercase tracking-wider text-muted-2">For the team · not sent</h3>
          {!!p.openQuestions?.length && (
            <>
              <p className="mt-3 text-xs font-medium text-amber-200/90">Still open</p>
              <ul className="mt-1.5 grid gap-1.5 text-sm text-white/80">
                {p.openQuestions.map((t) => (
                  <li key={t} className="flex gap-2.5">
                    <span className="mt-[0.45rem] h-1.5 w-1.5 flex-none rounded-full bg-amber-300" aria-hidden="true" />
                    {t}
                  </li>
                ))}
              </ul>
            </>
          )}
          {!!p.teamNotes?.length && (
            <>
              <p className="mt-3 text-xs font-medium text-white/70">Notes for the build</p>
              <ul className="mt-1.5 grid gap-1.5 text-sm text-white/75">
                {p.teamNotes.map((t) => (
                  <li key={t} className="flex gap-2.5">
                    <span className="mt-[0.45rem] h-1.5 w-1.5 flex-none rounded-full bg-white/30" aria-hidden="true" />
                    {t}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}


const dot = <span className="mt-[0.6rem] h-1.5 w-1.5 flex-none rounded-full bg-accent/80" aria-hidden="true" />;

/** One section of the statement of work, laid out for reading. */
function SowBody({ sec }: { sec: SowSection }) {
  if (sec.kind === 'text') return <p className="mt-2 text-[0.95rem] leading-relaxed text-white/80">{sec.items[0]}</p>;
  if (sec.kind === 'steps')
    return (
      <ol className="mt-3 grid gap-2.5 text-[0.95rem] leading-relaxed text-white/85">
        {sec.items.map((t, n) => (
          <li key={n} className="flex gap-3">
            <span className="num mt-0.5 grid h-6 w-6 flex-none place-items-center rounded-full bg-accent/15 text-xs text-accent">{n + 1}</span>
            {t}
          </li>
        ))}
      </ol>
    );
  if (sec.kind === 'people')
    return (
      <ul className="mt-3 grid gap-2.5 text-[0.95rem] leading-relaxed">
        {sec.items.map((r) => (
          <li key={r.name} className="flex gap-3">
            {dot}
            <span>
              <span className="text-white">{r.name}</span>
              <span className="text-white/80">: {r.text}</span>
            </span>
          </li>
        ))}
      </ul>
    );
  if (sec.kind === 'parts')
    return (
      <div className="mt-3 grid gap-3">
        {sec.items.map((a) => (
          <div key={a.name} className="rounded-lg border border-line px-4 py-3">
            <p className="text-white">{a.name}</p>
            <p className="mt-0.5 text-[0.95rem] leading-relaxed text-white/80">{a.text}</p>
            {a.bullets.length > 0 && (
              <ul className="mt-2 grid gap-1.5 text-[0.9rem] leading-relaxed text-white/80">
                {a.bullets.map((b) => (
                  <li key={b} className="flex gap-2.5">
                    <span className="mt-[0.55rem] h-1 w-1 flex-none rounded-full bg-white/50" aria-hidden="true" />
                    {b}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    );
  return (
    <ul className="mt-2.5 grid gap-2 text-[0.95rem] leading-relaxed text-white/85">
      {sec.items.map((t) => (
        <li key={t} className="flex gap-3">
          {dot}
          {t}
        </li>
      ))}
    </ul>
  );
}
