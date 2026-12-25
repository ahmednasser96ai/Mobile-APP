// ============================================================================
// KAMA Mobile APP v4.0.0 — Email + Password Auth, Recovery Email & Plain-Text OTP Reset
// ============================================================================
// 100% Free Firebase Spark Plan (No Credit Card / No Blaze / No IT Needed!)
// - Every user has their own password (protects personal data per user).
// - Required Personal Recovery Email (e.g. Gmail) guarantees instant resets
//   bypassing Microsoft 365 filtering.
// - Optional FREE Google Apps Script Web App (server_setup/apps-script-reset.gs)
//   runs under ahmed.nasser96.ai@gmail.com to send real Firebase reset links with
//   Gmail DKIM/SPF signatures — zero credit card required!
// ============================================================================
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  updatePassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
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
export const MAIN_ADMIN_EMAIL = 'ahmed.nasser96.ai@gmail.com';

// Paste your FREE Google Apps Script Web App URL here after following
// FREE_GMAIL_RESET_APPS_SCRIPT_AR.md (executes under ahmed.nasser96.ai@gmail.com):
export const CUSTOM_RESET_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbzHYkYDRhOIMvHfcOpdkfBVQO3Sbbrhozj7cAyLJm2i5aSYFzf13qwSYW3thE5WCB99UA/exec';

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

export function isValidEmailFormat(email) {
  const e = normalizeEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
}

export function isPersonalRecoveryEmail(email) {
  const e = normalizeEmail(email);
  if (!isValidEmailFormat(e)) return false;
  return !e.endsWith(`@${ALLOWED_DOMAIN}`);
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
  if (code.includes('requires-recent-login')) {
    return 'Please sign out and sign in again before changing your password.';
  }
  if (code.includes('too-many-requests')) {
    return 'Too many attempts. Please wait a few minutes and try again.';
  }
  if (code.includes('popup-closed-by-user')) {
    return 'Sign-in popup was closed before completing.';
  }
  if (code.includes('unauthorized-domain')) {
    return 'This domain is not authorized yet. Add ahmednasser96ai.github.io in Firebase Console → Authentication → Settings → Authorized domains.';
  }
  if (code.includes('operation-not-allowed') || code.includes('admin-restricted-operation')) {
    return 'This sign-in method is not enabled yet in Firebase Console → Authentication → Sign-in method.';
  }
  if (code.includes('network-request-failed') || code.includes('unavailable')) {
    return 'Network error. Please check your internet connection.';
  }
  if (code.includes('permission-denied')) {
    return 'Permission denied by Firestore Rules. Please publish the updated Rules in Firebase.';
  }
  return (err && err.message) ? err.message : 'Authentication error.';
}

let _pendingSignUpProfile = null;

async function evaluateCurrentUser(user) {
  if (!user || user.isAnonymous) {
    if (user && user.isAnonymous) {
      try { await signOut(auth); } catch {}
    }
    return {
      status: 'signed_out',
      user: null,
      email: '',
      displayName: '',
      recoveryEmail: '',
      isAdmin: false,
      isMainAdmin: false,
      blocked: false
    };
  }

  const email = normalizeEmail(user.email);
  if (!isCompanyEmail(email)) {
    try { await signOut(auth); } catch {}
    return {
      status: 'signed_out',
      user: null,
      email: '',
      displayName: '',
      recoveryEmail: '',
      isAdmin: false,
      isMainAdmin: false,
      blocked: false,
      error: `Only @${ALLOWED_DOMAIN} emails are allowed.`
    };
  }

  const mainAdminFlag = isMainAdminEmail(email);
  const pending = (_pendingSignUpProfile && _pendingSignUpProfile.email === email) ? _pendingSignUpProfile : null;
  let blocked = false;
  let isAdminFlag = mainAdminFlag;
  let recoveryEmail = pending ? pending.recoveryEmail : '';
  let displayName = (pending && pending.name) || user.displayName || email.split('@')[0];

  try {
    const profile = await syncUserProfileToFirestore(user, pending ? pending.recoveryEmail : '', pending ? pending.name : '');
    if (pending) _pendingSignUpProfile = null;
    blocked = mainAdminFlag ? false : Boolean(profile && profile.blocked);
    isAdminFlag = mainAdminFlag ? true : (String(profile && profile.role || '').toUpperCase() === 'ADMIN');
    recoveryEmail = String((profile && profile.recoveryEmail) || '');
    if (profile && profile.name) displayName = profile.name;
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
        email: '',
        displayName: '',
        recoveryEmail: '',
        isAdmin: false,
        isMainAdmin: false,
        blocked: false,
        error: formatFirebaseError(err)
      };
    }
    // Genuine offline mode: allow already-authenticated user offline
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
      email: '',
      displayName: '',
      recoveryEmail: '',
      isAdmin: false,
      isMainAdmin: false,
      blocked: true,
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
    displayName,
    recoveryEmail,
    isAdmin: isAdminFlag,
    isMainAdmin: mainAdminFlag,
    blocked: false
  };
}

export function initFirebaseAuth(callback) {
  getRedirectResult(auth).catch(() => {});
  return onAuthStateChanged(auth, async user => {
    const state = await evaluateCurrentUser(user);
    callback(state);
  });
}

export async function syncUserProfileToFirestore(user, initialRecoveryEmail = '', initialName = '') {
  if (!user || !user.uid) return { approved: false, blocked: false, role: 'USER', recoveryEmail: '' };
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
      name: initialName || user.displayName || data.name || email.split('@')[0],
      lastLoginAt: nowIso
    };
    const cleanInitRec = normalizeEmail(initialRecoveryEmail);
    if (cleanInitRec && isValidEmailFormat(cleanInitRec) && !data.recoveryEmail) {
      updatePayload.recoveryEmail = cleanInitRec;
    }
    await updateDoc(ref, updatePayload);
    return {
      approved: mainAdminFlag ? true : Boolean(data.approved),
      blocked: mainAdminFlag ? false : Boolean(data.blocked),
      role: mainAdminFlag ? 'ADMIN' : (String(data.role || 'USER').toUpperCase() === 'ADMIN' ? 'ADMIN' : 'USER'),
      name: updatePayload.name,
      recoveryEmail: updatePayload.recoveryEmail || String(data.recoveryEmail || '')
    };
  }
  const cleanRec = normalizeEmail(initialRecoveryEmail);
  const docData = {
    email,
    name: initialName || user.displayName || email.split('@')[0],
    role: defaultRole,
    approved: true,
    blocked: false,
    recoveryEmail: (cleanRec && isValidEmailFormat(cleanRec)) ? cleanRec : '',
    createdAt: nowIso,
    lastLoginAt: nowIso
  };
  await setDoc(ref, docData);
  return {
    approved: true,
    blocked: false,
    role: defaultRole,
    name: docData.name,
    recoveryEmail: docData.recoveryEmail
  };
}

export async function signInCompanyUser(email, password) {
  const e = normalizeEmail(email);
  if (!isCompanyEmail(e)) {
    throw new Error(`Only @${ALLOWED_DOMAIN} emails are allowed.`);
  }
  const cred = await signInWithEmailAndPassword(auth, e, password);
  return cred.user;
}

export async function signUpCompanyUser(email, password, fullName, recoveryEmail = '') {
  const e = normalizeEmail(email);
  if (!isCompanyEmail(e)) {
    throw new Error(`Only @${ALLOWED_DOMAIN} emails are allowed.`);
  }
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  const rec = normalizeEmail(recoveryEmail);
  if (!isMainAdminEmail(e) && !rec) {
    throw new Error('Please enter your personal recovery email (e.g. Gmail) so you can always reset your password.');
  }
  if (rec && !isPersonalRecoveryEmail(rec)) {
    throw new Error(`Recovery email must be a personal email (e.g. Gmail), not @${ALLOWED_DOMAIN}.`);
  }
  const cleanName = String(fullName || '').trim() || e.split('@')[0];
  _pendingSignUpProfile = { email: e, name: cleanName, recoveryEmail: rec };
  let cred;
  try {
    cred = await createUserWithEmailAndPassword(auth, e, password);
  } catch (err) {
    _pendingSignUpProfile = null;
    throw err;
  }
  try {
    await updateProfile(cred.user, { displayName: cleanName });
  } catch {}
  return cred.user;
}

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

export async function updateMyRecoveryEmail(recoveryEmail) {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in.');
  const clean = normalizeEmail(recoveryEmail);
  if (!isMainAdminEmail(user.email) && !clean) {
    throw new Error('Please enter a personal recovery email (e.g. Gmail) so you can always reset your password.');
  }
  if (clean && !isPersonalRecoveryEmail(clean)) {
    throw new Error(`Recovery email must be a personal email (e.g. Gmail), not @${ALLOWED_DOMAIN}.`);
  }
  await updateDoc(doc(db, 'users', user.uid), { recoveryEmail: clean });
  return clean;
}

export async function updateUserRecoveryEmail(uid, recoveryEmail) {
  if (!uid) throw new Error('Missing user ID.');
  const clean = normalizeEmail(recoveryEmail);
  if (clean && !isPersonalRecoveryEmail(clean)) {
    throw new Error(`Please enter a valid personal email (e.g. Gmail), not @${ALLOWED_DOMAIN}.`);
  }
  await updateDoc(doc(db, 'users', uid), { recoveryEmail: clean });
  return clean;
}

export async function changeMyPassword(currentPassword, newPassword) {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('You must be signed in with Email/Password.');
  if (!newPassword || newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }
  if (!currentPassword) {
    throw new Error('Enter your current password first.');
  }
  const cred = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, cred);
  await updatePassword(user, newPassword);
}

export async function sendCompanyPasswordReset(email) {
  const e = normalizeEmail(email);
  if (!isCompanyEmail(e)) {
    throw new Error(`Enter your @${ALLOWED_DOMAIN} email first.`);
  }
  // If FREE Google Apps Script backend is configured (runs under ahmed.nasser96.ai@gmail.com):
  // NOTE: Uses text/plain Content-Type to avoid CORS preflight failures on Apps Script redirects!
  if (CUSTOM_RESET_WEBHOOK_URL) {
    const resp = await fetch(CUSTOM_RESET_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'request_otp', email: e })
    });
    const text = await resp.text();
    let data = {};
    try { data = JSON.parse(text); } catch {}
    if (!resp.ok || data.ok === false) {
      throw new Error(data.error || `Reset service failed (HTTP ${resp.status}).`);
    }
    return {
      via: 'gmail_backend',
      mode: data.mode === 'otp' ? 'otp' : 'link',
      sentToRecovery: Boolean(data.sentToRecovery)
    };
  }
  await sendPasswordResetEmail(auth, e);
  return { via: 'firebase_default', mode: 'link', sentToRecovery: false };
}

export async function confirmPasswordResetOtp(email, code, newPassword) {
  const e = normalizeEmail(email);
  if (!isCompanyEmail(e)) {
    throw new Error(`Enter your @${ALLOWED_DOMAIN} email first.`);
  }
  const cleanCode = String(code || '').trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new Error('Enter the 6-digit verification code from the email.');
  }
  if (!newPassword || newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }
  if (!CUSTOM_RESET_WEBHOOK_URL) {
    throw new Error('Reset service is not configured yet.');
  }
  const resp = await fetch(CUSTOM_RESET_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'verify_otp', email: e, code: cleanCode, newPassword })
  });
  const text = await resp.text();
  let data = {};
  try { data = JSON.parse(text); } catch {}
  if (!resp.ok || data.ok === false) {
    throw new Error(data.error || `Verification failed (HTTP ${resp.status}).`);
  }
  return data;
}

export async function submitPasswordResetRequest(email, note = '') {
  const e = normalizeEmail(email);
  if (!isCompanyEmail(e)) {
    throw new Error(`Enter your @${ALLOWED_DOMAIN} email first.`);
  }
  await addDoc(collection(db, 'password_reset_requests'), {
    email: e,
    status: 'pending',
    note: String(note || 'Did not receive reset email').slice(0, 200),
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

// Kept untouched as requested: deletes Firestore user record
export async function deleteUserRecord(uid) {
  const ref = doc(db, 'users', uid);
  await deleteDoc(ref);
}
