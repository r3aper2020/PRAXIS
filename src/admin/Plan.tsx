import { useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { firebase } from '../lib/firebase';
import Build from './Build';
import type { EmailPreset } from './parts';
import { dayLabel, errorMessage, fmt, planToText, READINESS_LABEL, type Inquiry, type PlanFit } from './shared';

/**
 * The Plan tab: the statement of work Claude drafts from discovery
 * (functions/src/plan.ts). The engineer reviews it, revises it with Claude,
 * copies it, or sends it to the client through the email panel, where the
 * text can still be edited. Team notes never leave this page.
 */

const FIT: Record<PlanFit, { label: string; tone: string }> = {
  fits: { label: 'Fits one sprint', tone: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-100' },
  tight: { label: 'Tight for one sprint', tone: 'border-amber-400/40 bg-amber-400/10 text-amber-100' },
  'too-big': { label: 'Too big for one sprint', tone: 'border-red-400/40 bg-red-400/10 text-red-100' },
};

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
        "Here's the statement of work for your prototype, based on your idea and your answers. Please read it through. If it matches what you have in mind, reply to confirm you're happy to go ahead, and that's your sign-off. If anything should change, just tell me.",
        '',
        planToText(p),
        '',
        "Once you've signed off, we'll confirm the details and get started. A prototype is typically ready within 3 to 5 business days and includes one round of changes, a demo walkthrough and 30 days of hosting at a shareable link.",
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
        <p className="text-xs font-medium uppercase tracking-wider text-emerald-300/90">Statement of work</p>
        <h2 id="plan-h" className="mt-2 text-xl text-white">{p.title}</h2>
        {p.summary && <p className="mt-2 text-[0.95rem] leading-relaxed text-white/85">{p.summary}</p>}
        {p.fit && (
          <div className={`mt-4 rounded-lg border px-3.5 py-2.5 ${FIT[p.fit.status].tone}`}>
            <p className="text-sm font-medium">{FIT[p.fit.status].label}</p>
            {p.fit.note && <p className="mt-0.5 text-sm opacity-85">{p.fit.note}</p>}
          </div>
        )}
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

      <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
        <Block title="What it will help decide">{p.decision && <p>{p.decision}</p>}</Block>
        <Block title="Who it's for">
          {p.audience && <p>{p.audience}</p>}
          {!!p.users?.length && (
            <ul className="mt-2 grid gap-1.5">
              {p.users.map((u) => (
                <li key={u.role}>
                  <span className="text-white">{u.role}</span>
                  <span className="text-white/70">: {u.focus}</span>
                </li>
              ))}
            </ul>
          )}
        </Block>
        <Block title="How it works" wide>
          {!!p.workflow?.length && (
            <ol className="grid gap-1.5">
              {p.workflow.map((step, n) => (
                <li key={n} className="flex gap-3">
                  <span className="num mt-px grid h-5 w-5 flex-none place-items-center rounded-full bg-white/[0.07] text-[0.65rem] text-white/70">{n + 1}</span>
                  {step}
                </li>
              ))}
            </ol>
          )}
        </Block>
        <Block title="Screens" wide>
          {!!p.screens?.length && (
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {p.screens.map((s) => (
                <li key={s.name} className="rounded-lg border border-line px-3 py-2">
                  <span className="block text-white">{s.name}</span>
                  <span className="block text-white/70">{s.purpose}</span>
                </li>
              ))}
            </ul>
          )}
        </Block>
        <List title="Included" items={p.included} dot="bg-emerald-300" />
        <List title="Simulated" items={p.simulated} dot="bg-sky-300" />
        <List title="Not included" items={p.notIncluded} dot="bg-white/40" />
        <List title="Assumptions" items={p.assumptions} dot="bg-sky-300" />
        <List title="How we'll know it worked" items={p.success} dot="bg-emerald-300" />
        <List title="Questions still open" items={p.openQuestions} dot="bg-amber-300" titleTone="text-amber-200/90" />
      </div>

      {!!p.teamNotes?.length && (
        <section className="rounded-xl border border-dashed border-line p-4" aria-labelledby="team-h">
          <h3 id="team-h" className="text-xs font-medium uppercase tracking-wider text-muted-2">For the team · not sent</h3>
          <ul className="mt-2 grid gap-1.5 text-sm text-white/75">
            {p.teamNotes.map((t) => (
              <li key={t} className="flex gap-2.5">
                <span className="mt-[0.45rem] h-1.5 w-1.5 flex-none rounded-full bg-white/30" aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Block({ title, wide = false, children }: { title: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <section className={wide ? 'md:col-span-2' : ''}>
      <h3 className="text-xs font-medium uppercase tracking-wider text-muted-2">{title}</h3>
      <div className="mt-2 text-sm leading-relaxed text-white/85">{children}</div>
    </section>
  );
}

function List({ title, items, dot, titleTone = 'text-muted-2' }: { title: string; items?: string[]; dot: string; titleTone?: string }) {
  if (!items?.length) return null;
  return (
    <section>
      <h3 className={`text-xs font-medium uppercase tracking-wider ${titleTone}`}>{title}</h3>
      <ul className="mt-2 grid gap-1.5 text-sm leading-snug text-white/85">
        {items.map((t) => (
          <li key={t} className="flex gap-2.5">
            <span className={`mt-[0.4rem] h-1.5 w-1.5 flex-none rounded-full ${dot}`} aria-hidden="true" />
            {t}
          </li>
        ))}
      </ul>
    </section>
  );
}
