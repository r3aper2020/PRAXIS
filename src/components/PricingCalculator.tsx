import { useMemo, useState } from 'react';
import { trackOnce } from '../lib/analytics';

type CalcPlan = { id: string; name: string; base: number; hours: number; rate: number; custom?: boolean };

const fmt = (n: number) => '$' + n.toLocaleString('en-US');

export default function PricingCalculator({ plans }: { plans: CalcPlan[] }) {
  const [hours, setHours] = useState(25);

  const rows = useMemo(() => {
    return plans.map((p) => {
      const extraHours = Math.max(0, hours - p.hours);
      const extraCost = extraHours * p.rate;
      const total = p.base + extraCost;
      return { ...p, extraHours, extraCost, total, over: extraHours > 0 };
    });
  }, [plans, hours]);

  // The lowest estimate only. Which plan is right also depends on things a
  // number of hours cannot capture, so the UI never calls it the best fit.
  const lowest = Math.min(...rows.map((r) => r.total));
  const cheapest = rows.find((r) => r.total === lowest)!;

  return (
    <div className="card p-6 lg:p-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex-1">
          <label htmlFor="hours" className="text-sm font-medium text-white">
            Expected service hours a month
          </label>
          <div className="mt-3 flex items-center gap-4">
            <input
              id="hours"
              type="range"
              min={5}
              max={160}
              step={5}
              value={hours}
              onChange={(e) => {
                setHours(Number(e.target.value));
                trackOnce('Calculator Used');
              }}
              className="w-full accent-[#3b7bff]"
              aria-valuetext={`${hours} hours`}
            />
            <output htmlFor="hours" className="num w-20 text-right text-2xl text-white">
              {hours}h
            </output>
          </div>
          <div className="num mt-1 flex justify-between text-[0.7rem] text-muted-2">
            <span>5h</span>
            <span>160h</span>
          </div>
        </div>
        <div className="rounded-lg border border-accent/40 bg-accent-soft px-4 py-3 md:max-w-xs" aria-live="polite">
          <p className="label">Lowest estimated cost at {hours} hours</p>
          <p className="mt-1 font-display text-xl text-white">{cheapest.name}</p>
          <p className="num text-sm text-muted">
            {fmt(cheapest.total)} a month{cheapest.custom ? ' (indicative)' : ''}
          </p>
        </div>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {rows.map((r) => {
          const best = r.total === lowest;
          return (
            <div
              key={r.id}
              className={`relative rounded-xl border p-5 ${best ? 'border-accent/70 bg-accent-soft/60' : 'border-line bg-white/[0.02]'}`}
            >
              {best && (
                <span className="absolute -top-2.5 left-4 rounded-full bg-accent-strong px-2.5 py-0.5 font-mono text-[0.6rem] font-medium uppercase tracking-[0.14em] text-white">
                  Lowest estimated cost
                </span>
              )}
              <p className="font-display text-lg text-white">{r.name}</p>
              <p className="num mt-3 text-3xl text-white">{fmt(r.total)}</p>
              <p className="text-xs text-muted">a month{r.custom ? ', indicative' : ''}</p>
              <dl className="mt-4 grid gap-1.5 border-t border-line pt-4 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Base ({r.hours}h included)</dt>
                  <dd className="num text-white">{fmt(r.base)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Additional hours</dt>
                  <dd className="num text-white">
                    {r.extraHours > 0 ? `${r.extraHours}h × $${r.rate} = ${fmt(r.extraCost)}` : '—'}
                  </dd>
                </div>
              </dl>
              {r.over && (
                <p className="mt-3 flex items-start gap-2 text-xs text-amber-300/90">
                  <span aria-hidden="true">▲</span>
                  <span>
                    {hours}h exceeds the {r.hours}h included. Additional hours need your approval first.
                  </span>
                </p>
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-6 max-w-3xl text-sm text-muted">
        The lowest estimated cost is not always the right plan. The best partnership also depends on the scope of your ideas, how quickly work
        needs to be scheduled, how many teams are involved, how much strategic involvement you want, and the capacity you expect to need over time.{' '}
        <a href="/contact?interest=partner" className="link">
          We can help you choose
        </a>
        .
      </p>
      <p className="mt-3 text-xs text-muted-2">
        Estimates assume additional hours are approved in advance. Embedded Innovation starts from $10,000 a month and is finalized in a custom agreement.
      </p>
    </div>
  );
}
