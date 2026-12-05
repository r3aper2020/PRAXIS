import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import { firebase } from '../lib/firebase';
import Discovery from './Discovery';
import ComposerPanel, { splitButtons } from './Composer';
import Plan from './Plan';
import { BookingCard, DeleteInquiry, DeletePerson, FollowUp, NoteBox, Pill, sourceRows, type EmailPreset } from './parts';
import {
  agoDate,
  dateTime,
  dayLabel,
  followUpState,
  groupPeople,
  isClosed,
  isDue,
  READINESS_LABEL,
  buildHours,
  setStatus,
  shortDate,
  startOfDay,
  statusOf,
  timeLabel,
  type Activity,
  type AdminProfile,
  type Inquiry,
  type Person,
  type StatusId,
} from './shared';

/**
 * Clients: the admin's home. Everyone who sends an idea or books a call is a
 * person here (grouped by email). Each person has one page with tabs:
 * Overview, Discovery, Plan and Notes & history (emails are written in a panel
 * that slides over the page, and their replies are in Gmail). When someone has
 * sent more than one request, a switcher picks which one the page works on.
 */

export type Tab = 'overview' | 'discovery' | 'plan' | 'history';
export const TABS: Tab[] = ['overview', 'discovery', 'plan', 'history'];

export const PEOPLE_FILTERS: { id: string; label: string; test: (p: Person) => boolean }[] = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'attention', label: 'Attention', test: (p) => p.inquiries.some((i) => i.status === 'new' || isDue(i)) },
  { id: 'leads', label: 'Leads', test: (p) => !p.isClient && p.openInquiries > 0 },
  { id: 'clients', label: 'Clients', test: (p) => p.isClient },
  { id: 'closed', label: 'Closed', test: (p) => !p.isClient && p.openInquiries === 0 },
];

export default function Clients({
  items,
  person,
  setPerson,
  inquiryId,
  setInquiryId,
  tab,
  setTab,
  filter,
  setFilter,
  user,
  profile,
  onProfile,
  projectNames,
}: {
  items: Inquiry[] | null;
  person: string | null;
  setPerson: (key: string | null) => void;
  inquiryId: string | null;
  setInquiryId: (id: string | null) => void;
  tab: Tab;
  setTab: (t: Tab) => void;
  filter: string;
  setFilter: (f: string) => void;
  user: User;
  profile: AdminProfile;
  onProfile: (p: Partial<AdminProfile>) => void;
  projectNames: Record<string, string>;
}) {
  const [search, setSearch] = useState('');
  const people = useMemo(() => groupPeople(items ?? []), [items]);
  const counts = useMemo(() => Object.fromEntries(PEOPLE_FILTERS.map((f) => [f.id, people.filter(f.test).length])), [people]);
  const shown = useMemo(() => {
    const f = PEOPLE_FILTERS.find((x) => x.id === filter) ?? PEOPLE_FILTERS[0];
    const term = search.trim().toLowerCase();
    return people.filter((p) => f.test(p) && (!term || [p.name, p.email, p.company].some((v) => v.toLowerCase().includes(term))));
  }, [people, filter, search]);
  const current = people.find((p) => p.key === person) ?? null;

  return (
    <div className="flex min-h-0 flex-1">
      <section className={`flex min-h-0 w-full flex-col border-r border-line md:w-[22rem] md:flex-none ${current ? 'hidden md:flex' : 'flex'}`} aria-label="People">
        <div className="border-b border-line p-3">
          <input className="input" type="search" placeholder="Search name, email or company" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search people" />
          <div
            className="-mx-3 -mb-3 mt-2 flex overflow-x-auto overflow-y-hidden px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="tablist"
            aria-label="Filter people"
          >
            {PEOPLE_FILTERS.map((f) => {
              const count = counts[f.id] ?? 0;
              const active = filter === f.id;
              const alert = f.id === 'attention' && count > 0;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={f.id === 'attention' ? 'New requests and follow-ups due' : undefined}
                  onClick={() => setFilter(f.id)}
                  className={`flex flex-none items-center gap-1 whitespace-nowrap border-b-2 px-1.5 py-2 text-[0.8rem] transition-colors ${active ? 'border-accent text-white' : 'border-transparent text-muted hover:text-white'}`}
                >
                  {f.label}
                  <span className={`num rounded-full px-1 text-[0.68rem] ${alert ? 'bg-amber-400 font-semibold text-ink' : 'text-muted-2'}`}>{count}</span>
                </button>
              );
            })}
          </div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {items === null && <li className="p-4 text-sm text-muted">Loading…</li>}
          {items !== null && shown.length === 0 && <li className="p-4 text-sm text-muted">Nobody here.</li>}
          {shown.map((p) => {
            const line = statusLine(p);
            const isNew = p.inquiries.some((i) => i.status === 'new');
            return (
              <li key={p.key}>
                <button
                  type="button"
                  onClick={() => {
                    setPerson(p.key);
                    setInquiryId(null);
                    setTab('overview');
                  }}
                  className={`flex w-full items-center gap-3 border-b border-line px-4 py-3 text-left transition-colors hover:bg-white/[0.03] ${p.key === person ? 'bg-white/[0.07]' : ''}`}
                >
                  <Initials name={p.name} client={p.isClient} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className={`truncate text-[0.95rem] ${isNew ? 'font-medium text-white' : 'text-white/90'}`}>{p.name}</span>
                      {isNew && <span className="h-2 w-2 flex-none rounded-full bg-accent" aria-label="New request" />}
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

      <section className={`min-h-0 flex-1 overflow-y-auto ${current ? 'block' : 'hidden md:block'}`} aria-label="Client">
        {current ? (
          <ClientPage
            key={current.key}
            person={current}
            inquiryId={inquiryId}
            setInquiryId={setInquiryId}
            tab={tab}
            setTab={setTab}
            user={user}
            profile={profile}
            onProfile={onProfile}
            projectNames={projectNames}
            onBack={() => setPerson(null)}
          />
        ) : (
          <div className="grid h-full place-items-center p-8 text-center">
            <p className="max-w-xs text-muted">{people.length ? 'Pick someone on the left.' : items ? 'Nobody has reached out yet. New ideas and call requests appear here.' : ''}</p>
          </div>
        )}
      </section>
    </div>
  );
}

/** The single most useful line about a person, for the list. */
function statusLine(p: Person): { text: string; tone: string } {
  if (p.inquiries.some((i) => followUpState(i) === 'overdue')) return { text: 'Follow-up overdue', tone: 'text-red-200' };
  if (p.dueFollowUps > 0) return { text: 'Follow-up due today', tone: 'text-amber-200' };
  const fresh = p.inquiries.find((i) => i.status === 'new');
  if (fresh) return { text: `New ${fresh.intent === 'call' ? 'call request' : 'idea'} · ${agoDate(p.lastContact)}`, tone: 'text-sky-200' };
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

type IconName = 'mail' | 'calendar' | 'note' | 'status' | 'inbox' | 'clock' | 'spark';
const PATHS: Record<IconName, string> = {
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
  calendar: 'M5 6h14v13H5zM5 10h14M9 4v4M15 4v4',
  note: 'M5 19h4L19 9l-4-4L5 15v4zM13 7l4 4',
  status: 'M5 12h11M12 7l5 5-5 5',
  inbox: 'M4 13l2-7h12l2 7v5H4v-5zM4 13h5l1 2h4l1-2h5',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2',
  spark: 'M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z',
};
function Icon({ name }: { name: IconName }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
  answers: { icon: 'note', tone: 'bg-emerald-400/15 text-emerald-200' },
};

/* ------------------------------------------------------------ Client page */

type Entry = Activity & { inquiryId: string };

function ClientPage({
  person: p,
  inquiryId,
  setInquiryId,
  tab,
  setTab,
  user,
  profile,
  onProfile,
  projectNames,
  onBack,
}: {
  person: Person;
  inquiryId: string | null;
  setInquiryId: (id: string | null) => void;
  tab: Tab;
  setTab: (t: Tab) => void;
  user: User;
  profile: AdminProfile;
  onProfile: (p: Partial<AdminProfile>) => void;
  projectNames: Record<string, string>;
  onBack: () => void;
}) {
  const [timeline, setTimeline] = useState<Record<string, Entry[]>>({});
  const [composeKey, setComposeKey] = useState(0);
  const [composerOpen, setComposerOpen] = useState(false);
  const closeComposer = useCallback(() => setComposerOpen(false), []);
  const [preset, setPreset] = useState<EmailPreset | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const by = user.email ?? '';
  const me = { email: by, name: profile.displayName };
  const ids = p.inquiries.map((i) => i.id).join(',');

  // The request this page works on: the one chosen, else the most recent open one, else the latest.
  const current = p.inquiries.find((i) => i.id === inquiryId) ?? p.inquiries.find((i) => !isClosed(i.status)) ?? p.inquiries[0];
  const several = p.inquiries.length > 1;
  const first = p.name.split(/\s+/)[0];
  const requestLabel = (i: Inquiry) => `${i.intent === 'call' ? 'Call request' : 'Idea'} · ${i.createdAt ? shortDate.format(i.createdAt.toDate()) : 'today'}`;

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

  if (!current) return null;

  const entries = Object.values(timeline)
    .flat()
    .sort((a, b) => (b.at?.toMillis() ?? Date.now()) - (a.at?.toMillis() ?? Date.now()));
  const discoveryOpen = (current.discovery?.questions ?? []).filter((q) => !q.answered).length;

  // A preset (a quick action elsewhere on the page) starts a fresh draft;
  // the plain "Email" button reopens whatever draft is there.
  const startEmail = (withPreset: EmailPreset | null = null) => {
    if (withPreset) {
      setPreset(withPreset);
      setComposeKey((k) => k + 1);
    }
    setComposerOpen(true);
  };
  // contact@'s Gmail, searched for everything to and from them.
  const gmail = `https://mail.google.com/mail/?authuser=${encodeURIComponent('contact@praxis-rpt.com')}#search/${encodeURIComponent(p.email)}`;

  const tabs: { id: Tab; label: string; short?: string; badge?: string }[] = [
    { id: 'overview', label: 'Overview' },
    {
      id: 'discovery',
      label: 'Discovery',
      badge: current.discovery?.status === 'ready' && discoveryOpen ? String(discoveryOpen) : current.discovery?.status === 'drafting' ? '…' : undefined,
    },
    { id: 'plan', label: 'Plan' },
    { id: 'history', label: 'Notes & history', short: 'Notes' },
  ];

  return (
    <article className="mx-auto max-w-4xl px-5 pb-12 pt-5 sm:px-8 sm:pt-7">
      <button type="button" className="link-quiet mb-4 text-sm md:hidden" onClick={onBack}>
        ← Everyone
      </button>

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
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <a className="btn btn-ghost btn-sm flex-1 sm:flex-none" href={gmail} target="_blank" rel="noopener" title={`Everything to and from ${p.email} in contact@'s Gmail`}>
            Open in Gmail
          </a>
          <button type="button" className="btn btn-primary btn-sm flex-1 sm:flex-none" onClick={() => startEmail()}>
            Email {first}
          </button>
        </div>
      </header>

      {several && (
        <div className="mt-5 flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Request">
          <span className="text-xs text-muted-2">Request</span>
          {p.inquiries.map((i) => (
            <button
              key={i.id}
              type="button"
              role="radio"
              aria-checked={i.id === current.id}
              onClick={() => setInquiryId(i.id)}
              className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${i.id === current.id ? 'border-accent/60 bg-accent-soft/40 text-white' : 'border-line text-muted hover:text-white'}`}
            >
              {requestLabel(i)}
              <Pill className={statusOf(i.status).tone}>{statusOf(i.status).label}</Pill>
            </button>
          ))}
        </div>
      )}

      <nav className="mt-5 flex overflow-x-auto sm:gap-1 overflow-y-hidden border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Client sections">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? 'page' : undefined}
            className={`-mb-px flex flex-none items-center gap-1.5 border-b-2 px-2 py-2.5 text-sm transition-colors sm:px-3 ${tab === t.id ? 'border-accent text-white' : 'border-transparent text-muted hover:text-white'}`}
          >
            {t.short ? (
              <>
                <span className="sm:hidden">{t.short}</span>
                <span className="hidden sm:inline">{t.label}</span>
              </>
            ) : (
              t.label
            )}
            {t.badge && <span className="num rounded-full bg-white/10 px-1.5 text-[0.65rem] text-white/80">{t.badge}</span>}
          </button>
        ))}
      </nav>

      {flash && (
        <p className="mt-5 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-200" role="status">
          {flash}
        </p>
      )}

      <div className="mt-6">
        {tab === 'overview' && (
          <>
            <Overview
              person={p}
              inquiry={current}
              by={by}
              me={me}
              projectNames={projectNames}
              entries={entries}
              requestLabel={several ? (id) => requestLabel(p.inquiries.find((i) => i.id === id) ?? current) : null}
              onTab={setTab}
              onEmail={(withPreset) => startEmail(withPreset ?? null)}
            />
            <div className={`mt-10 grid gap-6 border-t border-line pt-6 ${several ? 'sm:grid-cols-2' : ''}`}>
              {several && (
                <DeleteInquiry
                  inquiry={current}
                  label={`Delete this ${current.intent === 'call' ? 'call request' : 'idea'} (${current.createdAt ? shortDate.format(current.createdAt.toDate()) : 'today'})`}
                  onDeleted={() => setInquiryId(null)}
                />
              )}
              <DeletePerson name={p.name} inquiries={p.inquiries} onDeleted={onBack} />
            </div>
          </>
        )}

        {tab === 'discovery' && <Discovery key={current.id} inquiry={current} by={by} onEmail={(withPreset) => startEmail(withPreset)} />}

        {tab === 'plan' && <Plan key={current.id} inquiry={current} onEmail={(withPreset) => startEmail(withPreset)} onTab={setTab} />}

        {tab === 'history' && (
          <div className="grid gap-6">
            <NoteBox inquiry={current} by={by} compact />
            <History entries={entries} label={several ? (id) => requestLabel(p.inquiries.find((i) => i.id === id) ?? current) : null} me={me} />
          </div>
        )}
      </div>
      <ComposerPanel
        open={composerOpen}
        onClose={closeComposer}
        inquiry={current}
        profile={profile}
        onProfile={onProfile}
        preset={preset}
        composeKey={composeKey}
        onSent={() => {
          // Sending the statement of work marks it as sent.
          if (preset?.kind === 'plan')
            updateDoc(doc(firebase().db, 'inquiries', current.id), { 'plan.sentAt': serverTimestamp(), updatedAt: serverTimestamp() }).catch(() => undefined);
          setComposerOpen(false);
          setPreset(null);
          setComposeKey((k) => k + 1);
          setFlash(`Email sent to ${p.email}. It's in Notes & history.`);
        }}
      />
    </article>
  );
}

/* ------------------------------------------------------------ Overview */

/* ------------------------------------------------------------ Overview */

/** The working stages in order; Lost and Archived sit outside the track. */
const TRACK: StatusId[] = ['new', 'contacted', 'call-booked', 'scoping', 'won'];

/** Where a request stands, as a bar you can click to move it along. */
function StageTrack({ inquiry: i, by }: { inquiry: Inquiry; by: string }) {
  const [problem, setProblem] = useState(false);
  const closedOut = i.status === 'lost' || i.status === 'archived';
  const at = TRACK.indexOf(i.status);
  const move = (s: StatusId) => {
    if (s === i.status) return;
    setProblem(false);
    setStatus(i.id, s, by).catch(() => setProblem(true));
  };
  return (
    <section aria-labelledby="stage-h">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="stage-h" className="text-xs font-medium uppercase tracking-wider text-muted-2">Stage</h2>
        <span className="flex gap-3 text-xs text-muted-2">
          {closedOut ? (
            <>
              <span className="text-white/70">Closed as {statusOf(i.status).label}</span>
              <button type="button" className="text-accent hover:text-accent-hover" onClick={() => move('contacted')}>
                Reopen
              </button>
            </>
          ) : (
            <>
              <button type="button" className="hover:text-white" onClick={() => move('lost')}>
                Mark lost
              </button>
              <button type="button" className="hover:text-white" onClick={() => move('archived')}>
                Archive
              </button>
            </>
          )}
        </span>
      </div>
      <ol className="mt-2 grid grid-cols-5 gap-1.5">
        {TRACK.map((s, n) => {
          const done = !closedOut && n < at;
          const current = !closedOut && n === at;
          const won = s === 'won' && current;
          return (
            <li key={s}>
              <button
                type="button"
                onClick={() => move(s)}
                aria-current={current ? 'step' : undefined}
                className="group block w-full text-left"
                title={current ? undefined : `Move to ${statusOf(s).label}`}
              >
                <span
                  className={`block h-1.5 rounded-full transition-colors ${won ? 'bg-emerald-400' : current || done ? 'bg-accent' : 'bg-white/[0.08] group-hover:bg-white/20'} ${done ? 'opacity-60' : ''}`}
                />
                <span className={`mt-1.5 block text-[0.72rem] leading-tight sm:text-xs ${current ? 'font-medium text-white' : done ? 'text-muted' : 'text-muted-2 group-hover:text-white/80'}`}>
                  {statusOf(s).label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {problem && <p className="mt-1 text-xs text-red-300" role="alert">Could not change the stage.</p>}
    </section>
  );
}

const relDay = (d: Date) => {
  const days = Math.round((startOfDay(d).getTime() - startOfDay(new Date()).getTime()) / 864e5);
  return days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === -1 ? 'yesterday' : dayLabel.format(d);
};

function Card({ title, action, children, tone = '' }: { title: string; action?: React.ReactNode; children: React.ReactNode; tone?: string }) {
  return (
    <section className={`rounded-xl border p-4 ${tone || 'border-line'}`} aria-label={title}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xs font-medium uppercase tracking-wider text-muted-2">{title}</h2>
        {action}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Overview({
  person: p,
  inquiry: i,
  by,
  me,
  projectNames,
  entries,
  requestLabel,
  onTab,
  onEmail,
}: {
  person: Person;
  inquiry: Inquiry;
  by: string;
  me: Me;
  projectNames: Record<string, string>;
  /** History for everything this person sent, newest first. */
  entries: Entry[];
  requestLabel: ((inquiryId: string) => string) | null;
  onTab: (t: Tab) => void;
  onEmail: (preset?: EmailPreset) => void;
}) {
  const first = p.name.split(/\s+/)[0];
  const closed = isClosed(i.status);
  const state = followUpState(i);
  const d = i.discovery;
  const qs = d?.status === 'ready' ? (d.questions ?? []) : [];
  const before = qs.filter((q) => q.timing === 'before' && q.kind !== 'idea');
  const onCall = qs.filter((q) => q.timing === 'call' && q.kind !== 'idea');
  const openBefore = before.filter((q) => !q.answered).length;
  const qn = i.questionnaire;
  const now = Date.now();
  const callAt = i.booking?.status === 'booked' ? (i.booking.startTime?.toDate() ?? null) : null;
  const callEnd = i.booking?.endTime?.toDate() ?? callAt;
  const callSoon = callAt && callAt.getTime() > now && callAt.getTime() - now < 2 * 864e5;
  const callJustHappened = callEnd && callEnd.getTime() < now && now - callEnd.getTime() < 14 * 864e5 && i.status === 'call-booked';
  const answeredRecently = qn?.submittedAt && now - qn.submittedAt.toMillis() < 14 * 864e5;

  /* ---- What needs doing, most urgent first */
  type Todo = { key: string; icon: IconName; tone: string; title: string; detail?: string; action?: React.ReactNode };
  const todo: Todo[] = [];
  const btn = (label: string, onClick: () => void, primary = false) => (
    <button type="button" className={`btn btn-sm ${primary ? 'btn-primary' : 'btn-ghost'}`} onClick={onClick}>
      {label}
    </button>
  );
  if (callSoon && callAt)
    todo.push({
      key: 'call',
      icon: 'calendar',
      tone: 'bg-violet-400/15 text-violet-200',
      title: `Discovery call ${relDay(callAt)} at ${timeLabel.format(callAt)}`,
      detail: onCall.some((q) => !q.answered) ? `${onCall.filter((q) => !q.answered).length} questions to talk through` : undefined,
      action: i.booking?.meetingUrl ? (
        <a className="btn btn-primary btn-sm" href={i.booking.meetingUrl} target="_blank" rel="noopener">
          Join
        </a>
      ) : (
        btn('Prepare', () => onTab('discovery'))
      ),
    });
  if (i.status === 'new')
    todo.push({
      key: 'new',
      icon: 'inbox',
      tone: 'bg-sky-400/15 text-sky-200',
      title: `New ${i.intent === 'call' ? 'call request' : 'idea'}: reply to ${first}`,
      detail: 'Their message is below.',
      action: btn('Reply', () => onEmail(), true),
    });
  if ((state === 'overdue' || state === 'today') && i.followUpAt)
    todo.push({
      key: 'fu',
      icon: 'clock',
      tone: state === 'overdue' ? 'bg-red-400/15 text-red-200' : 'bg-amber-400/15 text-amber-200',
      title: state === 'overdue' ? `Follow-up overdue since ${dayLabel.format(i.followUpAt.toDate())}` : 'Follow-up due today',
      detail: i.followUpNote || undefined,
      action: btn('Email', () => onEmail()),
    });
  if (callJustHappened)
    todo.push({
      key: 'after',
      icon: 'status',
      tone: 'bg-amber-400/15 text-amber-200',
      title: 'The call has happened. Move on to scoping?',
      action: btn('Move to Scoping', () => setStatus(i.id, 'scoping', by).catch(() => undefined)),
    });
  if (answeredRecently && !closed)
    todo.push({
      key: 'answers',
      icon: 'note',
      tone: 'bg-emerald-400/15 text-emerald-200',
      title: `${first} answered ${qn?.answers ?? 'some'} pre-call question${qn?.answers === 1 ? '' : 's'}`,
      detail: `${relDay(qn!.submittedAt!.toDate()).replace(/^./, (c) => c.toUpperCase())}, through the questions link.`,
      action: btn('Read', () => onTab('discovery')),
    });
  if (!closed && openBefore > 0 && !qn?.sentAt && !(callEnd && callEnd.getTime() < now) && d?.readiness?.status !== 'ready')
    todo.push({
      key: 'send',
      icon: 'spark',
      tone: 'bg-emerald-400/15 text-emerald-200',
      title: `Send ${first} the pre-call questions`,
      detail: `${openBefore} question${openBefore === 1 ? '' : 's'} Claude drafted. Review them first.`,
      action: btn('Review', () => onTab('discovery')),
    });
  if (d?.status === 'drafting') todo.push({ key: 'dd', icon: 'spark', tone: 'bg-emerald-400/15 text-emerald-200', title: 'Claude is analyzing the request' });
  const plan = i.plan;
  if (!closed && plan?.status === 'ready' && !plan.approvedAt && plan.proposedChanges?.length)
    todo.push({
      key: 'changes',
      icon: 'spark',
      tone: 'bg-sky-400/15 text-sky-200',
      title: `Claude proposed ${plan.proposedChanges.length} scope change${plan.proposedChanges.length === 1 ? '' : 's'}: accept or dismiss`,
      detail: 'The scope stays as it is until you decide.',
      action: btn('Review', () => onTab('plan')),
    });
  if (!closed && plan?.status === 'drafting')
    todo.push({ key: 'plan', icon: 'spark', tone: 'bg-emerald-400/15 text-emerald-200', title: 'Claude is drafting the statement of work' });
  else if (!closed && plan?.status === 'ready' && plan.title && !plan.sentAt && !plan.approvedAt)
    todo.push({
      key: 'plan',
      icon: 'spark',
      tone: 'bg-emerald-400/15 text-emerald-200',
      title: 'Statement of work drafted: review it and send it to the client',
      detail: plan.title,
      action: btn('Review', () => onTab('plan'), true),
    });
  else if (!closed && plan?.approvedAt && i.build?.status === 'drafting')
    todo.push({ key: 'build', icon: 'spark', tone: 'bg-emerald-400/15 text-emerald-200', title: 'Claude is writing the build plan' });
  else if (!closed && plan?.approvedAt && i.build?.status === 'ready' && i.build.overview)
    todo.push({
      key: 'build',
      icon: 'spark',
      tone: 'bg-emerald-400/15 text-emerald-200',
      title: `Approved: build plan ready (about ${buildHours(i.build)} hours)`,
      action: btn('Open', () => onTab('plan')),
    });
  else if (!closed && !plan && d?.status === 'ready' && d.readiness?.status === 'ready')
    todo.push({
      key: 'scope',
      icon: 'spark',
      tone: 'bg-emerald-400/15 text-emerald-200',
      title: 'Ready for scoping',
      detail: d.readiness.reason || undefined,
      action: btn('Plan', () => onTab('plan')),
    });

  const chips = sourceRows(i, projectNames).map(([k, v]) => (k === 'Came in through' ? v : `${k}: ${v}`));
  const long = (i.message ?? '').length > 320 || (i.message ?? '').split('\n').length > 5;
  const [fullMessage, setFullMessage] = useState(false);

  return (
    <div className="@container grid gap-7">
      <StageTrack inquiry={i} by={by} />

      <div className="flex flex-col gap-6 @3xl:grid @3xl:grid-cols-[minmax(0,1fr)_17rem] @3xl:items-start @3xl:gap-8">
        {/* Main column: on narrow screens its parts interleave with the side column (see order-*) */}
        <div className="contents @3xl:flex @3xl:flex-col @3xl:gap-7">
          <section aria-labelledby="next-h" className="order-1">
            <h2 id="next-h" className="text-xs font-medium uppercase tracking-wider text-muted-2">Next up</h2>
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
                    {t.action}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">
                {closed
                  ? `This request is closed (${statusOf(i.status).label}).`
                  : i.followUpAt
                    ? `Nothing waiting on you. Next follow-up ${relDay(i.followUpAt.toDate())}.`
                    : 'Nothing waiting on you. Set a follow-up so this does not go quiet.'}
              </p>
            )}
          </section>

          <section aria-labelledby="asked-h" className="order-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="asked-h" className="text-xs font-medium uppercase tracking-wider text-muted-2">What {first} asked for</h2>
              <span className="text-xs text-muted-2">
                {i.intent === 'call' ? 'Call request' : 'Idea'} · {i.createdAt ? dayLabel.format(i.createdAt.toDate()) : 'today'}
              </span>
            </div>
            <div className="mt-3 rounded-xl border border-line bg-white/[0.02] p-4">
              {i.message ? (
                <p className={`whitespace-pre-wrap text-[0.95rem] leading-relaxed text-white/90 ${long && !fullMessage ? 'line-clamp-5' : ''}`}>{i.message}</p>
              ) : (
                <p className="text-sm text-muted">{i.intent === 'call' ? `${first} booked a call without a message.` : 'They did not add a message.'}</p>
              )}
              {long && (
                <button type="button" className="link mt-2 text-sm" onClick={() => setFullMessage((f) => !f)} aria-expanded={fullMessage}>
                  {fullMessage ? 'Show less' : 'Read all of it'}
                </button>
              )}
              {chips.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {chips.map((c) => (
                    <span key={c} className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-xs text-muted">
                      {c}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section aria-labelledby="activity-h" className="order-6">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="activity-h" className="text-xs font-medium uppercase tracking-wider text-muted-2">Notes and activity</h2>
              {entries.length > 4 && (
                <button type="button" className="text-xs text-accent hover:text-accent-hover" onClick={() => onTab('history')}>
                  See all {entries.length}
                </button>
              )}
            </div>
            <div className="mt-3">
              <NoteBox inquiry={i} by={by} compact />
            </div>
            {entries.length > 0 && (
              <ol className="mt-3 grid gap-1">
                {entries.slice(0, 4).map((e) => (
                  <HistoryItem key={`${e.inquiryId}-${e.id}`} entry={e} request={requestLabel ? requestLabel(e.inquiryId) : null} me={me} showDay />
                ))}
              </ol>
            )}
          </section>
        </div>

        {/* Side column */}
        <div className="contents @3xl:flex @3xl:flex-col @3xl:gap-4">
          <div className="order-2">
            {i.booking ? (
              <BookingCard inquiry={i} />
            ) : (
              <Card title="Discovery call">
                <p className="text-sm text-muted">No call booked yet.</p>
                {!closed && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm mt-3"
                    onClick={() => onEmail({ subject: "Let's find a time to talk", body: `Hi ${first},\n\n`, includeBooking: true })}
                  >
                    Send a booking link
                  </button>
                )}
              </Card>
            )}
          </div>

          <div className="order-3">
            <Card
              title="Follow up"
              tone={state === 'overdue' ? 'border-red-400/30' : state === 'today' ? 'border-amber-400/30' : ''}
            >
              <FollowUp inquiry={i} by={by} />
            </Card>
          </div>

          <div className="order-5">
            <Card
              title="Discovery"
              action={
                <button type="button" className="text-xs text-accent hover:text-accent-hover" onClick={() => onTab('discovery')}>
                  Open
                </button>
              }
            >
              {d?.status === 'drafting' ? (
                <p className="text-sm text-muted">Claude is analyzing…</p>
              ) : qs.length ? (
                <div className="grid gap-3">
                  {d?.readiness && (
                    <p className={`text-sm font-medium ${d.readiness.status === 'ready' ? 'text-emerald-200' : d.readiness.status === 'needs-clarification' ? 'text-sky-200' : 'text-amber-200'}`}>
                      {READINESS_LABEL[d.readiness.status]}
                    </p>
                  )}
                  <MiniMeter label="Before the call" list={before} />
                  <MiniMeter label="On the call" list={onCall} />
                  <p className="text-xs text-muted-2">
                    {qn?.submittedAt
                      ? `${first} answered through the questions link ${relDay(qn.submittedAt.toDate())}.`
                      : qn?.sentAt
                        ? `Questions link sent ${relDay(qn.sentAt.toDate())}. No answers yet.`
                        : 'Questions link not sent yet.'}
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted">{d?.status === 'failed' ? 'The draft failed. Open to try again.' : 'No questions yet.'}</p>
              )}
            </Card>
          </div>

          <div className="order-7">
            <Card title={`About ${first}`}>
              <dl className="grid gap-2.5 text-sm">
                {(
                  [
                    ['First got in touch', p.firstContact ? dayLabel.format(p.firstContact) : ''],
                    ['Last contact', agoDate(p.lastContact)],
                    ['Requests', p.inquiries.length > 1 ? `${p.inquiries.length} (${p.openInquiries} open)` : ''],
                    ['Client', p.isClient ? 'Yes, a request was won' : ''],
                  ] as [string, string][]
                )
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3">
                      <dt className="text-muted-2">{k}</dt>
                      <dd className="text-right text-white/85">{v}</dd>
                    </div>
                  ))}
              </dl>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}

function MiniMeter({ label, list }: { label: string; list: { answered: boolean }[] }) {
  const done = list.filter((q) => q.answered).length;
  return (
    <div>
      <div className="flex justify-between gap-3 text-sm">
        <span className="text-white/85">{label}</span>
        <span className={`num text-xs ${list.length && done === list.length ? 'text-emerald-300' : 'text-muted'}`}>
          {done}/{list.length}
        </span>
      </div>
      <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">
        <span className="block h-full rounded-full bg-emerald-400/80" style={{ width: `${list.length ? (done / list.length) * 100 : 0}%` }} />
      </span>
    </div>
  );
}

/* ------------------------------------------------------------ History */

/** Who is looking: their own notes can be edited and deleted, and show their name. */
interface Me {
  email: string;
  name: string;
}

const KINDS: { id: string; label: string; test: (e: Entry) => boolean }[] = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'notes', label: 'Notes', test: (e) => e.type === 'note' },
  { id: 'emails', label: 'Emails', test: (e) => e.type === 'email' },
  { id: 'calls', label: 'Calls', test: (e) => e.type === 'booking' },
  { id: 'updates', label: 'Updates', test: (e) => isUpdate(e) || e.type === 'answers' },
];
/** Small bookkeeping entries, shown as one slim line. */
const isUpdate = (e: Entry) => e.type === 'status' || e.type === 'followup' || e.type === 'discovery' || e.type === 'created';

function History({ entries, label, me }: { entries: Entry[]; label: ((inquiryId: string) => string) | null; me: Me }) {
  const [kind, setKind] = useState('all');
  const [showAll, setShowAll] = useState(false);
  const counts = useMemo(() => Object.fromEntries(KINDS.map((k) => [k.id, entries.filter(k.test).length])), [entries]);
  if (!entries.length) return <p className="text-sm text-muted-2">Nothing yet.</p>;

  const filtered = entries.filter(KINDS.find((k) => k.id === kind)!.test);
  const visible = showAll ? filtered : filtered.slice(0, 25);
  const today = startOfDay(new Date()).getTime();
  const dayName = (d: Date) => {
    const t = startOfDay(d).getTime();
    return t === today ? 'Today' : t === today - 864e5 ? 'Yesterday' : dayLabel.format(d);
  };
  const days: { label: string; items: Entry[] }[] = [];
  for (const e of visible) {
    const l = dayName(e.at?.toDate() ?? new Date());
    const last = days[days.length - 1];
    if (last?.label === l) last.items.push(e);
    else days.push({ label: l, items: [e] });
  }

  return (
    <div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Show">
        {KINDS.filter((k) => k.id === 'all' || counts[k.id] > 0).map((k) => (
          <button
            key={k.id}
            type="button"
            role="radio"
            aria-checked={kind === k.id}
            onClick={() => {
              setKind(k.id);
              setShowAll(false);
            }}
            className={`rounded-full px-3 py-1 text-xs transition-colors ${kind === k.id ? 'bg-white/[0.12] text-white' : 'bg-white/[0.04] text-muted hover:text-white'}`}
          >
            {k.label} <span className="num text-muted-2">{counts[k.id]}</span>
          </button>
        ))}
      </div>

      <div className="mt-5 grid gap-6">
        {days.map((d) => (
          <div key={d.label}>
            <h3 className="text-xs font-medium text-muted">{d.label}</h3>
            <ol className="mt-2 grid gap-1.5">
              {d.items.map((e) => (
                <HistoryItem key={`${e.inquiryId}-${e.id}`} entry={e} request={label ? label(e.inquiryId) : null} me={me} />
              ))}
            </ol>
          </div>
        ))}
      </div>
      {filtered.length > 25 && (
        <button type="button" className="link mt-4 text-sm" onClick={() => setShowAll((s) => !s)}>
          {showAll ? 'Show less' : `Show all ${filtered.length}`}
        </button>
      )}
    </div>
  );
}

/** One history entry: a note card, a slim update line, or a full row. */
function HistoryItem({ entry: e, request, me, showDay = false }: { entry: Entry; request: string | null; me: Me; showDay?: boolean }) {
  if (e.type === 'note') return <NoteCard entry={e} request={request} me={me} showDay={showDay} />;
  if (isUpdate(e)) return <UpdateLine entry={e} request={request} showDay={showDay} />;
  return <HistoryRow entry={e} request={request} showDay={showDay} />;
}

const whoOf = (e: Entry, me?: Me) =>
  me && e.by.toLowerCase() === me.email.toLowerCase()
    ? me.name || 'You'
    : e.by === 'website'
      ? 'Website'
      : e.by === 'client'
        ? 'Client, through the questions link'
        : e.by === 'Cal.com' || e.by === 'Claude'
          ? e.by
          : e.by.split('@')[0];
const whenOf = (e: Entry, showDay: boolean) => (e.at ? (showDay ? agoDate(e.at.toDate()) : timeLabel.format(e.at.toDate())) : 'now');

function NoteCard({ entry: e, request, me, showDay }: { entry: Entry; request: string | null; me: Me; showDay: boolean }) {
  const mine = e.by.toLowerCase() === me.email.toLowerCase();
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view');
  const [text, setText] = useState(e.text);
  const [problem, setProblem] = useState<string | null>(null);
  const ref = () => doc(firebase().db, 'inquiries', e.inquiryId, 'activity', e.id);

  const save = async () => {
    const value = text.trim();
    if (!value || value === e.text) {
      setMode('view');
      setText(e.text);
      return;
    }
    setProblem(null);
    try {
      await updateDoc(ref(), { text: value, editedAt: serverTimestamp() });
      setMode('view');
    } catch {
      setProblem('Could not save the note.');
    }
  };
  const remove = async () => {
    setProblem(null);
    try {
      await deleteDoc(ref());
    } catch {
      setProblem('Could not delete the note.');
      setMode('view');
    }
  };

  return (
    <li className="group rounded-xl border border-l-2 border-amber-200/10 border-l-amber-300/60 bg-amber-200/[0.05] px-4 py-3">
      {mode === 'edit' ? (
        <>
          <textarea
            className="input min-h-[5rem] text-sm"
            rows={3}
            maxLength={5000}
            autoFocus
            aria-label="Edit note"
            value={text}
            onChange={(ev) => setText(ev.target.value)}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) save();
              if (ev.key === 'Escape') {
                setText(e.text);
                setMode('view');
              }
            }}
          />
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={!text.trim()}>
              Save
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setText(e.text);
                setMode('view');
              }}
            >
              Cancel
            </button>
          </div>
        </>
      ) : (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-white/90">{e.text}</p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-2">
        <span>
          {whoOf(e, me)} · {whenOf(e, showDay)}
          {e.editedAt ? ' · edited' : ''}
          {request ? ` · ${request}` : ''}
        </span>
        {mine && mode === 'view' && (
          <span className="ml-auto flex gap-3 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
            <button type="button" className="hover:text-white" onClick={() => setMode('edit')}>
              Edit
            </button>
            <button type="button" className="hover:text-red-300" onClick={() => setMode('delete')}>
              Delete
            </button>
          </span>
        )}
        {mode === 'delete' && (
          <span className="ml-auto flex items-center gap-3">
            <span className="text-muted">Delete this note for good?</span>
            <button type="button" className="text-red-300 hover:text-red-200" onClick={remove}>
              Delete
            </button>
            <button type="button" className="hover:text-white" onClick={() => setMode('view')}>
              Keep
            </button>
          </span>
        )}
      </div>
      {problem && <p className="mt-1 text-xs text-red-300" role="alert">{problem}</p>}
    </li>
  );
}

function UpdateLine({ entry: e, request, showDay }: { entry: Entry; request: string | null; showDay: boolean }) {
  return (
    <li className="flex items-baseline gap-3 px-2 py-1 text-xs">
      <span className="h-1.5 w-1.5 flex-none -translate-y-px rounded-full bg-white/25" aria-hidden="true" />
      <span className="min-w-0 flex-1 text-muted">
        {e.text}
        {e.reason ? ` (${e.reason})` : ''}
        <span className="text-muted-2">
          {' · '}
          {whoOf(e)}
          {request ? ` · ${request}` : ''}
        </span>
      </span>
      <span className="num flex-none text-muted-2">{whenOf(e, showDay)}</span>
    </li>
  );
}

/** An email on the history: which buttons it carried, and the message on request. */
function EmailDetails({ text }: { text: string }) {
  const { body, buttons } = splitButtons(text);
  return (
    <div className="mt-1">
      {buttons.length > 0 && (
        <div className="mb-1 flex flex-wrap gap-1.5">
          {buttons.map((b) => (
            <span key={b} className="rounded-md bg-accent/15 px-2 py-0.5 text-[0.7rem] font-medium text-accent">
              {b} button
            </span>
          ))}
        </div>
      )}
      <details>
        <summary className="cursor-pointer text-xs text-accent">Show message</summary>
        <p className="mt-1.5 whitespace-pre-wrap rounded-md bg-white/[0.03] px-3 py-2 text-sm leading-relaxed text-white/80">{body}</p>
      </details>
    </div>
  );
}

function HistoryRow({ entry: e, request, showDay = false }: { entry: Entry; request: string | null; showDay?: boolean }) {
  const style = ENTRY_STYLE[e.type] ?? ENTRY_STYLE.status;
  const when = whenOf(e, showDay);
  const who = whoOf(e);
  const title =
    e.type === 'email' ? `${e.auto ? 'Automatic email' : 'Email sent'}: ${e.subject ?? ''}` : e.type === 'booking' && e.startTime ? `${e.text} for ${dateTime.format(e.startTime.toDate())}` : e.text;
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
        {e.type === 'email' && <EmailDetails text={e.text} />}
        <p className="mt-0.5 text-xs text-muted-2">
          {who}
          {request ? ` · ${request}` : ''}
        </p>
      </div>
    </li>
  );
}
