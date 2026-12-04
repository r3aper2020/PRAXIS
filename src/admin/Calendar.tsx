import { useMemo, useState } from 'react';
import { addDays, dayKey, dayLabel, isClosed, startOfDay, timeLabel, type Inquiry } from './shared';

type Kind = 'inquiry' | 'call' | 'cancelled' | 'followup';
interface Event {
  id: string;
  kind: Kind;
  at: Date;
  title: string;
  detail: string;
}

const KIND: Record<Kind, { label: string; dot: string; chip: string }> = {
  inquiry: { label: 'Reached out', dot: 'bg-sky-400', chip: 'bg-sky-400/15 text-sky-100' },
  call: { label: 'Discovery call', dot: 'bg-violet-400', chip: 'bg-violet-400/20 text-violet-100' },
  cancelled: { label: 'Canceled call', dot: 'bg-white/30', chip: 'bg-white/[0.06] text-muted-2 line-through' },
  followup: { label: 'Follow-up', dot: 'bg-amber-400', chip: 'bg-amber-400/15 text-amber-100' },
};
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const monthTitle = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });

function eventsOf(items: Inquiry[]): Event[] {
  const out: Event[] = [];
  for (const i of items) {
    const who = i.company ? `${i.name} (${i.company})` : i.name;
    if (i.createdAt) out.push({ id: i.id, kind: 'inquiry', at: i.createdAt.toDate(), title: i.name, detail: `${i.intent === 'call' ? 'Call request' : 'Idea'} from ${who}` });
    if (i.booking?.startTime) {
      const cancelled = i.booking.status === 'cancelled';
      out.push({ id: i.id, kind: cancelled ? 'cancelled' : 'call', at: i.booking.startTime.toDate(), title: i.name, detail: `${cancelled ? 'Canceled call' : 'Discovery call'} with ${who}` });
    }
    if (i.followUpAt && !isClosed(i.status)) {
      out.push({ id: i.id, kind: 'followup', at: i.followUpAt.toDate(), title: i.name, detail: `Follow up with ${who}${i.followUpNote ? `: ${i.followUpNote}` : ''}` });
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Month view of when people reached out, discovery calls and follow-ups. Click anything to open it. */
export default function Calendar({ items, onOpen }: { items: Inquiry[] | null; onOpen: (id: string) => void }) {
  const today = startOfDay(new Date());
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [day, setDay] = useState(dayKey(today));
  const [hidden, setHidden] = useState<Set<Kind>>(new Set());

  const events = useMemo(() => eventsOf(items ?? []).filter((e) => !hidden.has(e.kind) && !(e.kind === 'cancelled' && hidden.has('call'))), [items, hidden]);
  const byDay = useMemo(() => {
    const m = new Map<string, Event[]>();
    for (const e of events) {
      const k = dayKey(e.at);
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    return m;
  }, [events]);

  // Six weeks starting on the Sunday on or before the 1st.
  const gridStart = addDays(month, -month.getDay());
  const days = Array.from({ length: 42 }, (_, n) => addDays(gridStart, n));
  const selectedEvents = byDay.get(day) ?? [];
  const upcoming = events.filter((e) => (e.kind === 'call' || e.kind === 'followup') && e.at >= today && e.at < addDays(today, 15));
  const [y, m, d] = day.split('-').map(Number);

  const toggle = (k: Kind) =>
    setHidden((h) => {
      const next = new Set(h);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  if (items === null) return <p className="p-6 text-muted">Loading…</p>;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section aria-label="Month">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl">{monthTitle.format(month)}</h1>
            <div className="ml-auto flex items-center gap-1.5">
              <button type="button" className="btn btn-ghost btn-sm" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
                ←
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setMonth(new Date(today.getFullYear(), today.getMonth(), 1));
                  setDay(dayKey(today));
                }}
              >
                Today
              </button>
              <button type="button" className="btn btn-ghost btn-sm" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
                →
              </button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2" aria-label="Show">
            {(['inquiry', 'call', 'followup'] as Kind[]).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={!hidden.has(k)}
                onClick={() => toggle(k)}
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${hidden.has(k) ? 'bg-white/[0.03] text-muted-2' : 'bg-white/[0.07] text-white/85'}`}
              >
                <span className={`h-2 w-2 rounded-full ${hidden.has(k) ? 'bg-white/20' : KIND[k].dot}`} />
                {k === 'call' ? 'Calls' : k === 'followup' ? 'Follow-ups' : 'Reached out'}
              </button>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-7 overflow-hidden rounded-xl border border-line">
            {WEEKDAYS.map((w) => (
              <div key={w} className="border-b border-line bg-white/[0.02] px-2 py-1.5 text-center text-[0.7rem] uppercase tracking-wider text-muted-2">
                {w}
              </div>
            ))}
            {days.map((date) => {
              const k = dayKey(date);
              const list = byDay.get(k) ?? [];
              const inMonth = date.getMonth() === month.getMonth();
              const isToday = k === dayKey(today);
              const isSel = k === day;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setDay(k)}
                  aria-label={`${dayLabel.format(date)}, ${list.length} item${list.length === 1 ? '' : 's'}`}
                  aria-pressed={isSel}
                  className={`flex min-h-[4.5rem] flex-col gap-1 border-b border-r border-line p-1.5 text-left align-top transition-colors sm:min-h-[6.5rem] ${isSel ? 'bg-accent-soft/40' : 'hover:bg-white/[0.03]'} ${inMonth ? '' : 'opacity-40'}`}
                >
                  <span className={`num grid h-6 w-6 place-items-center rounded-full text-xs ${isToday ? 'bg-accent-strong text-white' : 'text-muted'}`}>{date.getDate()}</span>
                  {/* Phones: dots. Larger screens: up to three labels. */}
                  <span className="flex flex-wrap gap-1 sm:hidden">
                    {list.slice(0, 6).map((e, n) => (
                      <span key={n} className={`h-1.5 w-1.5 rounded-full ${KIND[e.kind].dot}`} />
                    ))}
                  </span>
                  <span className="hidden min-w-0 flex-col gap-0.5 sm:flex">
                    {list.slice(0, 3).map((e, n) => (
                      <span key={n} className={`truncate rounded px-1 py-0.5 text-[0.68rem] leading-tight ${KIND[e.kind].chip}`}>
                        {e.kind === 'call' || e.kind === 'cancelled' ? `${timeLabel.format(e.at)} ` : ''}
                        {e.title}
                      </span>
                    ))}
                    {list.length > 3 && <span className="px-1 text-[0.68rem] text-muted-2">+{list.length - 3} more</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <aside className="space-y-6">
          <section aria-label="Selected day">
            <h2 className="label-muted">{dayLabel.format(new Date(y, m - 1, d))}</h2>
            <ul className="mt-2 grid gap-2">
              {selectedEvents.length === 0 && <li className="text-sm text-muted-2">Nothing on this day.</li>}
              {selectedEvents.map((e, n) => (
                <EventRow key={n} event={e} onOpen={onOpen} />
              ))}
            </ul>
          </section>
          <section aria-label="Coming up">
            <h2 className="label-muted">Next two weeks</h2>
            <ul className="mt-2 grid gap-2">
              {upcoming.length === 0 && <li className="text-sm text-muted-2">No calls or follow-ups scheduled.</li>}
              {upcoming.map((e, n) => (
                <EventRow key={n} event={e} onOpen={onOpen} withDate />
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

function EventRow({ event: e, onOpen, withDate }: { event: Event; onOpen: (id: string) => void; withDate?: boolean }) {
  return (
    <li>
      <button type="button" onClick={() => onOpen(e.id)} className="flex w-full items-start gap-2.5 rounded-lg border border-line p-2.5 text-left hover:border-line-strong hover:bg-white/[0.03]">
        <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${KIND[e.kind].dot}`} />
        <span className="min-w-0">
          <span className="block text-sm text-white/90">{e.detail}</span>
          <span className="block text-xs text-muted-2">
            {KIND[e.kind].label}
            {withDate ? ` · ${dayLabel.format(e.at)}` : ''}
            {e.kind !== 'followup' ? ` · ${timeLabel.format(e.at)}` : ''}
          </span>
        </span>
      </button>
    </li>
  );
}
