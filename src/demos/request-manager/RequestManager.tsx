import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { COMPANY, CURRENT_USER, LOCATIONS, PRIORITIES, STATUSES, TEAMS, label, type OpsRequest, type Priority, type Status, type Team } from './data';
import { useDemoStore, type NewRequest } from './store';
import { trackOnce } from '../../lib/analytics';

/**
 * Operations Request Manager: the Prototype Sprint demonstration. One focused
 * workflow (see, find, open, update and raise internal requests) on synthetic
 * data, entirely in the browser. Routes live in the URL hash so any screen can
 * be shared: #/ overview, #/requests?status=..., #/requests/OR-1001, #/new.
 */

const ABOUT_HREF = '/showcase/operations-request-manager';
const IDEA_HREF = '/contact?project=operations-request-manager';

/* --------------------------------- Routing --------------------------------- */

type Route = { name: 'overview' } | { name: 'list'; query: URLSearchParams } | { name: 'detail'; id: string } | { name: 'new' };

function parseRoute(hash: string): Route {
  const [path, qs = ''] = hash.replace(/^#/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'requests' && parts[1]) return { name: 'detail', id: decodeURIComponent(parts[1]) };
  if (parts[0] === 'requests') return { name: 'list', query: new URLSearchParams(qs) };
  if (parts[0] === 'new') return { name: 'new' };
  return { name: 'overview' };
}

function useRoute() {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

const go = (path: string) => {
  window.location.hash = path;
};

/* --------------------------------- Helpers --------------------------------- */

const DAY = 86_400_000;
const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const isOpen = (r: OpsRequest) => r.status !== 'resolved';
const isOverdue = (r: OpsRequest, now: number) => !!r.due && isOpen(r) && startOfDay(Date.parse(r.due)) < startOfDay(now);
const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const longDate = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function ago(iso: string, now: number) {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

function dueText(r: OpsRequest, now: number) {
  if (!r.due) return '—';
  const days = Math.round((startOfDay(Date.parse(r.due)) - startOfDay(now)) / DAY);
  const when = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : shortDate.format(new Date(r.due));
  return isOverdue(r, now) ? `Overdue · ${shortDate.format(new Date(r.due))}` : when;
}

const STATUS_STYLE: Record<Status, string> = {
  new: 'bg-sky-50 text-sky-700 ring-sky-200',
  in_progress: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  waiting: 'bg-amber-50 text-amber-800 ring-amber-200',
  resolved: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
};
const PRIORITY_STYLE: Record<Priority, string> = {
  urgent: 'text-red-700',
  high: 'text-orange-700',
  normal: 'text-slate-600',
  low: 'text-slate-500',
};
const PRIORITY_DOT: Record<Priority, string> = {
  urgent: 'bg-red-500',
  high: 'bg-orange-500',
  normal: 'bg-slate-400',
  low: 'bg-slate-300',
};

function StatusBadge({ status }: { status: Status }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLE[status]}`}>{label(STATUSES, status)}</span>;
}

function PriorityLabel({ priority }: { priority: Priority }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${PRIORITY_STYLE[priority]}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${PRIORITY_DOT[priority]}`} aria-hidden="true" />
      {label(PRIORITIES, priority)}
    </span>
  );
}

const selectCls =
  'h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 shadow-sm outline-none focus-visible:border-indigo-500 focus-visible:ring-2 focus-visible:ring-indigo-500/30';
const btnPrimary =
  'inline-flex h-9 items-center justify-center gap-2 rounded-md bg-indigo-600 px-3.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2';
const btnGhost =
  'inline-flex h-9 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';

/* ----------------------------------- App ----------------------------------- */

export default function RequestManager() {
  const store = useDemoStore();
  const route = useRoute();
  const [toast, setToast] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  useEffect(() => trackOnce('Demo Opened', { demo: 'request-manager' }), []);

  // Keep relative times fresh.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  // Move focus to the new screen's heading, as a page change would.
  const routeKey = route.name === 'detail' ? `detail:${route.id}` : route.name;
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    headingRef.current?.focus();
  }, [routeKey]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const notify = useCallback((msg: string) => {
    setNow(Date.now());
    setToast(msg);
  }, []);

  const openCount = store.state.requests.filter(isOpen).length;

  let screen: ReactNode;
  // Keyed by the query, so following a link to a different view (a tile, the sidebar) starts from that view's filters.
  if (route.name === 'list') screen = <RequestList key={route.query.toString()} requests={store.state.requests} query={route.query} now={now} headingRef={headingRef} />;
  else if (route.name === 'detail') {
    const r = store.state.requests.find((x) => x.id === route.id);
    screen = r ? (
      <RequestDetail
        request={r}
        now={now}
        headingRef={headingRef}
        onStatus={(s) => {
          store.setStatus(r.id, s);
          notify(`${r.id} is now ${label(STATUSES, s)}`);
        }}
        onPriority={(p) => {
          store.setPriority(r.id, p);
          notify(`${r.id} priority set to ${label(PRIORITIES, p)}`);
        }}
      />
    ) : (
      <NotFound headingRef={headingRef} />
    );
  } else if (route.name === 'new')
    screen = (
      <NewRequestForm
        headingRef={headingRef}
        onCreate={(input) => {
          const id = store.create(input);
          notify(`${id} created`);
          go(`/requests/${id}`);
        }}
      />
    );
  else screen = <Overview requests={store.state.requests} now={now} headingRef={headingRef} />;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-slate-100 text-slate-900 antialiased">
      <DemoBar
        onReset={() => {
          store.reset();
          notify('Demo data restored');
          go('/');
        }}
      />
      <div className="flex flex-1 flex-col md:flex-row">
        <Sidebar route={route} openCount={openCount} />
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          <div className="mx-auto max-w-6xl">{screen}</div>
        </main>
      </div>
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4">
        {toast && <p className="rounded-md bg-slate-900 px-4 py-2.5 text-sm text-white shadow-lg">{toast}</p>}
      </div>
    </div>
  );
}

/* ------------------------------ Praxis demo bar ----------------------------- */

function DemoBar({ onReset }: { onReset: () => void }) {
  return (
    <div className="bg-[#05080e] text-white">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
        <a href="/showcase" className="flex items-center" aria-label="Praxis RPT showcase">
          <img src="/brand/logo.webp" alt="Praxis RPT" width="546" height="128" className="h-5 w-auto" />
        </a>
        <p className="text-xs text-white/70">
          <span className="font-medium text-white">Prototype Sprint demonstration.</span>{' '}
          <span className="hidden sm:inline">Fictional company, synthetic data. Changes stay in this browser.</span>
        </p>
        <div className="ml-auto flex items-center gap-2">
          <a href={ABOUT_HREF} className="rounded-md px-2.5 py-1.5 text-xs text-white/80 transition-colors hover:text-white">
            About this demo
          </a>
          <button type="button" onClick={onReset} className="rounded-md border border-white/20 px-2.5 py-1.5 text-xs text-white/90 transition-colors hover:bg-white/10">
            Reset demo
          </button>
          <a href={IDEA_HREF} className="hidden rounded-md bg-[#2c6bf0] px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#2563eb] sm:inline-block">
            Have a similar idea?
          </a>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------- Sidebar --------------------------------- */

function Sidebar({ route, openCount }: { route: Route; openCount: number }) {
  const active = route.name === 'detail' ? 'list' : route.name;
  const item = (key: string, href: string, text: string, extra?: ReactNode) => (
    <a
      href={href}
      aria-current={active === key ? 'page' : undefined}
      className={`flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
        active === key ? 'bg-indigo-50 font-medium text-indigo-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      <span>{text}</span>
      {extra}
    </a>
  );
  return (
    <aside className="border-b border-slate-200 bg-white md:w-60 md:flex-none md:border-b-0 md:border-r">
      <div className="flex items-center gap-2.5 px-4 pt-4 pb-3 md:px-5 md:pt-6">
        <span className="grid h-8 w-8 place-items-center rounded-md bg-indigo-600 text-sm font-semibold text-white" aria-hidden="true">
          L
        </span>
        <div className="leading-tight">
          <p className="text-sm font-semibold text-slate-900">Operations Requests</p>
          <p className="text-xs text-slate-500">{COMPANY}</p>
        </div>
      </div>
      <nav aria-label="Demo" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:px-3 md:pb-0">
        {item('overview', '#/', 'Overview')}
        {item(
          'list',
          '#/requests',
          'Requests',
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600" aria-label={`${openCount} open`}>
            {openCount}
          </span>,
        )}
        {item('new', '#/new', 'New request')}
      </nav>
      <div className="hidden border-t border-slate-200 px-5 py-4 text-xs text-slate-500 md:mt-6 md:block">
        Signed in as <span className="font-medium text-slate-700">{CURRENT_USER}</span>
        <br />
        Operations manager (demo user)
      </div>
    </aside>
  );
}

/* --------------------------------- Overview -------------------------------- */

function PageHeading({ children, headingRef, sub, actions }: { children: ReactNode; headingRef: React.RefObject<HTMLHeadingElement | null>; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-slate-900 outline-none">
          {children}
        </h1>
        {sub && <p className="mt-1 text-sm text-slate-600">{sub}</p>}
      </div>
      {actions}
    </div>
  );
}

function Overview({ requests, now, headingRef }: { requests: OpsRequest[]; now: number; headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  const [tipHidden, setTipHidden] = useState(false);
  const open = requests.filter(isOpen);
  const overdue = open.filter((r) => isOverdue(r, now));
  const tiles = [
    { label: 'Open requests', value: open.length, href: '#/requests?status=open', note: `${open.filter((r) => r.status === 'new').length} new, not yet picked up` },
    { label: 'In progress', value: open.filter((r) => r.status === 'in_progress').length, href: '#/requests?status=in_progress', note: 'Being worked on now' },
    { label: 'Waiting', value: open.filter((r) => r.status === 'waiting').length, href: '#/requests?status=waiting', note: 'On a vendor, approval or part' },
    { label: 'Overdue', value: overdue.length, href: '#/requests?due=overdue', note: 'Past their due date', alert: overdue.length > 0 },
  ];
  const attention = [...open]
    .filter((r) => r.priority === 'urgent' || r.priority === 'high' || isOverdue(r, now))
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || (a.due ?? '9').localeCompare(b.due ?? '9'))
    .slice(0, 6);
  const byTeam = TEAMS.map((t) => ({ ...t, count: open.filter((r) => r.team === t.id).length }));
  const maxTeam = Math.max(1, ...byTeam.map((t) => t.count));
  const recent = [...requests].sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 5);

  return (
    <>
      <PageHeading headingRef={headingRef} sub={`Internal requests across ${COMPANY}, as of ${shortDate.format(new Date(now))}`} actions={<a href="#/new" className={btnPrimary}>New request</a>}>
        Overview
      </PageHeading>

      {!tipHidden && (
        <div className="mb-6 flex items-start justify-between gap-4 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900">
          <p>
            <span className="font-medium">Try the workflow:</span> open a request and change its status or priority, filter the list, or raise a new request.
            Everything you change stays in this browser; <span className="whitespace-nowrap">Reset demo</span> puts it back.
          </p>
          <button type="button" onClick={() => setTipHidden(true)} className="flex-none text-indigo-700 hover:text-indigo-900" aria-label="Dismiss tip">
            ✕
          </button>
        </div>
      )}

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <li key={t.label}>
            <a href={t.href} className="block rounded-lg border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-indigo-300">
              <p className="text-xs font-medium text-slate-500">{t.label}</p>
              <p className={`mt-1 text-3xl font-semibold tabular-nums ${t.alert ? 'text-red-600' : 'text-slate-900'}`}>{t.value}</p>
              <p className="mt-1 text-xs text-slate-500">{t.note}</p>
            </a>
          </li>
        ))}
      </ul>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="rounded-lg border border-slate-200 bg-white shadow-sm" aria-labelledby="attention-h">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <h2 id="attention-h" className="text-sm font-semibold text-slate-900">Needs attention</h2>
            <a href="#/requests?sort=priority" className="text-xs font-medium text-indigo-600 hover:text-indigo-800">View all</a>
          </div>
          {attention.length === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-500">Nothing urgent or overdue. Nice.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {attention.map((r) => (
                <li key={r.id}>
                  <a href={`#/requests/${r.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                    <PriorityLabel priority={r.priority} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-900">{r.title}</span>
                      <span className="block text-xs text-slate-500">
                        {r.id} · {label(TEAMS, r.team)} · {r.location}
                      </span>
                    </span>
                    <span className={`hidden text-xs sm:block ${isOverdue(r, now) ? 'font-medium text-red-600' : 'text-slate-500'}`}>{dueText(r, now)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="grid grid-cols-1 gap-6">
          <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-labelledby="team-h">
            <h2 id="team-h" className="text-sm font-semibold text-slate-900">Open by team</h2>
            <ul className="mt-3 grid gap-2.5">
              {byTeam.map((t) => (
                <li key={t.id}>
                  <a href={`#/requests?status=open&team=${t.id}`} className="group grid grid-cols-[7.5rem_1fr_1.5rem] items-center gap-3 text-sm">
                    <span className="truncate text-slate-600 group-hover:text-slate-900">{t.label}</span>
                    <span className="h-2 rounded-full bg-slate-100" aria-hidden="true">
                      <span className="block h-2 rounded-full bg-indigo-500" style={{ width: `${(t.count / maxTeam) * 100}%` }} />
                    </span>
                    <span className="text-right tabular-nums text-slate-700">{t.count}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-labelledby="recent-h">
            <h2 id="recent-h" className="text-sm font-semibold text-slate-900">Recently updated</h2>
            <ul className="mt-2 divide-y divide-slate-100">
              {recent.map((r) => (
                <li key={r.id}>
                  <a href={`#/requests/${r.id}`} className="flex items-center justify-between gap-3 py-2 text-sm hover:text-indigo-700">
                    <span className="min-w-0 truncate">{r.title}</span>
                    <span className="flex-none text-xs text-slate-500">{ago(r.updated, now)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}

/* ------------------------------- Request list ------------------------------ */

type Sort = 'updated' | 'priority' | 'due';

function RequestList({ requests, query, now, headingRef }: { requests: OpsRequest[]; query: URLSearchParams; now: number; headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  const [q, setQ] = useState(query.get('q') ?? '');
  const [status, setStatus] = useState(query.get('status') ?? 'open');
  const [priority, setPriority] = useState(query.get('priority') ?? '');
  const [team, setTeam] = useState(query.get('team') ?? '');
  const [due, setDue] = useState(query.get('due') ?? '');
  const [sort, setSort] = useState<Sort>((query.get('sort') as Sort) || 'updated');

  // Keep the filters in the address, so the view can be shared or refreshed.
  useEffect(() => {
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    if (status !== 'open') p.set('status', status);
    if (priority) p.set('priority', priority);
    if (team) p.set('team', team);
    if (due) p.set('due', due);
    if (sort !== 'updated') p.set('sort', sort);
    const qs = p.toString();
    history.replaceState(history.state, '', `#/requests${qs ? `?${qs}` : ''}`);
  }, [q, status, priority, team, due, sort]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return requests
      .filter((r) => (status === 'open' ? isOpen(r) : status === 'all' ? true : r.status === status))
      .filter((r) => !priority || r.priority === priority)
      .filter((r) => !team || r.team === team)
      .filter((r) => due !== 'overdue' || isOverdue(r, now))
      .filter((r) => !term || `${r.id} ${r.title} ${r.requester} ${r.location} ${r.description}`.toLowerCase().includes(term))
      .sort((a, b) =>
        sort === 'priority'
          ? PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.updated.localeCompare(a.updated)
          : sort === 'due'
            ? (a.due ?? '9').localeCompare(b.due ?? '9')
            : b.updated.localeCompare(a.updated),
      );
  }, [requests, q, status, priority, team, due, sort, now]);

  const filtered = q || status !== 'open' || priority || team || due;
  const clear = () => {
    setQ('');
    setStatus('open');
    setPriority('');
    setTeam('');
    setDue('');
  };

  return (
    <>
      <PageHeading headingRef={headingRef} sub={`${rows.length} ${rows.length === 1 ? 'request' : 'requests'}`} actions={<a href="#/new" className={btnPrimary}>New request</a>}>
        Requests
      </PageHeading>

      <div className="mb-4 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]">
        <label className="sr-only" htmlFor="rm-search">Search requests</label>
        <input
          id="rm-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by title, ID, person or place"
          className={`${selectCls} w-full sm:col-span-2 lg:col-span-1`}
        />
        <Select id="rm-status" label="Status" value={status} onChange={setStatus} options={[['open', 'All open'], ...STATUSES.map((s) => [s.id, s.label] as [string, string]), ['all', 'Everything']]} />
        <Select id="rm-priority" label="Priority" value={priority} onChange={setPriority} options={[['', 'Any priority'], ...PRIORITIES.map((p) => [p.id, p.label] as [string, string])]} />
        <Select id="rm-team" label="Team" value={team} onChange={setTeam} options={[['', 'Any team'], ...TEAMS.map((t) => [t.id, t.label] as [string, string])]} />
        <Select id="rm-sort" label="Sort" value={sort} onChange={(v) => setSort(v as Sort)} options={[['updated', 'Last updated'], ['priority', 'Priority'], ['due', 'Due date']]} />
      </div>
      {(filtered || due) && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          {due === 'overdue' && <span className="rounded-full bg-red-50 px-2 py-0.5 font-medium text-red-700 ring-1 ring-inset ring-red-200">Overdue only</span>}
          <button type="button" onClick={clear} className="font-medium text-indigo-600 hover:text-indigo-800">
            Clear filters
          </button>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-900">No requests match.</p>
          <p className="mt-1 text-sm text-slate-500">Try a different search or clear the filters.</p>
        </div>
      ) : (
        <>
          {/* Table from tablet up */}
          <div className="hidden overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm md:block">
            <table className="w-full table-fixed text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">Request</th>
                  <th scope="col" className="hidden w-36 px-4 py-2.5 font-medium lg:table-cell">Team</th>
                  <th scope="col" className="w-28 px-4 py-2.5 font-medium">Priority</th>
                  <th scope="col" className="w-32 px-4 py-2.5 font-medium">Status</th>
                  <th scope="col" className="w-36 px-4 py-2.5 font-medium">Due</th>
                  <th scope="col" className="w-24 px-4 py-2.5 font-medium">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id} className="cursor-pointer hover:bg-slate-50" onClick={() => go(`/requests/${r.id}`)}>
                    <td className="px-4 py-3">
                      <a href={`#/requests/${r.id}`} className="block truncate font-medium text-slate-900 hover:text-indigo-700" onClick={(e) => e.stopPropagation()}>
                        {r.title}
                      </a>
                      <span className="block truncate text-xs text-slate-500">
                        {r.id} · {r.location}
                      </span>
                    </td>
                    <td className="hidden truncate px-4 py-3 text-slate-600 lg:table-cell">{label(TEAMS, r.team)}</td>
                    <td className="whitespace-nowrap px-4 py-3"><PriorityLabel priority={r.priority} /></td>
                    <td className="whitespace-nowrap px-4 py-3"><StatusBadge status={r.status} /></td>
                    <td className={`whitespace-nowrap px-4 py-3 text-xs ${isOverdue(r, now) ? 'font-medium text-red-600' : 'text-slate-600'}`}>{dueText(r, now)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">{ago(r.updated, now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Cards on phones */}
          <ul className="grid gap-2 md:hidden">
            {rows.map((r) => (
              <li key={r.id}>
                <a href={`#/requests/${r.id}`} className="block rounded-lg border border-slate-200 bg-white p-3.5 shadow-sm">
                  <span className="flex items-start justify-between gap-3">
                    <span className="text-sm font-medium text-slate-900">{r.title}</span>
                    <StatusBadge status={r.status} />
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span>{r.id}</span>
                    <PriorityLabel priority={r.priority} />
                    <span>{label(TEAMS, r.team)}</span>
                    <span className={isOverdue(r, now) ? 'font-medium text-red-600' : ''}>{dueText(r, now)}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function Select({ id, label: text, value, onChange, options }: { id: string; label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <>
      <label className="sr-only" htmlFor={id}>{text}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`${selectCls} w-full`}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>{l}</option>
        ))}
      </select>
    </>
  );
}

/* ------------------------------ Request detail ----------------------------- */

function RequestDetail({
  request: r,
  now,
  headingRef,
  onStatus,
  onPriority,
}: {
  request: OpsRequest;
  now: number;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onStatus: (s: Status) => void;
  onPriority: (p: Priority) => void;
}) {
  const details: [string, ReactNode][] = [
    ['Team', label(TEAMS, r.team)],
    ['Assigned to', r.assignee ?? <span className="text-slate-400">Not assigned yet</span>],
    ['Requested by', r.requester],
    ['Location', r.location],
    ['Created', longDate.format(new Date(r.created))],
    ['Due', <span className={isOverdue(r, now) ? 'font-medium text-red-600' : ''}>{r.due ? `${dueText(r, now)}${isOverdue(r, now) ? '' : ` (${shortDate.format(new Date(r.due))})`}` : 'No due date'}</span>],
  ];
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-500">
        <a href="#/requests" className="hover:text-slate-900">Requests</a> <span aria-hidden="true">/</span> <span className="text-slate-700">{r.id}</span>
      </nav>
      <PageHeading headingRef={headingRef} sub={<>Raised by {r.requester} · updated {ago(r.updated, now)}</>}>
        {r.title}
      </PageHeading>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid grid-cols-1 gap-6">
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="desc-h">
            <h2 id="desc-h" className="text-sm font-semibold text-slate-900">Description</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">{r.description}</p>
          </section>
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="act-h">
            <h2 id="act-h" className="text-sm font-semibold text-slate-900">Activity</h2>
            <ol className="mt-3 grid gap-3">
              {[...r.activity].reverse().map((a, i) => (
                <li key={`${a.at}-${i}`} className="flex gap-3 text-sm">
                  <span className="mt-1.5 h-2 w-2 flex-none rounded-full bg-slate-300" aria-hidden="true" />
                  <span>
                    <span className="font-medium text-slate-900">{a.who}</span> <span className="text-slate-600">{a.text.charAt(0).toLowerCase() + a.text.slice(1)}</span>
                    <span className="block text-xs text-slate-500">{longDate.format(new Date(a.at))}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="grid content-start gap-6">
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="upd-h">
            <h2 id="upd-h" className="text-sm font-semibold text-slate-900">Update</h2>
            <div className="mt-3 grid gap-3">
              <label className="grid gap-1.5 text-xs font-medium text-slate-600">
                Status
                <select className={selectCls} value={r.status} onChange={(e) => onStatus(e.target.value as Status)}>
                  {STATUSES.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-xs font-medium text-slate-600">
                Priority
                <select className={selectCls} value={r.priority} onChange={(e) => onPriority(e.target.value as Priority)}>
                  {PRIORITIES.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-4 flex items-center gap-2"><StatusBadge status={r.status} /><PriorityLabel priority={r.priority} /></div>
          </section>
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm" aria-label="Details">
            <dl className="grid gap-3 text-sm">
              {details.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[6.5rem_1fr] gap-2">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="text-slate-900">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        </aside>
      </div>
    </>
  );
}

function NotFound({ headingRef }: { headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  return (
    <>
      <PageHeading headingRef={headingRef}>Request not found</PageHeading>
      <p className="text-sm text-slate-600">
        It may have been created before the demo was reset. <a href="#/requests" className="font-medium text-indigo-600 hover:text-indigo-800">Back to requests</a>
      </p>
    </>
  );
}

/* -------------------------------- New request ------------------------------ */

function NewRequestForm({ headingRef, onCreate }: { headingRef: React.RefObject<HTMLHeadingElement | null>; onCreate: (input: NewRequest) => void }) {
  const [v, setV] = useState({ title: '', team: '' as Team | '', location: '', priority: 'normal' as Priority, due: '', description: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof typeof v, value: string) => setV((s) => ({ ...s, [k]: value }));

  const submit = (e: { preventDefault(): void }) => {
    e.preventDefault();
    const err: Record<string, string> = {};
    if (v.title.trim().length < 4) err.title = 'Give the request a short title.';
    if (!v.team) err.team = 'Choose the team that should handle it.';
    if (!v.location) err.location = 'Choose where it is.';
    if (v.description.trim().length < 10) err.description = 'Describe what is needed in a sentence or two.';
    setErrors(err);
    if (Object.keys(err).length) {
      document.getElementById(`rm-new-${Object.keys(err)[0]}`)?.focus();
      return;
    }
    onCreate({
      title: v.title.trim().slice(0, 120),
      description: v.description.trim().slice(0, 2000),
      team: v.team as Team,
      location: v.location,
      priority: v.priority,
      due: v.due ? new Date(`${v.due}T17:00:00`).toISOString() : null,
    });
  };

  const field = (k: string) => ({
    id: `rm-new-${k}`,
    'aria-invalid': errors[k] ? true : undefined,
    'aria-describedby': errors[k] ? `rm-new-${k}-err` : undefined,
  });
  const Err = ({ k }: { k: string }) => (errors[k] ? <p id={`rm-new-${k}-err`} className="text-xs text-red-600">{errors[k]}</p> : null);
  const inputCls = `${selectCls} w-full aria-[invalid=true]:border-red-500`;

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-3 text-sm text-slate-500">
        <a href="#/requests" className="hover:text-slate-900">Requests</a> <span aria-hidden="true">/</span> <span className="text-slate-700">New</span>
      </nav>
      <PageHeading headingRef={headingRef} sub={`Raised as ${CURRENT_USER}. It goes to the team you choose.`}>
        New request
      </PageHeading>
      <form onSubmit={submit} noValidate className="max-w-2xl rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="grid gap-5">
          <div className="grid gap-1.5">
            <label htmlFor="rm-new-title" className="text-sm font-medium text-slate-700">Title</label>
            <input {...field('title')} className={inputCls} maxLength={120} value={v.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Conveyor belt slipping on line 3" />
            <Err k="title" />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <label htmlFor="rm-new-team" className="text-sm font-medium text-slate-700">Team</label>
              <select {...field('team')} className={inputCls} value={v.team} onChange={(e) => set('team', e.target.value)}>
                <option value="">Choose a team…</option>
                {TEAMS.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
              <Err k="team" />
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="rm-new-location" className="text-sm font-medium text-slate-700">Location</label>
              <select {...field('location')} className={inputCls} value={v.location} onChange={(e) => set('location', e.target.value)}>
                <option value="">Choose a location…</option>
                {LOCATIONS.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
              <Err k="location" />
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="rm-new-priority" className="text-sm font-medium text-slate-700">Priority</label>
              <select {...field('priority')} className={inputCls} value={v.priority} onChange={(e) => set('priority', e.target.value)}>
                {PRIORITIES.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="rm-new-due" className="text-sm font-medium text-slate-700">
                Due date <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input {...field('due')} type="date" className={inputCls} value={v.due} onChange={(e) => set('due', e.target.value)} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="rm-new-description" className="text-sm font-medium text-slate-700">Description</label>
            <textarea
              {...field('description')}
              rows={5}
              maxLength={2000}
              className={`${inputCls} h-auto py-2`}
              value={v.description}
              onChange={(e) => set('description', e.target.value)}
              placeholder="What is needed, and anything the team should know."
            />
            <Err k="description" />
          </div>
          <p className="text-xs text-slate-500">Demo only: this stays in your browser and is not sent anywhere. Please don&apos;t enter real personal information.</p>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className={btnPrimary}>Create request</button>
            <a href="#/requests" className={btnGhost}>Cancel</a>
          </div>
        </div>
      </form>
    </>
  );
}
