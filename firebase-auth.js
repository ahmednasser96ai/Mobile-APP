// ============================================================================
// KAMA Mobile APP v3.0.1 — Firebase Auth, Admin Roles & Reset Requests
// ============================================================================
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  signOut
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  collection,
  getDocs
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

export const ALLOWED_DOMAIN = 'kamamanufacturing.com';
export const MAIN_ADMIN_EMAIL = 'ahmed9696nasser@gmail.com';

// Optional: Once you deploy server_setup/reset-email-function.js (which sends real
// Gmail-signed reset emails from ahmed9696nasser@gmail.com using Secret Manager),
// paste its HTTPS Cloud Function URL here so Forgot Password uses it automatically.
export const CUSTOM_RESET_WEBHOOK_URL = '';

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

export function isMainAdminEmail(email) {
  return normalizeEmail(email) === MAIN_ADMIN_EMAIL;
}

export function isCompanyEmail(email) {
  const e = normalizeEmail(email);
  if (isMainAdminEmail(e)) return true;
  return e.endsWith('@' + ALLOWED_DOMAIN) && e.indexOf('@') > 0;
}

export function formatFirebaseError(err) {
  const code = err && err.code ? String(err.code).toLowerCase() : '';
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) {
    return 'Invalid email or password.';
  }
  if (code.includes('invalid-email')) {
    return 'Please enter a valid email address.';
  }
  if (code.includes('missing-email')) {
    return `Enter your @${ALLOWED_DOMAIN} email first.`;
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
  if (code.includes('operation-not-allowed')) {
    return 'This sign-in method is disabled in Firebase Console.';
  }
  if (code.includes('network-request-failed') || code.includes('unavailable')) {
    return 'Network error. Please check your internet connection.';
  }
  if (code.includes('permission-denied')) {
    return 'Permission denied by Firestore Rules. Please publish the updated Rules in Firebase.';
  }
  return (err && err.message) ? err.message : 'Authentication error.';
}

async function evaluateCurrentUser(user) {
  if (!user) {
    return { status: 'signed_out', user: null, isAdmin: false, isMainAdmin: false, blocked: false };
  }
  const email = normalizeEmail(user.email);
  if (!isCompanyEmail(email)) {
    try { await signOut(auth); } catch {}
    return {
      status: 'signed_out',
      user: null,
      isAdmin: false,
      isMainAdmin: false,
      blocked: false,
      error: `Only @${ALLOWED_DOMAIN} emails are allowed.`
    };
  }

  const mainAdminFlag = isMainAdminEmail(email);
  let blocked = false;
  let isAdminFlag = mainAdminFlag;

  try {
    const profile = await syncUserProfileToFirestore(user);
    blocked = mainAdminFlag ? false : Boolean(profile && profile.blocked);
    isAdminFlag = mainAdminFlag ? true : (String(profile && profile.role || '').toUpperCase() === 'ADMIN');
  } catch (err) {
    const code = String((err && err.code) || '').toLowerCase();
    // Do NOT silently bypass explicit server permission denials!
    if (code.includes('permission-denied') || code.includes('unauthenticated')) {
      localStorage.removeItem('kama_approved_uid');
      localStorage.removeItem('kama_admin_uid');
      try { await signOut(auth); } catch {}
      return {
        status: 'signed_out',
        user: null,
        isAdmin: false,
        isMainAdmin: false,
        blocked: false,
        error: formatFirebaseError(err)
      };
    }
    // Genuine offline/network error: allow already-authenticated company user offline
    if (mainAdminFlag) {
      blocked = false;
      isAdminFlag = true;
    } else {
      isAdminFlag = localStorage.getItem('kama_admin_uid') === user.uid;
    }
  }

  if (blocked && !mainAdminFlag) {
    localStorage.removeItem('kama_approved_uid');
    localStorage.removeItem('kama_admin_uid');
    try { await signOut(auth); } catch {}
    return {
      status: 'signed_out',
      user: null,
      isAdmin: false,
      isMainAdmin: false,
      blocked: true,
      error: 'Your account has been suspended by the administrator.'
    };
  }

  localStorage.setItem('kama_approved_uid', user.uid);
  if (isAdminFlag) localStorage.setItem('kama_admin_uid', user.uid);
  else localStorage.removeItem('kama_admin_uid');

  return { status: 'authenticated', user, isAdmin: isAdminFlag, isMainAdmin: mainAdminFlag, blocked: false };
}

export function initFirebaseAuth(callback) {
  return onAuthStateChanged(auth, async user => {
    const state = await evaluateCurrentUser(user);
    callback(state);
  });
}

export async function syncUserProfileToFirestore(user) {
  if (!user || !user.uid) return { approved: false, blocked: false, role: 'USER' };
  const email = normalizeEmail(user.email);
  const mainAdminFlag = isMainAdminEmail(email);
  const defaultRole = mainAdminFlag ? 'ADMIN' : 'USER';
  const ref = doc(db, 'users', user.uid);
  const nowIso = new Date().toISOString();
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const data = snap.data() || {};
    const updatePayload = {
      email,
      name: user.displayName || data.name || email.split('@')[0],
      lastLoginAt: nowIso
    };
    await updateDoc(ref, updatePayload);
    return {
      approved: mainAdminFlag ? true : Boolean(data.approved),
      blocked: mainAdminFlag ? false : Boolean(data.blocked),
      role: mainAdminFlag ? 'ADMIN' : (String(data.role || 'USER').toUpperCase() === 'ADMIN' ? 'ADMIN' : 'USER')
    };
  }
  await setDoc(ref, {
    email,
    name: user.displayName || email.split('@')[0],
    role: defaultRole,
    approved: true,
    blocked: false,
    createdAt: nowIso,
    lastLoginAt: nowIso
  });
  return { approved: true, blocked: false, role: defaultRole };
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
  return cred.user;
}

export async function sendCompanyPasswordReset(email) {
  const e = normalizeEmail(email);
  if (!isCompanyEmail(e)) {
    throw new Error(`Enter your @${ALLOWED_DOMAIN} email first.`);
  }
  // If custom backend (Cloud Function using ahmed9696nasser@gmail.com SMTP) is configured, use it!
  if (CUSTOM_RESET_WEBHOOK_URL) {
    const resp = await fetch(CUSTOM_RESET_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: e })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || `Reset service failed (HTTP ${resp.status}).`);
    }
    return { via: 'gmail_backend' };
  }
  await sendPasswordResetEmail(auth, e);
  return { via: 'firebase_default' };
}

export async function submitPasswordResetRequest(email, note = '') {
  const e = normalizeEmail(email);
  if (!isCompanyEmail(e)) {
    throw new Error(`Enter your @${ALLOWED_DOMAIN} email first.`);
  }
  await addDoc(collection(db, 'password_reset_requests'), {
    email: e,
    status: 'pending',
    note: String(note || 'Email blocked or not received by Microsoft 365').slice(0, 200),
    createdAt: new Date().toISOString()
  });
}

export async function fetchPasswordResetRequests() {
  const snap = await getDocs(collection(db, 'password_reset_requests'));
  const list = [];
  snap.forEach(d => {
    list.push({ id: d.id, ...(d.data() || {}) });
  });
  list.sort((a, b) => {
    const aPend = a.status === 'pending' ? 1 : 0;
    const bPend = b.status === 'pending' ? 1 : 0;
    if (aPend !== bPend) return bPend - aPend;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
  return list;
}

export async function markResetRequestDone(reqId) {
  await updateDoc(doc(db, 'password_reset_requests', reqId), {
    status: 'done',
    resolvedAt: new Date().toISOString()
  });
}

export async function deleteResetRequest(reqId) {
  await deleteDoc(doc(db, 'password_reset_requests', reqId));
}

export async function signOutCompanyUser() {
  localStorage.removeItem('kama_approved_uid');
  localStorage.removeItem('kama_admin_uid');
  await signOut(auth);
}

export async function fetchAllRegisteredUsers() {
  const snap = await getDocs(collection(db, 'users'));
  const list = [];
  snap.forEach(d => {
    list.push({ uid: d.id, ...(d.data() || {}) });
  });
  list.sort((a, b) => {
    const aMain = isMainAdminEmail(a.email) ? 1 : 0;
    const bMain = isMainAdminEmail(b.email) ? 1 : 0;
    if (aMain !== bMain) return bMain - aMain;
    const aAdm = String(a.role || '').toUpperCase() === 'ADMIN' ? 1 : 0;
    const bAdm = String(b.role || '').toUpperCase() === 'ADMIN' ? 1 : 0;
    if (aAdm !== bAdm) return bAdm - aAdm;
    return String(b.lastLoginAt || '').localeCompare(String(a.lastLoginAt || ''));
  });
  return list;
}

export async function setUserBlockedStatus(uid, blocked) {
  const ref = doc(db, 'users', uid);
  await updateDoc(ref, { blocked: Boolean(blocked) });
}

export async function setUserRoleStatus(uid, role) {
  const cleanRole = String(role || 'USER').toUpperCase() === 'ADMIN' ? 'ADMIN' : 'USER';
  const ref = doc(db, 'users', uid);
  await updateDoc(ref, { role: cleanRole, approved: true, blocked: false });
}

// Kept as requested: deletes Firestore user record
export async function deleteUserRecord(uid) {
  const ref = doc(db, 'users', uid);
  await deleteDoc(ref);
}
