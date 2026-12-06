import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  Auth,
  User,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';

export const API_BASE_URL =
  typeof window !== 'undefined' && window.location.hostname === 'localhost'
    ? 'http://localhost:3001'
    : 'https://renewix-api.onrender.com';

let firebaseAppPromise: Promise<FirebaseApp | null> | null = null;
let authInstance: Auth | null = null;

async function loadFirebaseConfig(): Promise<Record<string, any> | null> {
  // 1. When hosted on Firebase Hosting, load native reserved config cleanly (zero keys in JS bundle)
  try {
    if (typeof window !== 'undefined' && !window.location.hostname.includes('localhost')) {
      const res = await fetch('/__/firebase/init.json');
      if (res.ok) {
        return await res.json();
      }
    }
  } catch {
    // ignore and try backend config
  }

  // 2. Local dev: fetch public Web App config from backend /auth/config
  try {
    const res = await fetch(`${API_BASE_URL}/auth/config`);
    if (res.ok) {
      const cfg = await res.json();
      if (cfg && cfg.apiKey) return cfg;
    }
  } catch {
    // ignore
  }

  // 3. Fallback to Firebase Hosting init endpoint when testing locally without backend running
  try {
    const res = await fetch('https://renewix-8a159.firebaseapp.com/__/firebase/init.json');
    if (res.ok) return await res.json();
  } catch {
    // ignore
  }

  return null;
}

export async function initFirebaseAuth(): Promise<Auth | null> {
  if (authInstance) return authInstance;

  if (!firebaseAppPromise) {
    firebaseAppPromise = (async () => {
      if (getApps().length > 0) return getApps()[0];
      const config = await loadFirebaseConfig();
      if (!config || !config.apiKey) {
        console.warn('[firebaseAuth] Could not load Firebase config; guest mode active.');
        return null;
      }
      return initializeApp(config);
    })();
  }

  const app = await firebaseAppPromise;
  if (!app) return null;
  authInstance = getAuth(app);
  return authInstance;
}

export async function getCurrentFirebaseUser(): Promise<User | null> {
  const auth = await initFirebaseAuth();
  if (!auth) return null;

  if (auth.currentUser) return auth.currentUser;

  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      unsub();
      resolve(user);
    });
  });
}

export async function getAuthIdToken(): Promise<string | null> {
  try {
    const user = await getCurrentFirebaseUser();
    if (!user) return null;
    return await user.getIdToken();
  } catch {
    return null;
  }
}

export function getOrCreateGuestId(): string {
  let gid = localStorage.getItem('renewix_guest_id');
  if (!gid) {
    gid = `g_${Math.random().toString(36).slice(2, 12)}_${Date.now().toString(36)}`;
    localStorage.setItem('renewix_guest_id', gid);
  }
  return gid;
}

export async function signInWithEmail(email: string, password: string) {
  const auth = await initFirebaseAuth();
  if (!auth) throw new Error('Firebase Authentication is not initialized.');
  return signInWithEmailAndPassword(auth, email, password);
}

export async function signUpWithEmail(email: string, password: string) {
  const auth = await initFirebaseAuth();
  if (!auth) throw new Error('Firebase Authentication is not initialized.');
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  try {
    await sendEmailVerification(cred.user);
  } catch {
    // non-fatal if verification email is throttled
  }
  return cred;
}

export async function signInWithGoogle() {
  const auth = await initFirebaseAuth();
  if (!auth) throw new Error('Firebase Authentication is not initialized.');
  const provider = new GoogleAuthProvider();
  return signInWithPopup(auth, provider);
}

export async function sendPasswordReset(email: string) {
  const auth = await initFirebaseAuth();
  if (!auth) throw new Error('Firebase Authentication is not initialized.');
  return sendPasswordResetEmail(auth, email);
}

export async function signOutFirebase() {
  const auth = await initFirebaseAuth();
  localStorage.removeItem('renewix_guest_user');
  if (auth) {
    await signOut(auth);
  }
}
