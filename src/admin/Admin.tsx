import { useEffect, useMemo, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query, updateDoc } from 'firebase/firestore';
import { firebase, firebaseConfigured } from '../lib/firebase';
import Inbox, { FILTERS } from './Inbox';
import Pipeline from './Pipeline';
import Calendar from './Calendar';
import Clients from './Clients';
import { isDue, type AdminProfile, type Inquiry } from './shared';

/**
 * The private admin (/admin): a small CRM for inquiries. Google sign-in;
 * access requires an admins/{email} document. Four views share one live
 * feed of inquiries: Inbox (list and detail), Clients (one page per person),
 * Pipeline (board) and Calendar.
 * firestore.rules limits what can be written; emails go through the
 * sendLeadEmail function.
 */

type View = 'inbox' | 'clients' | 'pipeline' | 'calendar';
const VIEWS: { id: View; label: string }[] = [
  { id: 'inbox', label: 'Inbox' },
  { id: 'clients', label: 'Clients' },
  { id: 'pipeline', label: 'Pipeline' },
  { id: 'calendar', label: 'Calendar' },
];

export default function Admin({ projectNames }: { projectNames: Record<string, string> }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [access, setAccess] = useState<'checking' | 'yes' | 'no'>('checking');
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!firebaseConfigured) return;
    return onAuthStateChanged(firebase().auth, (u) => {
      setUser(u);
      setAccess('checking');
      if (!u?.email) return;
      const email = u.email.toLowerCase();
      getDoc(doc(firebase().db, 'admins', email))
        .then((snap) => {
          setAccess(snap.exists() ? 'yes' : 'no');
          const data = snap.data() ?? {};
          setProfile({ email, notify: data.notify === true, displayName: typeof data.displayName === 'string' ? data.displayName : '' });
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
  if (access === 'checking' || (access === 'yes' && !profile)) return <Centered title="Checking access…" />;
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
  return <Workspace user={user} profile={profile!} setProfile={setProfile} projectNames={projectNames} />;
}

function Workspace({
  user,
  profile,
  setProfile,
  projectNames,
}: {
  user: User;
  profile: AdminProfile;
  setProfile: (p: AdminProfile) => void;
  projectNames: Record<string, string>;
}) {
  const params = new URLSearchParams(window.location.search);
  const [view, setView] = useState<View>(() => (VIEWS.some((v) => v.id === params.get('view')) ? (params.get('view') as View) : 'inbox'));
  const [selected, setSelected] = useState<string | null>(() => params.get('i'));
  const [person, setPerson] = useState<string | null>(() => params.get('p'));
  const [filter, setFilter] = useState(() => (FILTERS.some((f) => f.id === params.get('filter')) ? params.get('filter')! : 'open'));
  const [items, setItems] = useState<Inquiry[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    const q = query(collection(firebase().db, 'inquiries'), orderBy('createdAt', 'desc'), limit(500));
    return onSnapshot(
      q,
      (snap) => setItems(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Inquiry, 'id'>) }))),
      () => setLoadError(true),
    );
  }, []);

  // Keep the view, filter and selection in the address bar, so they survive a reload and can be linked to.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('view', view);
    if (view === 'inbox') url.searchParams.set('filter', filter);
    else url.searchParams.delete('filter');
    if (view === 'inbox' && selected) url.searchParams.set('i', selected);
    else url.searchParams.delete('i');
    if (view === 'clients' && person) url.searchParams.set('p', person);
    else url.searchParams.delete('p');
    window.history.replaceState(null, '', url);
  }, [view, filter, selected, person]);

  // A link straight to an inquiry (from an alert email) should show it even if the filter would hide it.
  useEffect(() => {
    if (!items || !selected) return;
    const item = items.find((i) => i.id === selected);
    const f = FILTERS.find((x) => x.id === filter);
    if (item && f && !f.test(item)) setFilter('all');
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  const due = useMemo(() => (items ?? []).filter(isDue).length, [items]);

  const open = (id: string) => {
    const item = items?.find((i) => i.id === id);
    const f = FILTERS.find((x) => x.id === filter);
    if (item && f && !f.test(item)) setFilter('all');
    setSelected(id);
    setView('inbox');
  };

  const updateProfile = (p: Partial<AdminProfile>) => setProfile({ ...profile, ...p });
  const toggleNotify = async () => {
    const next = !profile.notify;
    updateProfile({ notify: next });
    try {
      await updateDoc(doc(firebase().db, 'admins', profile.email), { notify: next });
    } catch {
      updateProfile({ notify: !next });
    }
  };

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line px-4 py-2.5 sm:px-6">
        <a href="/" className="font-display text-lg text-white">
          Praxis RPT
        </a>
        <nav className="flex gap-1" aria-label="Views">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-current={view === v.id ? 'page' : undefined}
              onClick={() => setView(v.id)}
              className={`relative rounded-lg px-3 py-1.5 text-sm transition-colors ${view === v.id ? 'bg-white/10 text-white' : 'text-muted hover:text-white'}`}
            >
              {v.label}
              {v.id === 'inbox' && due > 0 && (
                <span className="num ml-1.5 rounded-full bg-amber-400/90 px-1.5 text-[0.65rem] font-semibold text-ink" aria-label={`${due} follow-ups due`}>
                  {due}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <label className="flex cursor-pointer items-center gap-2 text-muted">
            <input type="checkbox" className="h-4 w-4 accent-[#3b7bff]" checked={profile.notify} onChange={toggleNotify} />
            Also email me new inquiries
          </label>
          <span className="hidden text-muted-2 lg:inline">{user.email}</span>
          <button type="button" className="link-quiet" onClick={() => signOut(firebase().auth)}>
            Sign out
          </button>
        </div>
      </header>
      {view === 'inbox' && (
        <Inbox
          items={items}
          loadError={loadError}
          selected={selected}
          setSelected={setSelected}
          filter={filter}
          setFilter={setFilter}
          user={user}
          profile={profile}
          onProfile={updateProfile}
          projectNames={projectNames}
        />
      )}
      {view === 'clients' && <Clients items={items} selected={person} setSelected={setPerson} profile={profile} onProfile={updateProfile} onOpen={open} />}
      {view === 'pipeline' && <Pipeline items={items} by={user.email ?? ''} onOpen={open} />}
      {view === 'calendar' && <Calendar items={items} onOpen={open} />}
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
        const token = JSON.stringify({ sub: email, email, email_verified: true, name: 'Test Admin' });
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
