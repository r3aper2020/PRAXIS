import { useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { firebase } from '../lib/firebase';
import { buildHours, buildToMarkdown, errorMessage, fmt, type Inquiry } from './shared';

/**
 * The build plan (inside the Plan tab): the engineering brief Claude writes
 * once the client signs off the statement of work (functions/src/build.ts).
 * Internal only.
 * Copy or download it as Markdown for an engineer or a coding agent.
 */
export default function Build({ inquiry: i }: { inquiry: Inquiry }) {
  const b = i.build;
  const first = i.name.split(/\s+/)[0];
  const [busy, setBusy] = useState(false);
  const [revising, setRevising] = useState(false);
  const [guidance, setGuidance] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const drafting = busy || b?.status === 'drafting';
  const approved = !!i.plan?.approvedAt;

  const draft = async (withGuidance = '') => {
    setBusy(true);
    setProblem(null);
    try {
      await httpsCallable(firebase().functions, 'draftBuild', { timeout: 540_000 })({ inquiryId: i.id, guidance: withGuidance });
      setRevising(false);
      setGuidance('');
    } catch (e) {
      setProblem(errorMessage(e, 'The build plan failed. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const markdown = () => (b ? buildToMarkdown(b, i) : '');
  const fileName = `${(i.plan?.title ?? i.company ?? i.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'prototype'}-build.md`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdown());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setProblem('Could not copy. Your browser blocked the clipboard. Use Download instead.');
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([markdown()], { type: 'text/markdown' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /* ---------------------------------------------- Nothing yet, drafting, failed */

  if (!b || drafting || b.status === 'failed' || !b.overview) {
    return (
      <div className="rounded-xl border border-line p-6 text-center">
        {drafting ? (
          <>
            <p className="text-white/90">Claude is writing the build plan…</p>
            <p className="mt-1 text-sm text-muted">This takes a minute or two. You can leave this page.</p>
          </>
        ) : b?.status === 'failed' ? (
          <>
            <p className="text-white/90">The build plan didn't work this time.</p>
            <p className="mt-1 text-sm text-muted">{b.error ?? 'Unknown error.'}</p>
            <button type="button" className="btn btn-primary btn-sm mt-4" onClick={() => draft()}>
              Try again
            </button>
          </>
        ) : (
          <>
            <p className="text-white/90">No build plan yet</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              {approved
                ? 'The statement of work is approved. Claude turns it into the build plan.'
                : `Claude writes it once ${first} approves the statement of work (mark it approved there). You can also write it now.`}
            </p>
            <button type="button" className={`btn btn-sm mt-4 ${approved ? 'btn-primary' : 'btn-ghost'}`} onClick={() => draft()}>
              Write the build plan
            </button>
          </>
        )}
        {problem && <p className="mt-3 text-sm text-red-300" role="alert">{problem}</p>}
      </div>
    );
  }

  /* ---------------------------------------------- Ready */

  const stale = !!(i.plan?.generatedAt && b.basedOn && i.plan.generatedAt.toMillis() > b.basedOn.toMillis());
  // Traceability: every scope item should be delivered by at least one screen.
  const covered = new Set((b.screens ?? []).flatMap((s) => s.covers ?? []));
  const uncovered = covered.size
    ? (i.plan?.scope ?? []).flatMap((a) => a.items).filter((it): it is { id: string; text: string } => typeof it !== 'string' && !covered.has(it.id))
    : [];
  const hours = buildHours(b);

  return (
    <div className="grid gap-6">
      <section className="rounded-xl border border-line bg-white/[0.02] p-5" aria-labelledby="build-h">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <p id="build-h" className="text-xs font-medium uppercase tracking-wider text-emerald-300/90">Build plan · internal</p>
          <span className={`num rounded-full px-2.5 py-0.5 text-xs ${hours > 5.5 ? 'bg-amber-400/15 text-amber-200' : 'bg-white/[0.07] text-white/80'}`}>
            About {hours} hours
          </span>
        </div>
        {b.overview && <p className="mt-3 text-[0.95rem] leading-relaxed text-white/90">{b.overview}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-primary btn-sm" onClick={copy}>
            {copied ? 'Copied' : 'Copy as Markdown'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={download}>
            Download .md
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRevising((r) => !r)} aria-expanded={revising}>
            Revise with Claude
          </button>
        </div>
        <p className="mt-3 text-xs text-muted-2">
          Written by Claude{b.generatedAt ? ` · ${fmt(b.generatedAt)}` : ''}
          {approved ? '' : ` · The statement of work isn't approved yet`}. Paste it into a coding agent such as Claude Code, or hand it to an engineer.
        </p>
        {stale && (
          <p className="mt-3 rounded-lg bg-amber-400/[0.08] px-3 py-2 text-sm text-amber-100/90">The statement of work has changed since this was written. Revise to bring it up to date.</p>
        )}
        {uncovered.length > 0 && (
          <p className="mt-3 rounded-lg bg-amber-400/[0.08] px-3 py-2 text-sm text-amber-100/90">
            Not covered by any screen: {uncovered.map((it) => `${it.id} (${it.text})`).join('; ')}. Revise the build plan so it delivers everything approved.
          </p>
        )}
        {revising && (
          <div className="mt-4 rounded-lg border border-line p-3">
            <label htmlFor="build-guidance" className="text-sm text-muted">What should change? Leave it empty to rewrite from the current statement of work.</label>
            <textarea
              id="build-guidance"
              className="input mt-1 min-h-[5rem]"
              rows={3}
              maxLength={3000}
              autoFocus
              placeholder="e.g. Use React with Vite and Tailwind, keep all data in localStorage."
              value={guidance}
              onChange={(e) => setGuidance(e.target.value)}
            />
            <div className="mt-2 flex gap-2">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => draft(guidance)}>
                Revise the build plan
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRevising(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
        {problem && <p className="mt-3 text-sm text-red-300" role="alert">{problem}</p>}
      </section>

      <Part title="Approach">{b.approach && <p>{b.approach}</p>}</Part>

      <Part title={`Build order · about ${hours} hours`}>
        <ol className="grid gap-2">
          {(b.buildOrder ?? []).map((s, n) => (
            <li key={n} className="flex gap-3">
              <span className="num mt-px grid h-5 w-5 flex-none place-items-center rounded-full bg-white/[0.07] text-[0.65rem] text-white/70">{n + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="text-white">{s.step}</span>
                <span className="num ml-2 text-xs text-muted-2">{s.hours}h</span>
                <span className="block text-white/70">{s.details}</span>
              </span>
            </li>
          ))}
        </ol>
      </Part>

      <Part title="Screens">
        <div className="grid gap-3">
          {(b.screens ?? []).map((s) => (
            <div key={s.name} className="rounded-lg border border-line p-3.5">
              <p className="text-white">
                {s.name}
                {!!s.covers?.length && <span className="num ml-2 text-xs text-muted-2">Delivers {s.covers.join(', ')}</span>}
              </p>
              <Dots items={s.build} dot="bg-white/40" />
              {!!s.acceptance.length && (
                <>
                  <p className="mt-2.5 text-xs font-medium uppercase tracking-wider text-muted-2">Done when</p>
                  <Checks items={s.acceptance} />
                </>
              )}
            </div>
          ))}
        </div>
      </Part>

      <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
        <Part title="Data model">
          <ul className="grid gap-2">
            {(b.dataModel ?? []).map((e) => (
              <li key={e.entity}>
                <span className="text-white">{e.entity}</span>
                <span className="block text-white/70">{e.fields.join(', ')}</span>
                {e.notes && <span className="block text-xs text-muted-2">{e.notes}</span>}
              </li>
            ))}
          </ul>
        </Part>
        <Part title="Seed data">
          <Dots items={b.seedData} dot="bg-sky-300" />
        </Part>
        <Part title="Simulate">
          <Dots items={b.simulate} dot="bg-sky-300" />
        </Part>
        <Part title="Do not build">
          <Dots items={b.doNotBuild} dot="bg-white/40" />
        </Part>
      </div>

      <Part title="Demo script">
        <ol className="grid gap-1.5">
          {(b.demoScript ?? []).map((s, n) => (
            <li key={n} className="flex gap-3">
              <span className="num mt-px grid h-5 w-5 flex-none place-items-center rounded-full bg-white/[0.07] text-[0.65rem] text-white/70">{n + 1}</span>
              {s}
            </li>
          ))}
        </ol>
      </Part>

      <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
        <Part title="Acceptance checklist">
          <Checks items={b.acceptance} />
        </Part>
        {!!b.risks?.length && (
          <Part title="Risks and decisions to confirm" tone="text-amber-200/90">
            <Dots items={b.risks} dot="bg-amber-300" />
          </Part>
        )}
      </div>
    </div>
  );
}

function Part({ title, tone = 'text-muted-2', children }: { title: string; tone?: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className={`text-xs font-medium uppercase tracking-wider ${tone}`}>{title}</h3>
      <div className="mt-2 text-sm leading-relaxed text-white/85">{children}</div>
    </section>
  );
}

function Dots({ items, dot }: { items?: string[]; dot: string }) {
  if (!items?.length) return null;
  return (
    <ul className="mt-1.5 grid gap-1.5">
      {items.map((t) => (
        <li key={t} className="flex gap-2.5">
          <span className={`mt-[0.45rem] h-1.5 w-1.5 flex-none rounded-full ${dot}`} aria-hidden="true" />
          {t}
        </li>
      ))}
    </ul>
  );
}

function Checks({ items }: { items?: string[] }) {
  if (!items?.length) return null;
  return (
    <ul className="mt-1.5 grid gap-1.5">
      {items.map((t) => (
        <li key={t} className="flex gap-2.5">
          <span className="mt-[0.2rem] h-3.5 w-3.5 flex-none rounded border border-white/30" aria-hidden="true" />
          {t}
        </li>
      ))}
    </ul>
  );
}
