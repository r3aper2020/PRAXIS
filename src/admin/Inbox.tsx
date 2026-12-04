import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import Detail from './Detail';
import { OPEN, ago, dayLabel, fmt, followUpState, isDue, statusOf, type AdminProfile, type Inquiry, type StatusId } from './shared';

export const FILTERS: { id: string; label: string; test: (i: Inquiry) => boolean }[] = [
  { id: 'open', label: 'Open', test: (i) => OPEN.includes(i.status) },
  { id: 'due', label: 'Follow-ups due', test: isDue },
  { id: 'new', label: 'New', test: (i) => i.status === 'new' },
  { id: 'call-booked', label: 'Call booked', test: (i) => i.status === 'call-booked' },
  { id: 'won', label: 'Won', test: (i) => i.status === 'won' },
  { id: 'lost', label: 'Lost', test: (i) => i.status === 'lost' },
  { id: 'archived', label: 'Archived', test: (i) => i.status === ('archived' as StatusId) },
  { id: 'all', label: 'All', test: () => true },
];

export function Pill({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className={`inline-flex flex-none items-center rounded-full px-2 py-0.5 text-[0.7rem] font-medium ${className}`}>{children}</span>;
}

/** The follow-up chip used in the list, the board and the calendar. */
export function FollowUpChip({ inquiry }: { inquiry: Inquiry }) {
  const state = followUpState(inquiry);
  if (!state || !inquiry.followUpAt) return null;
  const tone = state === 'overdue' ? 'bg-red-400/15 text-red-200' : state === 'today' ? 'bg-amber-400/15 text-amber-200' : 'bg-white/[0.06] text-muted';
  const when = state === 'today' ? 'today' : dayLabel.format(inquiry.followUpAt.toDate());
  return <Pill className={tone}>{state === 'overdue' ? `Overdue ${when}` : `Follow up ${when}`}</Pill>;
}

export default function Inbox({
  items,
  loadError,
  selected,
  setSelected,
  filter,
  setFilter,
  user,
  profile,
  onProfile,
  projectNames,
}: {
  items: Inquiry[] | null;
  loadError: boolean;
  selected: string | null;
  setSelected: (id: string | null) => void;
  filter: string;
  setFilter: (f: string) => void;
  user: User;
  profile: AdminProfile;
  onProfile: (p: Partial<AdminProfile>) => void;
  projectNames: Record<string, string>;
}) {
  const [search, setSearch] = useState('');
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, (items ?? []).filter(f.test).length])), [items]);
  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter) ?? FILTERS[0];
    const term = search.trim().toLowerCase();
    const list = (items ?? []).filter((i) => f.test(i) && (!term || [i.name, i.email, i.company, i.message].some((v) => (v ?? '').toLowerCase().includes(term))));
    // Follow-ups due: oldest due first.
    return f.id === 'due' ? [...list].sort((a, b) => (a.followUpAt?.toMillis() ?? 0) - (b.followUpAt?.toMillis() ?? 0)) : list;
  }, [items, filter, search]);
  const current = items?.find((i) => i.id === selected) ?? null;
  const due = counts.due ?? 0;

  if (loadError) return <p className="p-6 text-red-300" role="alert">Could not load inquiries. Check that this account is an admin, then reload.</p>;

  return (
    <div className="flex min-h-0 flex-1">
      <section className={`flex min-h-0 w-full flex-col border-r border-line md:w-[24rem] md:flex-none ${current ? 'hidden md:flex' : 'flex'}`} aria-label="Inquiries">
        <div className="border-b border-line p-3">
          {due > 0 && filter !== 'due' && (
            <button
              type="button"
              onClick={() => setFilter('due')}
              className="mb-3 flex w-full items-center justify-between rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-left text-sm text-amber-100"
            >
              <span>
                {due} follow-up{due === 1 ? '' : 's'} due
              </span>
              <span className="text-xs text-amber-200/80">Show →</span>
            </button>
          )}
          <input className="input" type="search" placeholder="Search name, email, company or message" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search inquiries" />
          <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`rounded-full px-2.5 py-1 text-xs transition-colors ${filter === f.id ? 'bg-white text-ink' : 'bg-white/[0.05] text-muted hover:text-white'}`}
              >
                {f.label} <span className="num opacity-70">{counts[f.id] ?? 0}</span>
              </button>
            ))}
          </div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {items === null && <li className="p-4 text-sm text-muted">Loading…</li>}
          {items !== null && shown.length === 0 && <li className="p-4 text-sm text-muted">{filter === 'due' ? 'No follow-ups due. Nice.' : 'Nothing here.'}</li>}
          {shown.map((i) => (
            <li key={i.id}>
              <button
                type="button"
                onClick={() => setSelected(i.id)}
                className={`block w-full border-b border-line px-4 py-3 text-left transition-colors hover:bg-white/[0.03] ${i.id === selected ? 'bg-white/[0.05]' : ''}`}
              >
                <span className="flex items-baseline gap-2">
                  {i.status === 'new' && <span className="h-2 w-2 flex-none rounded-full bg-accent" aria-label="New" />}
                  <span className={`truncate ${i.status === 'new' ? 'font-medium text-white' : 'text-white/85'}`}>{i.name}</span>
                  <span className="ml-auto flex-none text-xs text-muted-2">{ago(i.createdAt)}</span>
                </span>
                <span className="mt-0.5 block truncate text-xs text-muted">{i.company || i.email}</span>
                <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <Pill className="bg-white/[0.06] text-muted">{i.intent === 'call' ? 'Call' : 'Idea'}</Pill>
                  <Pill className={statusOf(i.status).tone}>{statusOf(i.status).label}</Pill>
                  <FollowUpChip inquiry={i} />
                  {i.booking?.status === 'booked' && i.booking.startTime && <span className="truncate text-xs text-violet-200/80">{fmt(i.booking.startTime)}</span>}
                </span>
                {filter === 'due' && i.followUpNote ? (
                  <span className="mt-1.5 line-clamp-2 block text-xs text-amber-100/80">{i.followUpNote}</span>
                ) : (
                  i.message && <span className="mt-1.5 line-clamp-2 block text-xs text-muted-2">{i.message}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className={`min-h-0 flex-1 overflow-y-auto ${current ? 'block' : 'hidden md:block'}`} aria-label="Inquiry details">
        {current ? (
          <Detail
            key={current.id}
            inquiry={current}
            user={user}
            profile={profile}
            onProfile={onProfile}
            projectNames={projectNames}
            onBack={() => setSelected(null)}
            onDeleted={() => setSelected(null)}
          />
        ) : (
          <p className="p-8 text-muted">{items?.length ? 'Select an inquiry.' : items ? 'No inquiries yet. New ones appear here as soon as they are sent.' : ''}</p>
        )}
      </section>
    </div>
  );
}
