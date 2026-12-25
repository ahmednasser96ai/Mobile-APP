// ============================================================================
// KAMA Mobile APP v1.0.17 — Firebase Authentication & Firestore User Registry
// ============================================================================
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  getDocs
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

export const ALLOWED_DOMAIN = 'kamamanufacturing.com';
export const ADMIN_EMAIL = 'anaser@kamamanufacturing.com';

const firebaseConfig = {
  apiKey: 'AIzaSyBf2L-8OcuLB7vGeakNPTuZ7wCycxcDdVk',
  authDomain: 'kama-mobile-app.firebaseapp.com',
  projectId: 'kama-mobile-app',
  storageBucket: 'kama-mobile-app.firebasestorage.app',
  messagingSenderId: '376111508617',
  appId: '1:376111508617:web:09e6324cd0dbaa7f3b6a58'
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function isCompanyEmail(email) {
  const e = normalizeEmail(email);
  return e.endsWith('@' + ALLOWED_DOMAIN) && e.indexOf('@') > 0;
}

export function isAdminEmail(email) {
  return normalizeEmail(email) === ADMIN_EMAIL;
}

export function formatFirebaseError(err) {
  const code = err && err.code ? String(err.code) : '';
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) {
    return 'Invalid email or password.';
  }
  if (code.includes('email-already-in-use')) {
    return 'This email is already registered. Please Sign In instead.';
  }
  if (code.includes('weak-password')) {
    return 'Password must be at least 6 characters.';
  }
  if (code.includes('too-many-requests')) {
    return 'Too many attempts. Please wait a few minutes and try again.';
  }
  if (code.includes('network-request-failed')) {
    return 'Network error. Please check your internet connection.';
  }
  if (code.includes('permission-denied')) {
    return 'Permission denied by Firestore Rules. Please verify your Firebase Rules.';
  }
  return (err && err.message) ? err.message : 'Authentication error.';
}

export function initFirebaseAuth(callback) {
  return onAuthStateChanged(auth, async user => {
    if (!user) {
      callback({ status: 'signed_out', user: null, isAdmin: false, blocked: false });
      return;
    }
    const email = normalizeEmail(user.email);
    if (!isCompanyEmail(email)) {
      try { await signOut(auth); } catch {}
      callback({ status: 'signed_out', user: null, isAdmin: false, blocked: false, error: `Only @${ALLOWED_DOMAIN} emails are allowed.` });
      return;
    }
    if (!user.emailVerified) {
      callback({ status: 'unverified', user, isAdmin: false, blocked: false });
      return;
    }

    const adminFlag = isAdminEmail(email);
    let blocked = false;
    try {
      const profile = await syncUserProfileToFirestore(user);
      blocked = Boolean(profile && profile.blocked);
    } catch {
      // Offline or Firestore rules not yet published — allow cached session
    }

    if (blocked && !adminFlag) {
      try { await signOut(auth); } catch {}
      callback({ status: 'signed_out', user: null, isAdmin: false, blocked: true, error: 'Your account has been suspended by the administrator.' });
      return;
    }

    callback({ status: 'authenticated', user, isAdmin: adminFlag, blocked: false });
  });
}

export async function syncUserProfileToFirestore(user) {
  if (!user || !user.uid) return { blocked: false };
  const email = normalizeEmail(user.email);
  const role = isAdminEmail(email) ? 'ADMIN' : 'USER';
  const ref = doc(db, 'users', user.uid);
  const nowIso = new Date().toISOString();
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const data = snap.data() || {};
    const updatePayload = {
      email,
      name: user.displayName || data.name || email.split('@')[0],
      emailVerified: Boolean(user.emailVerified),
      lastLoginAt: nowIso
    };
    await updateDoc(ref, updatePayload);
    return { blocked: Boolean(data.blocked), role: data.role || role };
  } else {
    await setDoc(ref, {
      email,
      name: user.displayName || email.split('@')[0],
      role,
      blocked: false,
      emailVerified: Boolean(user.emailVerified),
      createdAt: nowIso,
      lastLoginAt: nowIso
    });
    return { blocked: false, role };
  }
}

export async function signInCompanyUser(email, password) {
  const e = normalizeEmail(email);
  if (!isCompanyEmail(e)) {
    throw new Error(`Only @${ALLOWED_DOMAIN} emails are allowed.`);
  }
  const cred = await signInWithEmailAndPassword(auth, e, password);
  return cred.user;
}

export async function signUpCompanyUser(email, password, fullName) {
  const e = normalizeEmail(email);
  if (!isCompanyEmail(e)) {
    throw new Error(`Only @${ALLOWED_DOMAIN} emails are allowed.`);
  }
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  const cred = await createUserWithEmailAndPassword(auth, e, password);
  const cleanName = String(fullName || '').trim() || e.split('@')[0];
  try {
    await updateProfile(cred.user, { displayName: cleanName });
  } catch {}
  try {
    await sendEmailVerification(cred.user);
  } catch {}
  return cred.user;
}

export async function resendVerificationEmail() {
  if (!auth.currentUser) throw new Error('No active user.');
  await sendEmailVerification(auth.currentUser);
}

export async function reloadCurrentUser() {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  return auth.currentUser;
}

export async function sendCompanyPasswordReset(email) {
  const e = normalizeEmail(email);
  if (!isCompanyEmail(e)) {
    throw new Error(`Enter your @${ALLOWED_DOMAIN} email first.`);
  }
  await sendPasswordResetEmail(auth, e);
}

export async function signOutCompanyUser() {
  await signOut(auth);
}

export async function fetchAllRegisteredUsers() {
  const snap = await getDocs(collection(db, 'users'));
  const list = [];
  snap.forEach(d => {
    list.push({ uid: d.id, ...(d.data() || {}) });
  });
  list.sort((a, b) => String(b.lastLoginAt || '').localeCompare(String(a.lastLoginAt || '')));
  return list;
}

export async function setUserBlockedStatus(uid, blocked) {
  const ref = doc(db, 'users', uid);
  await updateDoc(ref, { blocked: Boolean(blocked) });
}
