import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import { firebase } from '../lib/firebase';
import { Composer, TimelineEntry } from './Detail';
import { FollowUpChip, Pill } from './Inbox';
import { agoDate, dateTime, dayLabel, fmt, groupPeople, isClosed, statusOf, type Activity, type AdminProfile, type Inquiry, type Person } from './shared';

const FILTERS: { id: string; label: string; test: (p: Person) => boolean }[] = [
  { id: 'all', label: 'Everyone', test: () => true },
  { id: 'clients', label: 'Clients', test: (p) => p.isClient },
  { id: 'leads', label: 'Leads', test: (p) => !p.isClient },
];

/**
 * Everyone who has reached out, one row per person (grouped by email). A
 * person is a Client once any of their inquiries is Won, otherwise a Lead.
 * Their page brings all their inquiries, calls, emails and notes together.
 */
export default function Clients({
  items,
  selected,
  setSelected,
  profile,
  onProfile,
  onOpen,
}: {
  items: Inquiry[] | null;
  selected: string | null;
  setSelected: (key: string | null) => void;
  profile: AdminProfile;
  onProfile: (p: Partial<AdminProfile>) => void;
  onOpen: (inquiryId: string) => void;
}) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const people = useMemo(() => groupPeople(items ?? []), [items]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, people.filter(f.test).length])), [people]);
  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter) ?? FILTERS[0];
    const term = search.trim().toLowerCase();
    return people.filter((p) => f.test(p) && (!term || [p.name, p.email, p.company].some((v) => v.toLowerCase().includes(term))));
  }, [people, filter, search]);
  const current = people.find((p) => p.key === selected) ?? null;

  return (
    <div className="flex min-h-0 flex-1">
      <section className={`flex min-h-0 w-full flex-col border-r border-line md:w-[22rem] md:flex-none ${current ? 'hidden md:flex' : 'flex'}`} aria-label="People">
        <div className="border-b border-line p-3">
          <input className="input" type="search" placeholder="Search name, email or company" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search people" />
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
          {items !== null && shown.length === 0 && <li className="p-4 text-sm text-muted">Nobody here yet.</li>}
          {shown.map((p) => (
            <li key={p.key}>
              <button
                type="button"
                onClick={() => setSelected(p.key)}
                className={`block w-full border-b border-line px-4 py-3 text-left transition-colors hover:bg-white/[0.03] ${p.key === selected ? 'bg-white/[0.05]' : ''}`}
              >
                <span className="flex items-baseline gap-2">
                  <span className="truncate text-white/90">{p.name}</span>
                  <span className="ml-auto flex-none text-xs text-muted-2">{agoDate(p.lastContact)}</span>
                </span>
                <span className="mt-0.5 block truncate text-xs text-muted">{p.company || p.email}</span>
                <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <PersonBadge person={p} />
                  <span className="text-xs text-muted-2">
                    {p.inquiries.length} inquir{p.inquiries.length === 1 ? 'y' : 'ies'}
                  </span>
                  {p.dueFollowUps > 0 && <Pill className="bg-amber-400/15 text-amber-200">Follow-up due</Pill>}
                  {p.nextCall && <span className="text-xs text-violet-200/80">Call {dayLabel.format(p.nextCall.at)}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className={`min-h-0 flex-1 overflow-y-auto ${current ? 'block' : 'hidden md:block'}`} aria-label="Person">
        {current ? (
          <PersonPage key={current.key} person={current} profile={profile} onProfile={onProfile} onOpen={onOpen} onBack={() => setSelected(null)} />
        ) : (
          <p className="p-8 text-muted">{people.length ? 'Select a person to see everything about them in one place.' : items ? 'Nobody has reached out yet.' : ''}</p>
        )}
      </section>
    </div>
  );
}

function PersonBadge({ person }: { person: Person }) {
  return person.isClient ? <Pill className="bg-emerald-400/15 text-emerald-200">Client</Pill> : <Pill className="bg-white/[0.06] text-muted">Lead</Pill>;
}

type Entry = Activity & { inquiryId: string };

function PersonPage({
  person: p,
  profile,
  onProfile,
  onOpen,
  onBack,
}: {
  person: Person;
  profile: AdminProfile;
  onProfile: (p: Partial<AdminProfile>) => void;
  onOpen: (inquiryId: string) => void;
  onBack: () => void;
}) {
  const [timeline, setTimeline] = useState<Record<string, Entry[]>>({});
  const [composing, setComposing] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const ids = p.inquiries.map((i) => i.id).join(',');

  // One live listener per inquiry; merged into a single timeline below.
  useEffect(() => {
    const { db } = firebase();
    const stops = p.inquiries.map((i) =>
      onSnapshot(query(collection(doc(db, 'inquiries', i.id), 'activity'), orderBy('at', 'desc')), (snap) =>
        setTimeline((t) => ({ ...t, [i.id]: snap.docs.map((d) => ({ id: d.id, inquiryId: i.id, ...(d.data() as Omit<Activity, 'id'>) })) })),
      ),
    );
    return () => stops.forEach((s) => s());
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 4000);
    return () => clearTimeout(t);
  }, [flash]);

  const entries = Object.values(timeline)
    .flat()
    .sort((a, b) => (b.at?.toMillis() ?? Date.now()) - (a.at?.toMillis() ?? Date.now()));
  const labelOf = (id: string) => {
    const i = p.inquiries.find((x) => x.id === id);
    return i ? `${i.intent === 'call' ? 'Call request' : 'Idea'}, ${i.createdAt ? dayLabel.format(i.createdAt.toDate()) : 'today'}` : '';
  };
  // Emails are logged on their most recent open inquiry (or the latest one).
  const emailInquiry = p.inquiries.find((i) => !isClosed(i.status)) ?? p.inquiries[0];
  const first = p.name.split(/\s+/)[0];
  const calls = p.inquiries
    .filter((i) => i.booking?.startTime)
    .map((i) => ({ inquiry: i, at: i.booking!.startTime!.toDate(), status: i.booking!.status }))
    .sort((a, b) => b.at.getTime() - a.at.getTime());
  const now = new Date();

  return (
    <article className="mx-auto max-w-3xl p-5 sm:p-8">
      <button type="button" className="link-quiet mb-4 text-sm md:hidden" onClick={onBack}>
        ← Everyone
      </button>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <PersonBadge person={p} />
          <h1 className="mt-2 text-2xl sm:text-3xl">{p.name}</h1>
          <p className="mt-1 text-muted">
            {p.company && <span className="text-white/85">{p.company} · </span>}
            <a className="link" href={`mailto:${p.email}`}>{p.email}</a>
          </p>
          <p className="mt-1 text-xs text-muted-2">
            First contact {p.firstContact ? dayLabel.format(p.firstContact) : '—'} · last contact {agoDate(p.lastContact)}
          </p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setComposing(true)} disabled={composing}>
          Email {first}
        </button>
      </div>

      {flash && (
        <p className="mt-4 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-200" role="status">
          {flash}
        </p>
      )}
      {composing && emailInquiry && (
        <>
          <Composer
            inquiry={emailInquiry}
            profile={profile}
            onProfile={onProfile}
            onClose={() => setComposing(false)}
            onSent={() => {
              setComposing(false);
              setFlash(`Email sent to ${p.email}.`);
            }}
          />
          {p.inquiries.length > 1 && <p className="mt-2 text-xs text-muted-2">This email is logged on their most recent open inquiry ({labelOf(emailInquiry.id)}).</p>}
        </>
      )}

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Inquiries" value={String(p.inquiries.length)} />
        <Stat label="Open" value={String(p.openInquiries)} />
        <Stat label="Next call" value={p.nextCall ? dayLabel.format(p.nextCall.at) : 'None'} />
        <Stat label="Follow-ups due" value={String(p.dueFollowUps)} tone={p.dueFollowUps ? 'text-amber-200' : undefined} />
      </dl>

      <section className="mt-8">
        <h2 className="label-muted">Inquiries</h2>
        <ul className="mt-3 grid gap-2">
          {p.inquiries.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => onOpen(i.id)} className="card block w-full p-4 text-left transition hover:border-line-strong">
                <span className="flex flex-wrap items-center gap-1.5">
                  <Pill className="bg-white/[0.06] text-muted">{i.intent === 'call' ? 'Call request' : 'Idea'}</Pill>
                  <Pill className={statusOf(i.status).tone}>{statusOf(i.status).label}</Pill>
                  <FollowUpChip inquiry={i} />
                  <span className="ml-auto text-xs text-muted-2">{fmt(i.createdAt) || 'just now'}</span>
                </span>
                <span className="mt-2 line-clamp-2 block text-sm text-white/85">{i.message || 'No message.'}</span>
                <span className="mt-2 block text-xs text-accent">Open this inquiry →</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {calls.length > 0 && (
        <section className="mt-8">
          <h2 className="label-muted">Calls</h2>
          <ul className="mt-3 grid gap-2">
            {calls.map(({ inquiry: i, at, status }) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line p-3 text-sm">
                <span className={status === 'cancelled' ? 'text-muted line-through' : 'text-white/90'}>{dateTime.format(at)}</span>
                <Pill className={status === 'cancelled' ? 'bg-white/[0.06] text-muted-2' : at > now ? 'bg-violet-400/20 text-violet-100' : 'bg-white/[0.06] text-muted'}>
                  {status === 'cancelled' ? 'Canceled' : at > now ? 'Upcoming' : 'Done'}
                </Pill>
                {status === 'booked' && at > now && i.booking?.meetingUrl && (
                  <a className="link ml-auto text-xs" href={i.booking.meetingUrl} target="_blank" rel="noopener">Join link</a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8 border-t border-line pt-6">
        <h2 className="label-muted">Everything so far</h2>
        <p className="mt-1 text-xs text-muted-2">Emails, calls, notes and status changes across all their inquiries. Add notes on an inquiry.</p>
        <div className="mt-4 grid gap-3">
          {entries.map((a) => (
            <div key={`${a.inquiryId}-${a.id}`}>
              {p.inquiries.length > 1 && <p className="mb-1 text-[0.7rem] uppercase tracking-wider text-muted-2">{labelOf(a.inquiryId)}</p>}
              <ul>
                <TimelineEntry entry={a} />
              </ul>
            </div>
          ))}
          {entries.length === 0 && <p className="text-sm text-muted-2">Loading…</p>}
        </div>
      </section>
    </article>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-lg border border-line p-3">
      <dt className="text-xs text-muted-2">{label}</dt>
      <dd className={`mt-1 text-lg ${tone ?? 'text-white'}`}>{value}</dd>
    </div>
  );
}
