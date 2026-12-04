/**
 * Firebase for the admin page only (never loaded by public pages). The web
 * config is public by design: access is controlled by Firestore rules and the
 * admins list, not by keeping these values secret.
 *
 * PUBLIC_FIREBASE_EMULATORS=true points everything at the local emulators
 * (`firebase emulators:start --project demo-praxis-rpt`), so tests never touch
 * the real project.
 */
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions';

const env = import.meta.env;
export const usingEmulators = env.PUBLIC_FIREBASE_EMULATORS === 'true';

const config = usingEmulators
  ? { apiKey: 'demo-key', authDomain: 'demo-praxis-rpt.firebaseapp.com', projectId: 'demo-praxis-rpt', appId: 'demo-app' }
  : {
      apiKey: env.PUBLIC_FIREBASE_API_KEY,
      authDomain: env.PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: env.PUBLIC_FIREBASE_PROJECT_ID,
      appId: env.PUBLIC_FIREBASE_APP_ID,
    };

export const firebaseConfigured = Boolean(config.apiKey && config.projectId && config.appId);

let cached: { app: FirebaseApp; auth: Auth; db: Firestore; functions: Functions } | null = null;

export function firebase() {
  if (cached) return cached;
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const functions = getFunctions(app, 'us-central1');
  if (usingEmulators) {
    const host = window.location.hostname;
    connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, host, 8085);
    connectFunctionsEmulator(functions, host, 5001);
  }
  cached = { app, auth, db, functions };
  return cached;
}
