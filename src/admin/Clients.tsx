import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import { firebase } from '../lib/firebase';
import { Composer } from './Detail';
import { Pill } from './Inbox';
import {
  agoDate,
  dateTime,
  dayLabel,
  followUpState,
  groupPeople,
  isClosed,
  shortDate,
  startOfDay,
  statusOf,
  timeLabel,
  type Activity,
  type AdminProfile,
  type Inquiry,
  type Person,
} from './shared';

const FILTERS: { id: string; label: string; test: (p: Person) => boolean }[] = [
  { id: 'all', label: 'Everyone', test: () => true },
  { id: 'clients', label: 'Clients', test: (p) => p.isClient },
  { id: 'leads', label: 'Leads', test: (p) => !p.isClient },
];

/**
 * Everyone who has reached out, one row per person (grouped by email). A
 * person is a Client once any of their inquiries is Won, otherwise a Lead.
 * Their page leads with what needs doing, then their inquiries, then a
 * day-by-day history across all of them.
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
      <section className={`flex min-h-0 w-full flex-col border-r border-line md:w-[21rem] md:flex-none ${current ? 'hidden md:flex' : 'flex'}`} aria-label="People">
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
          {shown.map((p) => {
            const line = statusLine(p);
            return (
              <li key={p.key}>
                <button
                  type="button"
                  onClick={() => setSelected(p.key)}
                  className={`flex w-full items-center gap-3 border-b border-line px-4 py-3 text-left transition-colors hover:bg-white/[0.03] ${p.key === selected ? 'bg-white/[0.06]' : ''}`}
                >
                  <Initials name={p.name} client={p.isClient} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate text-[0.95rem] text-white">{p.name}</span>
                      {p.isClient && <span className="flex-none text-[0.7rem] font-medium text-emerald-300">Client</span>}
                    </span>
                    {p.company && <span className="block truncate text-xs text-muted">{p.company}</span>}
                    <span className={`mt-0.5 block truncate text-xs ${line.tone}`}>{line.text}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className={`min-h-0 flex-1 overflow-y-auto ${current ? 'block' : 'hidden md:block'}`} aria-label="Person">
        {current ? (
          <PersonPage key={current.key} person={current} profile={profile} onProfile={onProfile} onOpen={onOpen} onBack={() => setSelected(null)} />
        ) : (
          <div className="grid h-full place-items-center p-8 text-center">
            <p className="max-w-xs text-muted">{people.length ? 'Pick someone on the left to see what needs doing and their full history.' : items ? 'Nobody has reached out yet.' : ''}</p>
          </div>
        )}
      </section>
    </div>
  );
}

/** The single most useful line about a person, for the list. */
function statusLine(p: Person): { text: string; tone: string } {
  if (p.dueFollowUps > 0) return { text: 'Follow-up due', tone: 'text-amber-200' };
  if (p.nextCall) return { text: `Call ${dayLabel.format(p.nextCall.at)}, ${timeLabel.format(p.nextCall.at)}`, tone: 'text-violet-200' };
  return { text: `Last contact ${agoDate(p.lastContact)}`, tone: 'text-muted-2' };
}

function Initials({ name, client, large }: { name: string; client: boolean; large?: boolean }) {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  return (
    <span
      aria-hidden="true"
      className={`grid flex-none place-items-center rounded-full font-medium ${large ? 'h-14 w-14 text-lg' : 'h-9 w-9 text-xs'} ${client ? 'bg-emerald-400/15 text-emerald-200' : 'bg-white/[0.07] text-white/80'}`}
    >
      {letters || '?'}
    </span>
  );
}

/* ------------------------------------------------------------ Icons */

type IconName = 'mail' | 'calendar' | 'note' | 'status' | 'inbox' | 'clock' | 'spark' | 'chevron';
const PATHS: Record<IconName, string> = {
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
  calendar: 'M5 6h14v13H5zM5 10h14M9 4v4M15 4v4',
  note: 'M5 19h4L19 9l-4-4L5 15v4zM13 7l4 4',
  status: 'M5 12h11M12 7l5 5-5 5',
  inbox: 'M4 13l2-7h12l2 7v5H4v-5zM4 13h5l1 2h4l1-2h5',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2',
  spark: 'M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z',
  chevron: 'M9 6l6 6-6 6',
};
function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return (
    <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

const ENTRY_STYLE: Record<Activity['type'], { icon: IconName; tone: string }> = {
  email: { icon: 'mail', tone: 'bg-accent/15 text-accent' },
  booking: { icon: 'calendar', tone: 'bg-violet-400/15 text-violet-200' },
  note: { icon: 'note', tone: 'bg-white/[0.08] text-white/80' },
  status: { icon: 'status', tone: 'bg-white/[0.05] text-muted' },
  created: { icon: 'inbox', tone: 'bg-sky-400/15 text-sky-200' },
  followup: { icon: 'clock', tone: 'bg-amber-400/15 text-amber-200' },
  discovery: { icon: 'spark', tone: 'bg-emerald-400/15 text-emerald-200' },
};

/* ------------------------------------------------------------ Person page */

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
  const [showAll, setShowAll] = useState(false);
  const ids = p.inquiries.map((i) => i.id).join(',');

  // One live listener per inquiry; merged into a single history below.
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

  const first = p.name.split(/\s+/)[0];
  const several = p.inquiries.length > 1;
  const inquiryLabel = (id: string) => {
    const i = p.inquiries.find((x) => x.id === id);
    return i ? `${i.intent === 'call' ? 'Call request' : 'Idea'} of ${i.createdAt ? shortDate.format(i.createdAt.toDate()) : 'today'}` : '';
  };
  // Emails are logged on their most recent open inquiry (or the latest one).
  const emailInquiry = p.inquiries.find((i) => !isClosed(i.status)) ?? p.inquiries[0];

  /* What needs doing, most urgent first. */
  const todo: { key: string; icon: IconName; tone: string; title: string; detail?: string; inquiryId: string; action?: { label: string; href: string } }[] = [];
  for (const i of p.inquiries) {
    const state = followUpState(i);
    if ((state === 'overdue' || state === 'today') && i.followUpAt) {
      todo.push({
        key: `f-${i.id}`,
        icon: 'clock',
        tone: 'bg-amber-400/15 text-amber-200',
        title: state === 'overdue' ? `Follow-up overdue since ${dayLabel.format(i.followUpAt.toDate())}` : 'Follow-up due today',
        detail: i.followUpNote || undefined,
        inquiryId: i.id,
      });
    }
  }
  if (p.nextCall) {
    todo.push({
      key: 'call',
      icon: 'calendar',
      tone: 'bg-violet-400/15 text-violet-200',
      title: `Discovery call ${dateTime.format(p.nextCall.at)}`,
      inquiryId: p.nextCall.inquiryId,
      action: p.nextCall.meetingUrl ? { label: 'Join', href: p.nextCall.meetingUrl } : undefined,
    });
  }
  for (const i of p.inquiries) {
    const qs = i.discovery?.status === 'ready' ? (i.discovery.questions ?? []) : [];
    const open = qs.filter((q) => !q.answered).length;
    if (!isClosed(i.status) && open > 0) {
      todo.push({
        key: `d-${i.id}`,
        icon: 'spark',
        tone: 'bg-emerald-400/15 text-emerald-200',
        title: open === qs.length ? `${open} discovery question${open === 1 ? '' : 's'} to answer` : `${open} of ${qs.length} discovery questions still open`,
        detail: several ? inquiryLabel(i.id) : undefined,
        inquiryId: i.id,
      });
    }
  }
  for (const i of p.inquiries) {
    const state = followUpState(i);
    if (state === 'later' && i.followUpAt) {
      todo.push({ key: `fl-${i.id}`, icon: 'clock', tone: 'bg-white/[0.06] text-muted', title: `Follow up ${dayLabel.format(i.followUpAt.toDate())}`, detail: i.followUpNote || undefined, inquiryId: i.id });
    }
  }

  /* History grouped by day. */
  const entries = Object.values(timeline)
    .flat()
    .sort((a, b) => (b.at?.toMillis() ?? Date.now()) - (a.at?.toMillis() ?? Date.now()));
  const visible = showAll ? entries : entries.slice(0, 12);
  const today = startOfDay(new Date()).getTime();
  const dayName = (d: Date) => {
    const t = startOfDay(d).getTime();
    return t === today ? 'Today' : t === today - 864e5 ? 'Yesterday' : dayLabel.format(d);
  };
  const days: { label: string; items: Entry[] }[] = [];
  for (const e of visible) {
    const label = dayName(e.at?.toDate() ?? new Date());
    const last = days[days.length - 1];
    if (last?.label === label) last.items.push(e);
    else days.push({ label, items: [e] });
  }

  return (
    <article className="mx-auto max-w-3xl p-5 sm:p-8">
      <button type="button" className="link-quiet mb-4 text-sm md:hidden" onClick={onBack}>
        ← Everyone
      </button>

      {/* Who */}
      <header className="flex flex-wrap items-center gap-4">
        <Initials name={p.name} client={p.isClient} large />
        <div className="min-w-0 flex-1">
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl sm:text-3xl">
            {p.name}
            {p.isClient ? <Pill className="bg-emerald-400/15 text-emerald-200">Client</Pill> : <Pill className="bg-white/[0.06] text-muted">Lead</Pill>}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {p.company && <span className="text-white/85">{p.company} · </span>}
            <a className="link" href={`mailto:${p.email}`}>{p.email}</a>
          </p>
          <p className="mt-1 text-xs text-muted-2">
            First contact {p.firstContact ? dayLabel.format(p.firstContact) : 'today'} · last contact {agoDate(p.lastContact)}
          </p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setComposing(true)} disabled={composing}>
          Email {first}
        </button>
      </header>

      {flash && (
        <p className="mt-5 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-200" role="status">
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
          {several && <p className="mt-2 text-xs text-muted-2">Logged on their {inquiryLabel(emailInquiry.id).toLowerCase().replace(/ of /, ' from ')}.</p>}
        </>
      )}

      {/* Up next */}
      <section className="mt-7" aria-labelledby="next-h">
        <h2 id="next-h" className="text-sm font-medium text-white">Up next</h2>
        {todo.length ? (
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line">
            {todo.map((t) => (
              <li key={t.key} className="flex items-center gap-3 bg-white/[0.015] px-4 py-3">
                <span className={`grid h-8 w-8 flex-none place-items-center rounded-full ${t.tone}`}>
                  <Icon name={t.icon} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-white/90">{t.title}</span>
                  {t.detail && <span className="block truncate text-xs text-muted">{t.detail}</span>}
                </span>
                {t.action && (
                  <a className="btn btn-primary btn-sm" href={t.action.href} target="_blank" rel="noopener">
                    {t.action.label}
                  </a>
                )}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpen(t.inquiryId)}>
                  Open
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">
            Nothing scheduled. Last contact {agoDate(p.lastContact)}.
          </p>
        )}
      </section>

      {/* Inquiries */}
      <section className="mt-8" aria-labelledby="inq-h">
        <h2 id="inq-h" className="text-sm font-medium text-white">
          Inquiries <span className="num font-normal text-muted-2">{p.inquiries.length}</span>
        </h2>
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line">
          {p.inquiries.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => onOpen(i.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.03]">
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-white">{i.intent === 'call' ? 'Call request' : 'Idea'}</span>
                    <span className="text-xs text-muted-2">{i.createdAt ? dayLabel.format(i.createdAt.toDate()) : 'today'}</span>
                    <Pill className={statusOf(i.status).tone}>{statusOf(i.status).label}</Pill>
                  </span>
                  <span className="mt-1 block truncate text-sm text-muted">{i.message || 'No message.'}</span>
                </span>
                <Icon name="chevron" className="flex-none text-muted-2" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* History */}
      <section className="mt-8" aria-labelledby="hist-h">
        <h2 id="hist-h" className="text-sm font-medium text-white">History</h2>
        {entries.length === 0 && <p className="mt-2 text-sm text-muted-2">Loading…</p>}
        <div className="mt-3 grid gap-5">
          {days.map((d) => (
            <div key={d.label}>
              <h3 className="text-xs font-medium text-muted">{d.label}</h3>
              <ol className="mt-2 grid gap-1">
                {d.items.map((e) => (
                  <HistoryRow key={`${e.inquiryId}-${e.id}`} entry={e} inquiry={several ? inquiryLabel(e.inquiryId) : null} />
                ))}
              </ol>
            </div>
          ))}
        </div>
        {entries.length > 12 && (
          <button type="button" className="link mt-4 text-sm" onClick={() => setShowAll((s) => !s)}>
            {showAll ? 'Show less' : `Show all ${entries.length} entries`}
          </button>
        )}
      </section>
    </article>
  );
}

function HistoryRow({ entry: e, inquiry }: { entry: Entry; inquiry: string | null }) {
  const style = ENTRY_STYLE[e.type] ?? ENTRY_STYLE.status;
  const when = e.at ? timeLabel.format(e.at.toDate()) : 'now';
  const who = e.by === 'website' ? 'Website' : e.by === 'Cal.com' || e.by === 'Claude' ? e.by : e.by.split('@')[0];
  const title =
    e.type === 'email'
      ? `Email sent: ${e.subject ?? ''}`
      : e.type === 'booking' && e.startTime
        ? `${e.text} for ${dateTime.format(e.startTime.toDate())}`
        : e.text;
  const body = e.type === 'note' || e.type === 'email' ? (e.type === 'email' ? e.text : null) : null;

  return (
    <li className="flex gap-3 rounded-lg px-2 py-2 hover:bg-white/[0.02]">
      <span className={`mt-0.5 grid h-7 w-7 flex-none place-items-center rounded-full ${style.tone}`}>
        <Icon name={style.icon} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-3">
          <p className={`min-w-0 flex-1 text-sm ${e.type === 'note' ? 'whitespace-pre-wrap text-white/90' : e.type === 'status' ? 'text-muted' : 'text-white/85'}`}>
            {title}
            {e.reason ? <span className="text-muted"> ({e.reason})</span> : null}
          </p>
          <span className="num flex-none text-xs text-muted-2">{when}</span>
        </div>
        {body && (
          <details className="mt-1">
            <summary className="cursor-pointer text-xs text-accent">Show message</summary>
            <p className="mt-1.5 whitespace-pre-wrap rounded-md bg-white/[0.03] px-3 py-2 text-sm text-white/80">{body}</p>
          </details>
        )}
        <p className="mt-0.5 text-xs text-muted-2">
          {who}
          {inquiry ? ` · ${inquiry}` : ''}
        </p>
      </div>
    </li>
  );
}
