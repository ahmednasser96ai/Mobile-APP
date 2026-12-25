// ============================================================================
// KAMA Mobile APP v3.1.0 — Passwordless Employee Access + Protected Admin Auth
// ============================================================================
// 100% Free Firebase Spark Plan (No Credit Card / No Blaze / No Cloud Functions)
// - Employees: @kamamanufacturing.com email ONLY (uses Firebase Anonymous Auth UID)
// - Admins: Verified Google Sign-In OR Email + Password (never passwordless!)
// ============================================================================
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider,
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
export const CUSTOM_RESET_WEBHOOK_URL = '';

const EMP_EMAIL_KEY = 'kama_emp_email';
const EMP_NAME_KEY = 'kama_emp_name';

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
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function isMainAdminEmail(email) {
  return normalizeEmail(email) === MAIN_ADMIN_EMAIL;
}

export function isStrictCompanyEmail(email) {
  const e = normalizeEmail(email);
  return /^[a-z0-9._%+-]+@kamamanufacturing\.com$/.test(e);
}

export function isCompanyEmail(email) {
  const e = normalizeEmail(email);
  if (isMainAdminEmail(e)) return true;
  return isStrictCompanyEmail(e);
}

function emailToDocId(email) {
  return normalizeEmail(email).replace(/[^a-z0-9._-]/g, '_');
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
  if (code.includes('popup-closed-by-user')) {
    return 'Sign-in popup was closed before completing.';
  }
  if (code.includes('operation-not-allowed') || code.includes('admin-restricted-operation')) {
    return 'Please enable Anonymous and Google Sign-In in Firebase Console → Authentication → Sign-in method.';
  }
  if (code.includes('network-request-failed') || code.includes('unavailable')) {
    return 'Network error. Please check your internet connection.';
  }
  if (code.includes('permission-denied')) {
    return 'Permission denied by Firestore Rules. Please publish the updated Rules in Firebase.';
  }
  return (err && err.message) ? err.message : 'Authentication error.';
}

async function isEmailBlockedByAdmin(email) {
  const clean = normalizeEmail(email);
  if (!clean || isMainAdminEmail(clean)) return false;
  try {
    const snap = await getDoc(doc(db, 'blocked_emails', emailToDocId(clean)));
    return snap.exists() && Boolean((snap.data() || {}).blocked);
  } catch {
    // Gracefully skip if blocked_emails rule is not published yet
    return false;
  }
}

function clearLocalSessionFlags() {
  localStorage.removeItem('kama_approved_uid');
  localStorage.removeItem('kama_admin_uid');
  localStorage.removeItem(EMP_EMAIL_KEY);
  localStorage.removeItem(EMP_NAME_KEY);
}

async function evaluateCurrentUser(user) {
  if (!user) {
    return { status: 'signed_out', user: null, email: '', isAdmin: false, isMainAdmin: false, blocked: false, isAnonymous: false };
  }

  // Case 1: Passwordless Employee Session (Firebase Anonymous Auth)
  // NEVER grants Admin privileges — Admin always requires verified Google or Password auth!
  if (user.isAnonymous) {
    const empEmail = normalizeEmail(localStorage.getItem(EMP_EMAIL_KEY));
    const empName = String(localStorage.getItem(EMP_NAME_KEY) || '').trim() || (empEmail ? empEmail.split('@')[0] : '');

    if (!isStrictCompanyEmail(empEmail)) {
      clearLocalSessionFlags();
      try { await signOut(auth); } catch {}
      return { status: 'signed_out', user: null, email: '', isAdmin: false, isMainAdmin: false, blocked: false, isAnonymous: true };
    }

    let blocked = false;
    try {
      const profile = await syncEmployeeProfileToFirestore(user.uid, empEmail, empName);
      blocked = Boolean(profile && profile.blocked);
      if (!blocked) {
        blocked = await isEmailBlockedByAdmin(empEmail);
      }
    } catch (err) {
      const code = String((err && err.code) || '').toLowerCase();
      if (code.includes('permission-denied') || code.includes('unauthenticated')) {
        clearLocalSessionFlags();
        try { await signOut(auth); } catch {}
        return {
          status: 'signed_out',
          user: null,
          email: '',
          isAdmin: false,
          isMainAdmin: false,
          blocked: false,
          isAnonymous: true,
          error: formatFirebaseError(err)
        };
      }
      // Genuine offline mode: allow previously verified employee session
      blocked = false;
    }

    if (blocked) {
      clearLocalSessionFlags();
      try { await signOut(auth); } catch {}
      return {
        status: 'signed_out',
        user: null,
        email: '',
        isAdmin: false,
        isMainAdmin: false,
        blocked: true,
        isAnonymous: true,
        error: 'Your account has been suspended by the administrator.'
      };
    }

    localStorage.setItem('kama_approved_uid', user.uid);
    localStorage.removeItem('kama_admin_uid');
    return {
      status: 'authenticated',
      user,
      email: empEmail,
      displayName: empName,
      isAdmin: false,
      isMainAdmin: false,
      blocked: false,
      isAnonymous: true
    };
  }

  // Case 2: Verified Admin / Company Session (Google Sign-In or Email + Password)
  const email = normalizeEmail(user.email);
  if (!isCompanyEmail(email)) {
    try { await signOut(auth); } catch {}
    return {
      status: 'signed_out',
      user: null,
      email: '',
      isAdmin: false,
      isMainAdmin: false,
      blocked: false,
      isAnonymous: false,
      error: `Only ${MAIN_ADMIN_EMAIL} or @${ALLOWED_DOMAIN} emails are allowed.`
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
    if (code.includes('permission-denied') || code.includes('unauthenticated')) {
      clearLocalSessionFlags();
      try { await signOut(auth); } catch {}
      return {
        status: 'signed_out',
        user: null,
        email: '',
        isAdmin: false,
        isMainAdmin: false,
        blocked: false,
        isAnonymous: false,
        error: formatFirebaseError(err)
      };
    }
    if (mainAdminFlag) {
      blocked = false;
      isAdminFlag = true;
    } else {
      isAdminFlag = localStorage.getItem('kama_admin_uid') === user.uid;
    }
  }

  if (blocked && !mainAdminFlag) {
    clearLocalSessionFlags();
    try { await signOut(auth); } catch {}
    return {
      status: 'signed_out',
      user: null,
      email: '',
      isAdmin: false,
      isMainAdmin: false,
      blocked: true,
      isAnonymous: false,
      error: 'Your account has been suspended by the administrator.'
    };
  }

  localStorage.setItem('kama_approved_uid', user.uid);
  if (isAdminFlag) localStorage.setItem('kama_admin_uid', user.uid);
  else localStorage.removeItem('kama_admin_uid');

  return {
    status: 'authenticated',
    user,
    email,
    displayName: user.displayName || email.split('@')[0],
    isAdmin: isAdminFlag,
    isMainAdmin: mainAdminFlag,
    blocked: false,
    isAnonymous: false
  };
}

export function initFirebaseAuth(callback) {
  // Handle return from mobile Google Sign-In redirect if popup was blocked
  getRedirectResult(auth).catch(() => {});
  return onAuthStateChanged(auth, async user => {
    const state = await evaluateCurrentUser(user);
    callback(state);
  });
}

async function syncEmployeeProfileToFirestore(uid, email, name) {
  const cleanEmail = normalizeEmail(email);
  const cleanName = String(name || '').trim() || cleanEmail.split('@')[0];
  const ref = doc(db, 'users', uid);
  const nowIso = new Date().toISOString();
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const data = snap.data() || {};
    await updateDoc(ref, {
      email: cleanEmail,
      name: cleanName || data.name || cleanEmail.split('@')[0],
      lastLoginAt: nowIso
    });
    return {
      approved: Boolean(data.approved ?? true),
      blocked: Boolean(data.blocked),
      role: 'USER'
    };
  }
  await setDoc(ref, {
    email: cleanEmail,
    name: cleanName,
    role: 'USER',
    authType: 'email_only',
    approved: true,
    blocked: false,
    createdAt: nowIso,
    lastLoginAt: nowIso
  });
  return { approved: true, blocked: false, role: 'USER' };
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
    await updateDoc(ref, {
      email,
      name: user.displayName || data.name || email.split('@')[0],
      lastLoginAt: nowIso
    });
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
    authType: 'verified',
    approved: true,
    blocked: false,
    createdAt: nowIso,
    lastLoginAt: nowIso
  });
  return { approved: true, blocked: false, role: defaultRole };
}

// Passwordless Employee Entry (Instant Access, No Password!)
export async function enterAsEmployee(email, fullName) {
  const e = normalizeEmail(email);
  if (isMainAdminEmail(e)) {
    const err = new Error('Admin accounts must use the "Admin Sign In" tab (Google or Password).');
    err.code = 'kama/admin-must-verify';
    throw err;
  }
  if (!isStrictCompanyEmail(e)) {
    throw new Error(`Enter a valid @${ALLOWED_DOMAIN} email.`);
  }
  const cleanName = String(fullName || '').trim() || e.split('@')[0];

  // Store before signInAnonymously so onAuthStateChanged immediately picks up the email
  localStorage.setItem(EMP_EMAIL_KEY, e);
  localStorage.setItem(EMP_NAME_KEY, cleanName);

  try {
    const cred = await signInAnonymously(auth);
    // Double-check blocked_emails immediately after getting auth session
    const isBlk = await isEmailBlockedByAdmin(e);
    if (isBlk) {
      clearLocalSessionFlags();
      try { await signOut(auth); } catch {}
      throw new Error('Your account has been suspended by the administrator.');
    }
    return cred.user;
  } catch (err) {
    clearLocalSessionFlags();
    throw err;
  }
}

// Verified Admin Google Sign-In (Free on Firebase Spark Plan — Zero Credit Card!)
export async function signInWithGoogleAdmin() {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (err) {
    const code = String((err && err.code) || '').toLowerCase();
    if (code.includes('popup-blocked')) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

// Verified Admin Email + Password Sign-In
export async function signInCompanyUser(email, password) {
  const e = normalizeEmail(email);
  if (!isCompanyEmail(e)) {
    throw new Error(`Only ${MAIN_ADMIN_EMAIL} or @${ALLOWED_DOMAIN} emails are allowed.`);
  }
  const cred = await signInWithEmailAndPassword(auth, e, password);
  return cred.user;
}

export async function sendCompanyPasswordReset(email) {
  const e = normalizeEmail(email);
  if (!isCompanyEmail(e)) {
    throw new Error(`Enter a valid admin or @${ALLOWED_DOMAIN} email first.`);
  }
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
  clearLocalSessionFlags();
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

export async function setUserBlockedStatus(uid, blocked, email = '') {
  const ref = doc(db, 'users', uid);
  await updateDoc(ref, { blocked: Boolean(blocked) });
  // Also record blocked email so passwordless employees stay blocked even if they clear browser cache
  const cleanEmail = normalizeEmail(email);
  if (cleanEmail && !isMainAdminEmail(cleanEmail)) {
    try {
      const bRef = doc(db, 'blocked_emails', emailToDocId(cleanEmail));
      if (blocked) {
        await setDoc(bRef, { email: cleanEmail, blocked: true, updatedAt: new Date().toISOString() });
      } else {
        await deleteDoc(bRef);
      }
    } catch {
      // Non-fatal if blocked_emails Firestore rule hasn't been published yet
    }
  }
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
