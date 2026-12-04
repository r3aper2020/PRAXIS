import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { collection, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import { firebase } from '../lib/firebase';
import Discovery from './Discovery';
import { BookingCard, Composer, DeleteInquiry, DeletePerson, FollowUp, NoteBox, Pill, StatusSelect, sourceRows, type EmailPreset } from './parts';
import {
  agoDate,
  dateTime,
  dayLabel,
  fmt,
  followUpState,
  groupPeople,
  isClosed,
  isDue,
  shortDate,
  startOfDay,
  statusOf,
  timeLabel,
  type Activity,
  type AdminProfile,
  type Inquiry,
  type Person,
} from './shared';

/**
 * Clients: the admin's home. Everyone who sends an idea or books a call is a
 * person here (grouped by email). Each person has one page with tabs:
 * Overview, Request, Discovery, Emails and Notes & history. When someone has
 * sent more than one request, a switcher picks which one the page works on.
 */

export type Tab = 'overview' | 'request' | 'discovery' | 'emails' | 'history';
export const TABS: Tab[] = ['overview', 'request', 'discovery', 'emails', 'history'];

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
  const [composing, setComposing] = useState(false);
  const [preset, setPreset] = useState<EmailPreset | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const by = user.email ?? '';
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
  const emails = entries.filter((e) => e.type === 'email');
  const discoveryOpen = (current.discovery?.questions ?? []).filter((q) => !q.answered).length;

  const startEmail = (withPreset: EmailPreset | null = null) => {
    setPreset(withPreset);
    setComposing(true);
    setTab('emails');
  };

  const tabs: { id: Tab; label: string; badge?: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'request', label: 'Request' },
    {
      id: 'discovery',
      label: 'Discovery',
      badge: current.discovery?.status === 'ready' && discoveryOpen ? String(discoveryOpen) : current.discovery?.status === 'drafting' ? '…' : undefined,
    },
    { id: 'emails', label: 'Emails', badge: emails.length ? String(emails.length) : undefined },
    { id: 'history', label: 'Notes & history' },
  ];

  return (
    <article className="mx-auto max-w-3xl px-5 pb-12 pt-5 sm:px-8 sm:pt-7">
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
        <button type="button" className="btn btn-primary btn-sm" onClick={() => startEmail()}>
          Email {first}
        </button>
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

      <nav className="mt-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Client sections">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? 'page' : undefined}
            className={`-mb-px flex flex-none items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm transition-colors ${tab === t.id ? 'border-accent text-white' : 'border-transparent text-muted hover:text-white'}`}
          >
            {t.label}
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
            <Overview person={p} inquiry={current} by={by} projectNames={projectNames} onTab={setTab} />
            <div className="mt-10 border-t border-line pt-6">
              <DeletePerson name={p.name} inquiries={p.inquiries} onDeleted={onBack} />
            </div>
          </>
        )}

        {tab === 'request' && (
          <div className="grid gap-6">
            <div>
              <p className="text-xs text-muted-2">
                {current.intent === 'call' ? 'Call request' : 'Idea'} received {fmt(current.createdAt) || 'just now'}
              </p>
              <div className="card mt-2 whitespace-pre-wrap p-5 text-[0.95rem] leading-relaxed text-white/90">
                {current.message || <span className="text-muted">They did not add a message.</span>}
              </div>
            </div>
            <Facts rows={sourceRows(current, projectNames)} />
            <div className="border-t border-line pt-6">
              <DeleteInquiry
                inquiry={current}
                onDeleted={() => {
                  setInquiryId(null);
                  if (!several) onBack();
                }}
              />
            </div>
          </div>
        )}

        {tab === 'discovery' && <Discovery key={current.id} inquiry={current} by={by} onEmail={(withPreset) => startEmail(withPreset)} />}

        {tab === 'emails' && (
          <div className="grid gap-5">
            {composing ? (
              <Composer
                key={preset?.body ?? 'blank'}
                inquiry={current}
                profile={profile}
                onProfile={onProfile}
                preset={preset}
                onClose={() => setComposing(false)}
                onSent={() => {
                  setComposing(false);
                  setFlash(`Email sent to ${p.email}.`);
                }}
              />
            ) : (
              <button type="button" className="btn btn-primary btn-sm justify-self-start" onClick={() => startEmail()}>
                Write an email
              </button>
            )}
            <div>
              <h2 className="text-sm font-medium text-white">Sent</h2>
              {emails.length === 0 ? (
                <p className="mt-2 text-sm text-muted">No emails sent from here yet. Their replies arrive at contact@praxis-rpt.com.</p>
              ) : (
                <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line">
                  {emails.map((e) => (
                    <li key={`${e.inquiryId}-${e.id}`} className="px-4 py-3">
                      <details>
                        <summary className="flex cursor-pointer items-baseline gap-3">
                          <span className="min-w-0 flex-1 truncate text-sm text-white/90">{e.subject || '(no subject)'}</span>
                          <span className="num flex-none text-xs text-muted-2">{e.at ? dateTime.format(e.at.toDate()) : 'now'}</span>
                        </summary>
                        <p className="mt-2 whitespace-pre-wrap rounded-md bg-white/[0.03] px-3 py-2 text-sm text-white/80">{e.text}</p>
                        <p className="mt-1 text-xs text-muted-2">
                          By {e.by.split('@')[0]}
                          {several ? ` · ${requestLabel(p.inquiries.find((i) => i.id === e.inquiryId) ?? current)}` : ''}
                        </p>
                      </details>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {tab === 'history' && (
          <div className="grid gap-6">
            <NoteBox inquiry={current} by={by} />
            <History entries={entries} label={several ? (id) => requestLabel(p.inquiries.find((i) => i.id === id) ?? current) : null} />
          </div>
        )}
      </div>
    </article>
  );
}

/* ------------------------------------------------------------ Overview */

function Overview({
  person: p,
  inquiry: i,
  by,
  projectNames,
  onTab,
}: {
  person: Person;
  inquiry: Inquiry;
  by: string;
  projectNames: Record<string, string>;
  onTab: (t: Tab) => void;
}) {
  const state = followUpState(i);
  const qs = i.discovery?.status === 'ready' ? (i.discovery.questions ?? []) : [];
  const open = qs.filter((q) => !q.answered).length;

  const todo: { key: string; icon: IconName; tone: string; title: string; detail?: string; action?: () => void; actionLabel?: string }[] = [];
  if (i.status === 'new')
    todo.push({ key: 'new', icon: 'inbox', tone: 'bg-sky-400/15 text-sky-200', title: `New ${i.intent === 'call' ? 'call request' : 'idea'}: read it and reply`, action: () => onTab('request'), actionLabel: 'Read' });
  if ((state === 'overdue' || state === 'today') && i.followUpAt)
    todo.push({
      key: 'fu',
      icon: 'clock',
      tone: 'bg-amber-400/15 text-amber-200',
      title: state === 'overdue' ? `Follow-up overdue since ${dayLabel.format(i.followUpAt.toDate())}` : 'Follow-up due today',
      detail: i.followUpNote || undefined,
      action: () => onTab('emails'),
      actionLabel: 'Email',
    });
  if (open > 0 && !isClosed(i.status))
    todo.push({
      key: 'dq',
      icon: 'spark',
      tone: 'bg-emerald-400/15 text-emerald-200',
      title: open === qs.length ? `${open} discovery question${open === 1 ? '' : 's'} to answer` : `${open} of ${qs.length} discovery questions still open`,
      action: () => onTab('discovery'),
      actionLabel: 'Review',
    });
  if (i.discovery?.status === 'drafting') todo.push({ key: 'dd', icon: 'spark', tone: 'bg-emerald-400/15 text-emerald-200', title: 'Claude is drafting discovery questions' });

  const facts: [string, string][] = [
    ['Email', p.email],
    ['Company', p.company],
    ['First contact', p.firstContact ? dayLabel.format(p.firstContact) : ''],
    ['Last contact', agoDate(p.lastContact)],
    ...sourceRows(i, projectNames),
  ];

  return (
    <div className="grid gap-7">
      {todo.length > 0 && (
        <section aria-labelledby="todo-h">
          <h2 id="todo-h" className="text-sm font-medium text-white">To do</h2>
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
                  <button type="button" className="btn btn-ghost btn-sm" onClick={t.action}>
                    {t.actionLabel}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Stage and follow-up" className="grid gap-4 rounded-xl border border-line p-4 sm:grid-cols-[6.5rem_1fr] sm:items-start">
        <span className="pt-2 text-sm text-muted">Stage</span>
        <StatusSelect inquiry={i} by={by} />
        <span className="pt-2 text-sm text-muted">Follow up</span>
        <FollowUp inquiry={i} by={by} />
      </section>

      {i.booking ? (
        <BookingCard inquiry={i} />
      ) : (
        <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">
          No call booked yet.{' '}
          <button type="button" className="link" onClick={() => onTab('emails')}>
            Email them a "Book a call" button
          </button>
          .
        </p>
      )}

      <section aria-labelledby="facts-h">
        <h2 id="facts-h" className="text-sm font-medium text-white">Details</h2>
        <div className="mt-3">
          <Facts rows={facts} />
        </div>
      </section>
    </div>
  );
}

function Facts({ rows }: { rows: [string, string][] }) {
  const shown = rows.filter(([, v]) => v);
  if (!shown.length) return null;
  return (
    <dl className="divide-y divide-line overflow-hidden rounded-xl border border-line text-sm">
      {shown.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[8.5rem_1fr] gap-3 px-4 py-2.5">
          <dt className="text-muted-2">{k}</dt>
          <dd className="min-w-0 break-words text-white/85">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ------------------------------------------------------------ History */

function History({ entries, label }: { entries: Entry[]; label: ((inquiryId: string) => string) | null }) {
  const [showAll, setShowAll] = useState(false);
  if (!entries.length) return <p className="text-sm text-muted-2">Nothing yet.</p>;
  const visible = showAll ? entries : entries.slice(0, 15);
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
      <div className="grid gap-5">
        {days.map((d) => (
          <div key={d.label}>
            <h3 className="text-xs font-medium text-muted">{d.label}</h3>
            <ol className="mt-2 grid gap-1">
              {d.items.map((e) => (
                <HistoryRow key={`${e.inquiryId}-${e.id}`} entry={e} request={label ? label(e.inquiryId) : null} />
              ))}
            </ol>
          </div>
        ))}
      </div>
      {entries.length > 15 && (
        <button type="button" className="link mt-4 text-sm" onClick={() => setShowAll((s) => !s)}>
          {showAll ? 'Show less' : `Show all ${entries.length}`}
        </button>
      )}
    </div>
  );
}

function HistoryRow({ entry: e, request }: { entry: Entry; request: string | null }) {
  const style = ENTRY_STYLE[e.type] ?? ENTRY_STYLE.status;
  const when = e.at ? timeLabel.format(e.at.toDate()) : 'now';
  const who = e.by === 'website' ? 'Website' : e.by === 'client' ? 'Client, through the questions link' : e.by === 'Cal.com' || e.by === 'Claude' ? e.by : e.by.split('@')[0];
  const title =
    e.type === 'email' ? `Email sent: ${e.subject ?? ''}` : e.type === 'booking' && e.startTime ? `${e.text} for ${dateTime.format(e.startTime.toDate())}` : e.text;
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
        {e.type === 'email' && (
          <details className="mt-1">
            <summary className="cursor-pointer text-xs text-accent">Show message</summary>
            <p className="mt-1.5 whitespace-pre-wrap rounded-md bg-white/[0.03] px-3 py-2 text-sm text-white/80">{e.text}</p>
          </details>
        )}
        <p className="mt-0.5 text-xs text-muted-2">
          {who}
          {request ? ` · ${request}` : ''}
        </p>
      </div>
    </li>
  );
}
