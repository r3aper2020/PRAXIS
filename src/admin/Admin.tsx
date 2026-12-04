import { useEffect, useMemo, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { firebase, firebaseConfigured } from '../lib/firebase';
import { useCaseLabels } from '../data/useCases';

/**
 * The private inquiries admin (/admin). Google sign-in; access requires an
 * admins/{email} document. Everything shown comes live from Firestore, and
 * every write is limited by firestore.rules to the status, notes and deletion.
 */

const STATUSES = [
  { id: 'new', label: 'New', tone: 'bg-accent-strong text-white' },
  { id: 'contacted', label: 'Contacted', tone: 'bg-sky-400/15 text-sky-200' },
  { id: 'call-booked', label: 'Call booked', tone: 'bg-violet-400/15 text-violet-200' },
  { id: 'scoping', label: 'Scoping', tone: 'bg-amber-400/15 text-amber-200' },
  { id: 'won', label: 'Won', tone: 'bg-emerald-400/15 text-emerald-200' },
  { id: 'lost', label: 'Lost', tone: 'bg-white/10 text-muted' },
  { id: 'archived', label: 'Archived', tone: 'bg-white/5 text-muted-2' },
] as const;
type StatusId = (typeof STATUSES)[number]['id'];
const statusOf = (id: string) => STATUSES.find((s) => s.id === id) ?? STATUSES[0];
const OPEN: StatusId[] = ['new', 'contacted', 'call-booked', 'scoping'];

const FILTERS: { id: string; label: string; test: (s: StatusId) => boolean }[] = [
  { id: 'open', label: 'Open', test: (s) => OPEN.includes(s) },
  { id: 'new', label: 'New', test: (s) => s === 'new' },
  { id: 'call-booked', label: 'Call booked', test: (s) => s === 'call-booked' },
  { id: 'won', label: 'Won', test: (s) => s === 'won' },
  { id: 'lost', label: 'Lost', test: (s) => s === 'lost' },
  { id: 'archived', label: 'Archived', test: (s) => s === 'archived' },
  { id: 'all', label: 'All', test: () => true },
];

const INTERESTS: Record<string, string> = {
  sprint: 'Prototype Sprint',
  partner: 'Innovation Partner',
  lab: 'Innovation Lab',
  embedded: 'Embedded Innovation',
  walkthrough: 'A prototype walkthrough',
};

interface Booking {
  uid: string;
  status: 'booked' | 'cancelled';
  startTime: Timestamp | null;
  endTime: Timestamp | null;
  timeZone: string | null;
  meetingUrl: string | null;
}
interface Inquiry {
  id: string;
  intent: 'idea' | 'call';
  name: string;
  email: string;
  company: string;
  message: string;
  source: { channel?: string; project?: string; useCase?: string; interest?: string };
  status: StatusId;
  booking: Booking | null;
  createdAt: Timestamp | null;
  emails?: { confirmation?: boolean; alert?: boolean };
}
interface Activity {
  id: string;
  type: 'created' | 'status' | 'booking' | 'note';
  text: string;
  by: string;
  at: Timestamp | null;
  startTime?: Timestamp | null;
  reason?: string;
}

const dateTime = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const fmt = (t: Timestamp | null | undefined) => (t ? dateTime.format(t.toDate()) : '');
function ago(t: Timestamp | null | undefined): string {
  if (!t) return 'just now';
  const mins = Math.round((Date.now() - t.toMillis()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days < 7 ? `${days}d ago` : shortDate.format(t.toDate());
}

/* ---------------------------------------------------------------- Shell */

export default function Admin({ projectNames }: { projectNames: Record<string, string> }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [access, setAccess] = useState<'checking' | 'yes' | 'no'>('checking');
  const [notify, setNotify] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!firebaseConfigured) return;
    return onAuthStateChanged(firebase().auth, (u) => {
      setUser(u);
      setAccess('checking');
      if (!u?.email) return;
      getDoc(doc(firebase().db, 'admins', u.email.toLowerCase()))
        .then((snap) => {
          setAccess(snap.exists() ? 'yes' : 'no');
          setNotify(snap.data()?.notify === true);
        })
        .catch(() => setAccess('no'));
    });
  }, []);

  if (!firebaseConfigured) {
    return (
      <Centered title="Admin is not configured">
        <p className="text-muted">Set the PUBLIC_FIREBASE_* values in .env and rebuild. See README.md.</p>
      </Centered>
    );
  }
  if (user === undefined) return <Centered title="Loading…" />;

  if (!user) {
    return (
      <Centered title="Praxis RPT inquiries">
        <p className="text-muted">Sign in with an approved Google account.</p>
        {error && <p className="mt-4 text-sm text-red-300" role="alert">{error}</p>}
        <button
          type="button"
          className="btn btn-primary mt-6"
          onClick={() => {
            setError(null);
            signInWithPopup(firebase().auth, new GoogleAuthProvider()).catch((e: { code?: string }) => {
              if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') setError('Sign-in did not complete. Please try again.');
            });
          }}
        >
          Sign in with Google
        </button>
        {import.meta.env.PUBLIC_FIREBASE_EMULATORS === 'true' && <EmulatorSignIn />}
      </Centered>
    );
  }
  if (access === 'checking') return <Centered title="Checking access…" />;
  if (access === 'no') {
    return (
      <Centered title="No access">
        <p className="text-muted">
          {user.email} is not on the admin list. Ask an owner to add it in the Firebase console (Firestore, collection <code>admins</code>).
        </p>
        <button type="button" className="btn btn-ghost mt-6" onClick={() => signOut(firebase().auth)}>
          Sign out
        </button>
      </Centered>
    );
  }

  const toggleNotify = async () => {
    const next = !notify;
    setNotify(next);
    try {
      await updateDoc(doc(firebase().db, 'admins', user.email!.toLowerCase()), { notify: next });
    } catch {
      setNotify(!next);
    }
  };

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line px-4 py-3 sm:px-6">
        <a href="/" className="font-display text-lg text-white">
          Praxis RPT <span className="text-muted-2">· Inquiries</span>
        </a>
        <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <label className="flex cursor-pointer items-center gap-2 text-muted">
            <input type="checkbox" className="h-4 w-4 accent-[#3b7bff]" checked={notify} onChange={toggleNotify} />
            Also email me new inquiries
          </label>
          <span className="text-muted-2">{user.email}</span>
          <button type="button" className="link-quiet" onClick={() => signOut(firebase().auth)}>
            Sign out
          </button>
        </div>
      </header>
      <Inbox user={user} projectNames={projectNames} />
    </div>
  );
}

/** Local emulator builds only (removed from real builds): sign in as any test address without a popup. */
function EmulatorSignIn() {
  const [email, setEmail] = useState('admin@example.test');
  return (
    <form
      className="mt-6 border-t border-line pt-4 text-left"
      onSubmit={(e) => {
        e.preventDefault();
        const token = JSON.stringify({ sub: email, email, email_verified: true });
        signInWithCredential(firebase().auth, GoogleAuthProvider.credential(token));
      }}
    >
      <label htmlFor="emu-email" className="text-xs text-muted-2">Emulator test sign-in</label>
      <div className="mt-1 flex gap-2">
        <input id="emu-email" className="input h-9" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button type="submit" className="btn btn-ghost btn-sm">Sign in</button>
      </div>
    </form>
  );
}

function Centered({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="card w-full max-w-md p-8 text-center">
        <h1 className="text-2xl">{title}</h1>
        {children && <div className="mt-3">{children}</div>}
      </div>
    </main>
  );
}

/* ---------------------------------------------------------------- Inbox */

function Inbox({ user, projectNames }: { user: User; projectNames: Record<string, string> }) {
  const [items, setItems] = useState<Inquiry[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilter] = useState('open');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(() => new URLSearchParams(window.location.search).get('i'));

  useEffect(() => {
    const q = query(collection(firebase().db, 'inquiries'), orderBy('createdAt', 'desc'), limit(500));
    return onSnapshot(
      q,
      (snap) => setItems(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Inquiry, 'id'>) }))),
      () => setLoadError(true),
    );
  }, []);

  // Keep the selection in the address bar, so an inquiry can be linked to.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (selected) url.searchParams.set('i', selected);
    else url.searchParams.delete('i');
    window.history.replaceState(null, '', url);
  }, [selected]);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, (items ?? []).filter((i) => f.test(i.status)).length])), [items]);
  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter) ?? FILTERS[0];
    const term = search.trim().toLowerCase();
    return (items ?? []).filter(
      (i) => f.test(i.status) && (!term || [i.name, i.email, i.company, i.message].some((v) => (v ?? '').toLowerCase().includes(term))),
    );
  }, [items, filter, search]);
  const current = items?.find((i) => i.id === selected) ?? null;

  if (loadError) return <p className="p-6 text-red-300" role="alert">Could not load inquiries. Check that this account is an admin, then reload.</p>;

  return (
    <div className="flex min-h-0 flex-1">
      <section className={`flex min-h-0 w-full flex-col border-r border-line md:w-[24rem] md:flex-none ${current ? 'hidden md:flex' : 'flex'}`} aria-label="Inquiries">
        <div className="border-b border-line p-3">
          <input className="input" type="search" placeholder="Search name, email, company or message" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search inquiries" />
          <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by status">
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
          {items !== null && shown.length === 0 && <li className="p-4 text-sm text-muted">Nothing here.</li>}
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
                <span className="mt-1.5 flex items-center gap-1.5">
                  <Pill className="bg-white/[0.06] text-muted">{i.intent === 'call' ? 'Call' : 'Idea'}</Pill>
                  <Pill className={statusOf(i.status).tone}>{statusOf(i.status).label}</Pill>
                  {i.booking?.status === 'booked' && i.booking.startTime && <span className="truncate text-xs text-violet-200/80">{fmt(i.booking.startTime)}</span>}
                </span>
                {i.message && <span className="mt-1.5 line-clamp-2 block text-xs text-muted-2">{i.message}</span>}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className={`min-h-0 flex-1 overflow-y-auto ${current ? 'block' : 'hidden md:block'}`} aria-label="Inquiry details">
        {current ? (
          <Detail key={current.id} inquiry={current} user={user} projectNames={projectNames} onBack={() => setSelected(null)} onDeleted={() => setSelected(null)} />
        ) : (
          <p className="p-8 text-muted">{items?.length ? 'Select an inquiry.' : items ? 'No inquiries yet. New ones appear here as soon as they are sent.' : ''}</p>
        )}
      </section>
    </div>
  );
}

function Pill({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className={`inline-flex flex-none items-center rounded-full px-2 py-0.5 text-[0.7rem] font-medium ${className}`}>{children}</span>;
}

/* --------------------------------------------------------------- Detail */

function Detail({
  inquiry: i,
  user,
  projectNames,
  onBack,
  onDeleted,
}: {
  inquiry: Inquiry;
  user: User;
  projectNames: Record<string, string>;
  onBack: () => void;
  onDeleted: () => void;
}) {
  const [timeline, setTimeline] = useState<Activity[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ref = doc(firebase().db, 'inquiries', i.id);

  useEffect(() => {
    const q = query(collection(ref, 'activity'), orderBy('at', 'desc'));
    return onSnapshot(q, (snap) => setTimeline(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Activity, 'id'>) }))));
  }, [i.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (work: () => Promise<unknown>, message: string) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
      return true;
    } catch {
      setProblem(message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const setStatus = (status: StatusId) =>
    run(async () => {
      const batch = writeBatch(firebase().db);
      batch.update(ref, { status, updatedAt: serverTimestamp() });
      batch.set(doc(collection(ref, 'activity')), { type: 'status', text: `Status changed to ${statusOf(status).label}`, by: user.email, at: serverTimestamp(), status });
      await batch.commit();
    }, 'Could not change the status.');

  const addNote = async () => {
    const text = note.trim();
    if (!text) return;
    if (await run(() => addDoc(collection(ref, 'activity'), { type: 'note', text, by: user.email, at: serverTimestamp() }), 'Could not save the note.')) setNote('');
  };

  const remove = async () => {
    if (!window.confirm(`Permanently delete the inquiry from ${i.name}, with its notes and history? This cannot be undone.`)) return;
    const ok = await run(async () => {
      const batch = writeBatch(firebase().db);
      (await getDocs(collection(ref, 'activity'))).forEach((d) => batch.delete(d.ref));
      batch.delete(ref);
      await batch.commit();
    }, 'Could not delete the inquiry.');
    if (ok) onDeleted();
  };

  const first = i.name.split(/\s+/)[0];
  const replySubject = i.intent === 'call' ? 'Your discovery call with Praxis RPT' : 'Your idea';
  const replyBody = `Hi ${first},\n\n`;
  const sourceRows: [string, string][] = [
    ['Came in through', i.source?.channel === 'cal.com' ? 'Cal.com booking link' : 'Website contact form'],
    ['Showcase project', i.source?.project ? (projectNames[i.source.project] ?? i.source.project) : ''],
    ['Use case', i.source?.useCase ? (useCaseLabels[i.source.useCase] ?? i.source.useCase) : ''],
    ['Interested in', i.source?.interest ? (INTERESTS[i.source.interest] ?? i.source.interest) : ''],
  ];

  return (
    <article className="mx-auto max-w-3xl p-5 sm:p-8">
      <button type="button" className="link-quiet mb-4 text-sm md:hidden" onClick={onBack}>
        ← All inquiries
      </button>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="label">{i.intent === 'call' ? 'Discovery call request' : 'Idea'}</p>
          <h1 className="mt-2 text-2xl sm:text-3xl">{i.name}</h1>
          <p className="mt-1 text-muted">
            {i.company && <span className="text-white/85">{i.company} · </span>}
            <a className="link" href={`mailto:${i.email}`}>{i.email}</a>
          </p>
          <p className="mt-1 text-xs text-muted-2">
            Received {fmt(i.createdAt) || 'just now'}
            {i.emails && ` · confirmation ${i.emails.confirmation ? 'sent' : 'not sent'}`}
          </p>
        </div>
        <a className="btn btn-primary btn-sm" href={`mailto:${i.email}?subject=${encodeURIComponent(replySubject)}&body=${encodeURIComponent(replyBody)}`}>
          Reply by email
        </a>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <label htmlFor="status" className="text-sm text-muted">Status</label>
        <select
          id="status"
          className="input h-9 w-auto py-0"
          value={i.status}
          disabled={busy}
          onChange={(e) => setStatus(e.target.value as StatusId)}
        >
          {STATUSES.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
      </div>

      {i.booking && (
        <div className={`mt-6 rounded-xl border p-4 ${i.booking.status === 'booked' ? 'border-violet-400/30 bg-violet-400/[0.06]' : 'border-line'}`}>
          <p className="label-muted">{i.booking.status === 'booked' ? 'Discovery call booked' : 'Discovery call canceled'}</p>
          <p className={`mt-1 text-lg ${i.booking.status === 'cancelled' ? 'text-muted line-through' : 'text-white'}`}>{fmt(i.booking.startTime) || 'Time not given'}</p>
          {i.booking.timeZone && <p className="text-xs text-muted-2">Their time zone: {i.booking.timeZone}</p>}
          <p className="mt-2 flex flex-wrap gap-x-4 text-sm">
            {i.booking.meetingUrl && i.booking.status === 'booked' && (
              <a className="link" href={i.booking.meetingUrl} target="_blank" rel="noopener">Join link</a>
            )}
            <a className="link" href={`https://app.cal.com/booking/${encodeURIComponent(i.booking.uid)}`} target="_blank" rel="noopener">Open in Cal.com</a>
          </p>
        </div>
      )}

      <section className="mt-6">
        <h2 className="label-muted">{i.intent === 'call' ? 'What they want to discuss' : 'Their idea'}</h2>
        <div className="card mt-2 whitespace-pre-wrap p-4 text-white/90">{i.message || <span className="text-muted">Nothing added.</span>}</div>
      </section>

      <dl className="mt-6 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-[max-content_1fr]">
        {sourceRows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-2">{k}</dt>
            <dd className="text-white/85">{v}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-8 border-t border-line pt-6">
        <h2 className="label-muted">Notes and history</h2>
        <div className="mt-3">
          <label htmlFor="note" className="sr-only">Add a private note</label>
          <textarea
            id="note"
            className="input min-h-[5rem]"
            rows={3}
            maxLength={5000}
            placeholder="Add a private note (only admins see this)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) addNote();
            }}
          />
          <button type="button" className="btn btn-ghost btn-sm mt-2" onClick={addNote} disabled={busy || !note.trim()}>
            Add note
          </button>
        </div>
        {problem && <p className="mt-3 text-sm text-red-300" role="alert">{problem}</p>}
        <ol className="mt-5 grid gap-3">
          {timeline.map((a) => (
            <li key={a.id} className={`rounded-lg p-3 text-sm ${a.type === 'note' ? 'card' : 'border border-transparent'}`}>
              <p className={a.type === 'note' ? 'whitespace-pre-wrap text-white/90' : 'text-muted'}>
                {a.text}
                {a.type === 'booking' && a.startTime ? ` for ${fmt(a.startTime)}` : ''}
                {a.reason ? ` (${a.reason})` : ''}
              </p>
              <p className="mt-1 text-xs text-muted-2">
                {a.by} · {fmt(a.at) || 'just now'}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <div className="mt-10 border-t border-line pt-6">
        <button type="button" className="text-sm text-red-300/80 hover:text-red-200" onClick={remove} disabled={busy}>
          Delete this inquiry permanently
        </button>
        <p className="mt-1 text-xs text-muted-2">For deletion requests. To close it, set the status to Archived instead.</p>
      </div>
    </article>
  );
}
