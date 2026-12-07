import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  Auth,
  User,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithPopup,
  GoogleAuthProvider,
  getAdditionalUserInfo,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';

export const API_BASE_URL =
  typeof window !== 'undefined' && window.location.hostname === 'localhost'
    ? 'http://localhost:3001'
    : 'https://renewix-api.onrender.com';

export interface RenewixUserProfile {
  uid?: string;
  email?: string;
  fullName?: string;
  phoneNumber?: string;
}

let firebaseAppPromise: Promise<FirebaseApp | null> | null = null;
let authInstance: Auth | null = null;
let recaptchaVerifierInstance: RecaptchaVerifier | null = null;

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

// ─── User Profile & Phone Persistence (PostgreSQL + Local Cache) ──────────────

export function getCachedUserProfile(email?: string): RenewixUserProfile | null {
  try {
    if (email) {
      const byEmail = localStorage.getItem(`renewix_profile_${email.toLowerCase()}`);
      if (byEmail) return JSON.parse(byEmail);
    }
    const active = localStorage.getItem('renewix_active_profile');
    if (active) return JSON.parse(active);
  } catch {
    // ignore
  }
  return null;
}

export async function saveUserProfile(profile: RenewixUserProfile): Promise<void> {
  try {
    const merged: RenewixUserProfile = {
      ...getCachedUserProfile(profile.email),
      ...profile,
    };
    localStorage.setItem('renewix_active_profile', JSON.stringify(merged));
    if (merged.email) {
      localStorage.setItem(`renewix_profile_${merged.email.toLowerCase()}`, JSON.stringify(merged));
    }
  } catch {
    // ignore storage errors
  }

  try {
    const token = await getAuthIdToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Guest-Id': getOrCreateGuestId(),
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    await fetch(`${API_BASE_URL}/auth/profile`, {
      method: 'POST',
      headers,
      body: JSON.stringify(profile),
    });
  } catch {
    // Backend offline fallback relies on local profile cache
  }
}

export async function fetchUserProfile(): Promise<RenewixUserProfile | null> {
  const user = await getCurrentFirebaseUser();
  if (!user) {
    return null;
  }

  const email = user.email || undefined;
  const local = getCachedUserProfile(email) || {};

  let serverProfile: RenewixUserProfile | null = null;
  try {
    const token = await user.getIdToken();
    const url = new URL(`${API_BASE_URL}/auth/profile`);
    if (email) url.searchParams.set('email', email);
    const res = await fetch(url.toString(), {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Guest-Id': getOrCreateGuestId(),
      },
    });
    if (res.ok) {
      const json = await res.json();
      serverProfile = json.data?.profile || null;
    }
  } catch {
    // fallback to local cache
  }

  const merged: RenewixUserProfile = {
    uid: user.uid,
    email: email || serverProfile?.email || local.email,
    fullName: serverProfile?.fullName || user.displayName || local.fullName,
    phoneNumber: serverProfile?.phoneNumber || user.phoneNumber || local.phoneNumber,
  };

  try {
    localStorage.setItem('renewix_active_profile', JSON.stringify(merged));
    if (merged.email) {
      localStorage.setItem(`renewix_profile_${merged.email.toLowerCase()}`, JSON.stringify(merged));
    }
  } catch {
    // ignore
  }

  return merged;
}

export async function signInWithEmail(email: string, password: string) {
  const auth = await initFirebaseAuth();
  if (!auth) throw new Error('Firebase Authentication is not configured yet.');
  const cred = await signInWithEmailAndPassword(auth, email, password);
  await fetchUserProfile();
  return cred;
}

export async function signUpWithEmail(
  email: string,
  password: string,
  fullName?: string,
  phoneNumber?: string
) {
  const auth = await initFirebaseAuth();
  if (!auth) throw new Error('Firebase Authentication is not configured yet.');
  const cred = await createUserWithEmailAndPassword(auth, email, password);

  if (fullName?.trim()) {
    try {
      await updateProfile(cred.user, { displayName: fullName.trim() });
    } catch {
      // non-fatal
    }
  }

  try {
    await sendEmailVerification(cred.user);
  } catch {
    // non-fatal if throttled
  }

  await saveUserProfile({
    uid: cred.user.uid,
    email: email.trim(),
    fullName: fullName?.trim() || undefined,
    phoneNumber: phoneNumber?.trim() || undefined,
  });

  return cred;
}

export async function signInWithGoogle(mode: 'login' | 'register' = 'login') {
  const auth = await initFirebaseAuth();
  if (!auth) throw new Error('Firebase Authentication is not configured yet.');
  const provider = new GoogleAuthProvider();
  const cred = await signInWithPopup(auth, provider);
  const info = getAdditionalUserInfo(cred);

  // Enforce Sign-Up First: if user clicked Google Sign-In on the Login screen and never registered before, block & clean up auto-created account!
  if (mode === 'login' && info?.isNewUser) {
    try {
      await cred.user.delete();
    } catch {
      // ignore if deletion fails
    }
    await signOut(auth);
    const err: any = new Error(
      'No Renewix account exists for this Google account yet. Please switch to "Sign Up" first to create your account.'
    );
    err.code = 'auth/account-not-registered';
    throw err;
  }

  await saveUserProfile({
    uid: cred.user.uid,
    email: cred.user.email || undefined,
    fullName: cred.user.displayName || undefined,
    phoneNumber: cred.user.phoneNumber || undefined,
  });
  await fetchUserProfile();
  return cred;
}

function normalizePhoneNumber(raw: string): string {
  const cleaned = raw.replace(/[^\d+]/g, '');
  if (cleaned.startsWith('+')) return cleaned;
  // Default to India (+91) for 10-digit numbers
  if (cleaned.length === 10) return `+91${cleaned}`;
  return `+${cleaned}`;
}

export async function sendPhoneOtp(
  rawPhone: string,
  containerId = 'recaptcha-container'
): Promise<{ confirmationResult: ConfirmationResult; formattedPhone: string }> {
  const auth = await initFirebaseAuth();
  if (!auth) throw new Error('Firebase Authentication is not configured yet.');

  const formattedPhone = normalizePhoneNumber(rawPhone);
  if (formattedPhone.replace(/\D/g, '').length < 10) {
    const err: any = new Error('Please enter a valid 10-digit phone number (or include country code like +91).');
    err.code = 'auth/invalid-phone-number';
    throw err;
  }

  if (recaptchaVerifierInstance) {
    try {
      recaptchaVerifierInstance.clear();
    } catch {
      // ignore
    }
    recaptchaVerifierInstance = null;
  }

  recaptchaVerifierInstance = new RecaptchaVerifier(auth, containerId, {
    size: 'invisible',
  });

  const confirmationResult = await signInWithPhoneNumber(auth, formattedPhone, recaptchaVerifierInstance);
  return { confirmationResult, formattedPhone };
}

export async function verifyPhoneOtp(
  confirmationResult: ConfirmationResult,
  otpCode: string,
  mode: 'login' | 'register',
  fullName?: string,
  email?: string
) {
  const auth = await initFirebaseAuth();
  if (!auth) throw new Error('Firebase Authentication is not configured yet.');

  const cred = await confirmationResult.confirm(otpCode.trim());
  const info = getAdditionalUserInfo(cred);

  if (mode === 'login' && info?.isNewUser) {
    try {
      await cred.user.delete();
    } catch {
      // ignore
    }
    await signOut(auth);
    const err: any = new Error(
      'This phone number is not registered yet. Please switch to "Sign Up" first to create your Renewix account.'
    );
    err.code = 'auth/account-not-registered';
    throw err;
  }

  if (fullName?.trim()) {
    try {
      await updateProfile(cred.user, { displayName: fullName.trim() });
    } catch {
      // non-fatal
    }
  }

  await saveUserProfile({
    uid: cred.user.uid,
    email: email?.trim() || cred.user.email || undefined,
    fullName: fullName?.trim() || cred.user.displayName || undefined,
    phoneNumber: cred.user.phoneNumber || undefined,
  });

  await fetchUserProfile();
  return cred;
}

export async function sendPasswordReset(email: string) {
  const auth = await initFirebaseAuth();
  if (!auth) throw new Error('Firebase Authentication is not configured yet.');
  return sendPasswordResetEmail(auth, email);
}

export async function signOutFirebase() {
  const auth = await initFirebaseAuth();
  localStorage.removeItem('renewix_guest_user');
  localStorage.removeItem('renewix_active_profile');
  if (auth) {
    await signOut(auth);
  }
}
