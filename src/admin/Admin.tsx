import { useEffect, useMemo, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query, updateDoc } from 'firebase/firestore';
import { firebase, firebaseConfigured } from '../lib/firebase';
import Pipeline from './Pipeline';
import Calendar from './Calendar';
import Clients, { PEOPLE_FILTERS, TABS, type Tab } from './Clients';
import { isDue, type AdminProfile, type Inquiry } from './shared';

/**
 * The private admin (/admin): a small CRM for inquiries. Google sign-in;
 * access requires an admins/{email} document. Three views share one live
 * feed of inquiries: Clients (the home: one tabbed page per person), Pipeline
 * (board) and Calendar. Clicking anything opens that person's page.
 * firestore.rules limits what can be written; emails go through the
 * sendLeadEmail function.
 */

type View = 'clients' | 'pipeline' | 'calendar';
const VIEWS: { id: View; label: string }[] = [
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
      <Centered title="Admin sign-in">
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
  const [view, setView] = useState<View>(() => (VIEWS.some((v) => v.id === params.get('view')) ? (params.get('view') as View) : 'clients'));
  const [person, setPerson] = useState<string | null>(() => params.get('p'));
  const [inquiryId, setInquiryId] = useState<string | null>(() => params.get('i'));
  const [tab, setTab] = useState<Tab>(() => (TABS.includes(params.get('t') as Tab) ? (params.get('t') as Tab) : 'overview'));
  // Older links (?filter=due from the reminder email) map onto "Needs attention".
  const [filter, setFilter] = useState(() => {
    const f = params.get('f') ?? params.get('filter');
    return f === 'due' ? 'attention' : PEOPLE_FILTERS.some((x) => x.id === f) ? f! : 'all';
  });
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

  // A link to an inquiry (?i=..., e.g. "Open in admin" in alert emails) opens that person's page.
  useEffect(() => {
    if (!items || person || !inquiryId) return;
    const hit = items.find((i) => i.id === inquiryId);
    if (hit) {
      setPerson(hit.email.trim().toLowerCase());
      setView('clients');
    }
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep where you are in the address bar, so it survives a reload and can be linked to.
  useEffect(() => {
    const url = new URL(window.location.href);
    for (const k of ['view', 'p', 'i', 't', 'f', 'filter']) url.searchParams.delete(k);
    url.searchParams.set('view', view);
    if (view === 'clients') {
      if (filter !== 'all') url.searchParams.set('f', filter);
      if (person) {
        url.searchParams.set('p', person);
        if (inquiryId) url.searchParams.set('i', inquiryId);
        if (tab !== 'overview') url.searchParams.set('t', tab);
      }
    }
    window.history.replaceState(null, '', url);
  }, [view, filter, person, inquiryId, tab]);

  const attention = useMemo(() => (items ?? []).filter((i) => i.status === 'new' || isDue(i)).length, [items]);

  /** Opens the person who sent this inquiry, on that request. */
  const open = (id: string) => {
    const hit = items?.find((i) => i.id === id);
    if (!hit) return;
    setPerson(hit.email.trim().toLowerCase());
    setInquiryId(id);
    setTab('overview');
    setView('clients');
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
        <a href="/" className="flex items-center gap-3" aria-label="Praxis RPT website">
          <img
            src="/brand/logo-342.webp"
            srcSet="/brand/logo-342.webp 342w, /brand/logo.webp 546w"
            sizes="128px"
            alt="Praxis RPT"
            width={546}
            height={128}
            className="block h-7 w-auto select-none"
          />
          <span className="hidden border-l border-line-strong pl-3 text-xs uppercase tracking-[0.14em] text-muted sm:inline">Admin</span>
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
              {v.id === 'clients' && attention > 0 && (
                <span className="num ml-1.5 rounded-full bg-amber-400/90 px-1.5 text-[0.65rem] font-semibold text-ink" aria-label={`${attention} need attention`}>
                  {attention}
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
      {loadError && <p className="p-6 text-red-300" role="alert">Could not load inquiries. Check that this account is an admin, then reload.</p>}
      {!loadError && view === 'clients' && (
        <Clients
          items={items}
          person={person}
          setPerson={setPerson}
          inquiryId={inquiryId}
          setInquiryId={setInquiryId}
          tab={tab}
          setTab={setTab}
          filter={filter}
          setFilter={setFilter}
          user={user}
          profile={profile}
          onProfile={updateProfile}
          projectNames={projectNames}
        />
      )}
      {!loadError && view === 'pipeline' && <Pipeline items={items} by={user.email ?? ''} onOpen={open} />}
      {!loadError && view === 'calendar' && <Calendar items={items} onOpen={open} />}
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
        <img src="/brand/logo-342.webp" alt="Praxis RPT" width={546} height={128} className="mx-auto mb-6 block h-9 w-auto select-none" />
        <h1 className="text-2xl">{title}</h1>
        {children && <div className="mt-3">{children}</div>}
      </div>
    </main>
  );
}
