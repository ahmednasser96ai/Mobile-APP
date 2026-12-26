// ============================================================================
// KAMA Mobile APP (Demo) — Auth (No Auto-Login on Reopen), Optional Recovery Email, OTP Reset, Cloud Sync & OneDrive Auto-Sync
// ============================================================================
// 100% Free Firebase Spark Plan (No Credit Card / No Blaze / No IT Needed!)
// - Every user has their own password (protects personal data per user).
// - Optional Personal Recovery Email (e.g. Gmail) as a backup alongside OTP.
// - Optional FREE Google Apps Script Web App (server_setup/apps-script-reset.gs)
//   runs under ahmed.nasser96.ai@gmail.com to send real Firebase reset links with
//   Gmail DKIM/SPF signatures — zero credit card required!
// ============================================================================
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  inMemoryPersistence,
  browserSessionPersistence,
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

const OAUTH_REDIRECT_FLAG = 'kama_oauth_redirect_pending';
const REMEMBER_ME_KEY = 'kama_remember_me';
let _authReadyPromise = null;

export function isRememberMeEnabled() {
  try { return localStorage.getItem(REMEMBER_ME_KEY) === '1'; } catch { return false; }
}

function setRememberMeEnabled(on) {
  try {
    if (on) localStorage.setItem(REMEMBER_ME_KEY, '1');
    else localStorage.removeItem(REMEMBER_ME_KEY);
  } catch {}
}

export function initFirebaseAuth(callback) {
  let unsub = null;
  let cancelled = false;
  const rememberMe = isRememberMeEnabled();
  const pendingRedirect = (() => {
    try { return sessionStorage.getItem(OAUTH_REDIRECT_FLAG) === '1'; } catch { return false; }
  })();

  if (pendingRedirect) {
    try { sessionStorage.removeItem(OAUTH_REDIRECT_FLAG); } catch {}
    const target = rememberMe ? browserLocalPersistence : inMemoryPersistence;
    _authReadyPromise = getRedirectResult(auth)
      .catch(() => null)
      .finally(() => setPersistence(auth, target).catch(() => {}));
  } else if (rememberMe) {
    // User explicitly opted into Remember Me: keep Firebase encrypted session across app restarts
    _authReadyPromise = setPersistence(auth, browserLocalPersistence).catch(() => {});
  } else {
    localStorage.removeItem('kama_approved_uid');
    localStorage.removeItem('kama_admin_uid');
    // Default (unchecked): require fresh sign-in whenever the app is closed and reopened
    _authReadyPromise = signOut(auth)
      .catch(() => {})
      .then(() => setPersistence(auth, inMemoryPersistence).catch(() => {}));
  }

  _authReadyPromise.finally(() => {
    if (cancelled) return;
    unsub = onAuthStateChanged(auth, async user => {
      const state = await evaluateCurrentUser(user);
      callback(state);
    });
  });

  return () => {
    cancelled = true;
    if (unsub) unsub();
  };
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

export async function signInCompanyUser(email, password, rememberMe = false) {
  if (_authReadyPromise) await _authReadyPromise;
  const e = normalizeEmail(email);
  if (!isCompanyEmail(e)) {
    throw new Error(`Only @${ALLOWED_DOMAIN} emails are allowed.`);
  }
  const keep = Boolean(rememberMe);
  await setPersistence(auth, keep ? browserLocalPersistence : inMemoryPersistence);
  const cred = await signInWithEmailAndPassword(auth, e, password);
  setRememberMeEnabled(keep);
  return cred.user;
}

export async function signUpCompanyUser(email, password, fullName, recoveryEmail = '', rememberMe = false) {
  if (_authReadyPromise) await _authReadyPromise;
  const e = normalizeEmail(email);
  if (!isCompanyEmail(e)) {
    throw new Error(`Only @${ALLOWED_DOMAIN} emails are allowed.`);
  }
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  const rec = normalizeEmail(recoveryEmail);
  if (rec && !isPersonalRecoveryEmail(rec)) {
    throw new Error(`Recovery email must be a personal email (e.g. Gmail), not @${ALLOWED_DOMAIN}.`);
  }
  const keep = Boolean(rememberMe);
  await setPersistence(auth, keep ? browserLocalPersistence : inMemoryPersistence);
  const cleanName = String(fullName || '').trim() || e.split('@')[0];
  _pendingSignUpProfile = { email: e, name: cleanName, recoveryEmail: rec };
  let cred;
  try {
    cred = await createUserWithEmailAndPassword(auth, e, password);
  } catch (err) {
    _pendingSignUpProfile = null;
    throw err;
  }
  setRememberMeEnabled(keep);
  try {
    await updateProfile(cred.user, { displayName: cleanName });
  } catch {}
  return cred.user;
}

export async function signInWithGoogleAdmin(rememberMe = isRememberMeEnabled()) {
  if (_authReadyPromise) await _authReadyPromise;
  const keep = Boolean(rememberMe);
  await setPersistence(auth, keep ? browserLocalPersistence : inMemoryPersistence);
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    setRememberMeEnabled(keep);
    return cred.user;
  } catch (err) {
    const code = String((err && err.code) || '').toLowerCase();
    if (code.includes('popup-blocked')) {
      setRememberMeEnabled(keep);
      await setPersistence(auth, browserSessionPersistence);
      try { sessionStorage.setItem(OAUTH_REDIRECT_FLAG, '1'); } catch {}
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
    note: String(note || 'Did not receive reset code').slice(0, 200),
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
  setRememberMeEnabled(false);
  localStorage.removeItem('kama_approved_uid');
  localStorage.removeItem('kama_admin_uid');
  await signOut(auth);
  await setPersistence(auth, inMemoryPersistence).catch(() => {});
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

// ==================== PRIVATE PER-USER CLOUD SYNC (Spark Free Tier) ====================
export async function syncOrderToCloud(entry) {
  const user = auth.currentUser;
  if (!user || !entry || !entry.id) return false;
  const payload = {
    id: entry.id,
    name: String(entry.name || 'Order'),
    savedAt: entry.savedAt || new Date().toISOString(),
    updatedAt: entry.updatedAt || new Date().toISOString(),
    status: entry.status || 'draft',
    notes: String(entry.notes || '').slice(0, 500),
    total: Number(entry.total) || 0,
    matched: Number(entry.matched) || 0,
    missing: Number(entry.missing) || 0,
    rowsJson: JSON.stringify(entry.rows || [])
  };
  // Stay well below Firestore's 1 MiB document size limit
  if (payload.rowsJson.length > 750000) {
    throw new Error('Order is too large for single-document cloud sync (>750 KB). Saved locally.');
  }
  await setDoc(doc(db, 'users', user.uid, 'orders', entry.id), payload);
  return true;
}

export async function deleteOrderFromCloud(orderId) {
  const user = auth.currentUser;
  if (!user || !orderId) return;
  await deleteDoc(doc(db, 'users', user.uid, 'orders', orderId));
}

export async function fetchCloudOrders() {
  const user = auth.currentUser;
  if (!user) return [];
  const snap = await getDocs(collection(db, 'users', user.uid, 'orders'));
  const list = [];
  snap.forEach(d => {
    const data = d.data() || {};
    let rows = [];
    try { rows = JSON.parse(data.rowsJson || '[]'); } catch {}
    list.push({
      id: data.id || d.id,
      name: data.name || 'Order',
      savedAt: data.savedAt || '',
      updatedAt: data.updatedAt || data.savedAt || '',
      status: data.status || 'draft',
      notes: data.notes || '',
      total: Number(data.total) || rows.length,
      matched: Number(data.matched) || 0,
      missing: Number(data.missing) || 0,
      synced: true,
      rows: Array.isArray(rows) ? rows : []
    });
  });
  return list;
}

export async function saveCloudPrefs(prefs) {
  const user = auth.currentUser;
  if (!user || !prefs) return;
  await setDoc(doc(db, 'users', user.uid, 'state', 'prefs'), {
    defFin: prefs.defFin || 'HDG50',
    defR: Number(prefs.defR) || 200,
    defL: Number(prefs.defL) || 3000,
    defCovTh: Number(prefs.defCovTh) || 0,
    coverMode: prefs.coverMode || 'AUTO',
    theme: prefs.theme || 'auto',
    lang: prefs.lang === 'ar' ? 'ar' : 'en',
    autoSyncDb: prefs.autoSyncDb !== false,
    updatedAt: new Date().toISOString()
  }, { merge: true });
}

export async function fetchCloudPrefs() {
  const user = auth.currentUser;
  if (!user) return null;
  const snap = await getDoc(doc(db, 'users', user.uid, 'state', 'prefs'));
  return snap.exists() ? (snap.data() || null) : null;
}

// ==================== PRIVATE PER-USER ORDER TEMPLATES ====================
export async function saveCloudTemplates(list) {
  const user = auth.currentUser;
  if (!user) return false;
  const compact = (Array.isArray(list) ? list : []).slice(0, 40).map(t => ({
    id: String(t.id || ''),
    name: String(t.name || 'Template').slice(0, 80),
    notes: String(t.notes || '').slice(0, 200),
    updatedAt: t.updatedAt || new Date().toISOString(),
    count: Array.isArray(t.rows) ? t.rows.length : Number(t.count || 0),
    rowsJson: JSON.stringify(t.rows || [])
  }));
  const payload = JSON.stringify(compact);
  if (payload.length > 750000) {
    throw new Error('Templates exceed single-document cloud sync limit (750 KB). Saved locally.');
  }
  await setDoc(doc(db, 'users', user.uid, 'state', 'templates'), {
    items: compact,
    updatedAt: new Date().toISOString()
  });
  return true;
}

export async function fetchCloudTemplates() {
  const user = auth.currentUser;
  if (!user) return null;
  const snap = await getDoc(doc(db, 'users', user.uid, 'state', 'templates'));
  if (!snap.exists()) return null;
  const raw = (snap.data() && snap.data().items) || [];
  return raw.map(t => {
    let rows = [];
    try { rows = JSON.parse(t.rowsJson || '[]'); } catch {}
    return {
      id: String(t.id || ''),
      name: String(t.name || 'Template'),
      notes: String(t.notes || ''),
      updatedAt: t.updatedAt || '',
      count: Array.isArray(rows) ? rows.length : Number(t.count || 0),
      rows: Array.isArray(rows) ? rows : []
    };
  }).filter(x => x.id && x.rows.length > 0);
}

// ==================== ADMIN AUDIT LOG (Admin-only collection) ====================
export async function logAdminAction(action, summary) {
  const user = auth.currentUser;
  const entry = {
    action: String(action || 'UPDATE').slice(0, 40),
    summary: String(summary || '').slice(0, 260),
    byEmail: user ? normalizeEmail(user.email) : 'admin',
    createdAt: new Date().toISOString()
  };
  await addDoc(collection(db, 'admin_logs'), entry);
  return entry;
}

export async function fetchAdminAuditLogs(maxCount = 40) {
  const snap = await getDocs(collection(db, 'admin_logs'));
  const list = [];
  snap.forEach(d => {
    list.push({ id: d.id, ...(d.data() || {}) });
  });
  return list
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, maxCount);
}

// ==================== CENTRALIZED COMPANY SAP DATABASE (Chunked Firestore) ====================
function compactDbRowForCloud(item) {
  const out = {};
  for (const [k, v] of Object.entries(item || {})) {
    if (k.startsWith('_')) continue; // strip derivable _hay, _f, _scope caches
    if (v === '' || v === null || v === undefined || v === false || v === 0) continue;
    out[k] = v;
  }
  return out;
}

export async function fetchCompanyDatabaseMeta() {
  const snap = await getDoc(doc(db, 'company_db', 'meta'));
  return snap.exists() ? (snap.data() || null) : null;
}

export async function publishCompanyDatabase(items, fileName, stats, onProgress) {
  const user = auth.currentUser;
  if (!user) throw new Error('Must be signed in as Admin.');
  if (!Array.isArray(items) || items.length === 0) throw new Error('No database items to publish.');

  const MAX_CHUNK_BYTES = 550000;
  const chunks = [];
  let cur = [];
  let curLen = 2;
  for (const it of items) {
    const compact = compactDbRowForCloud(it);
    const s = JSON.stringify(compact);
    if (cur.length > 0 && curLen + s.length + 1 > MAX_CHUNK_BYTES) {
      chunks.push(JSON.stringify(cur));
      cur = [];
      curLen = 2;
    }
    cur.push(compact);
    curLen += s.length + 1;
  }
  if (cur.length > 0) chunks.push(JSON.stringify(cur));

  const oldMeta = await fetchCompanyDatabaseMeta().catch(() => null);
  const oldCount = oldMeta && Number(oldMeta.chunkCount) ? Number(oldMeta.chunkCount) : 0;

  for (let i = 0; i < chunks.length; i++) {
    if (onProgress) onProgress(`Uploading part ${i + 1} / ${chunks.length}...`);
    await setDoc(doc(db, 'company_db', `chunk_${i}`), { data: chunks[i] });
  }
  for (let j = chunks.length; j < oldCount; j++) {
    try { await deleteDoc(doc(db, 'company_db', `chunk_${j}`)); } catch {}
  }

  const version = Date.now();
  const meta = {
    version,
    fileName: String(fileName || 'Data Base.xlsx'),
    count: items.length,
    chunkCount: chunks.length,
    stats: stats || null,
    updatedAt: new Date().toISOString(),
    updatedBy: normalizeEmail(user.email)
  };
  await setDoc(doc(db, 'company_db', 'meta'), meta);
  return meta;
}

export async function downloadCompanyDatabase(onProgress) {
  const meta = await fetchCompanyDatabaseMeta();
  if (!meta || !Number(meta.chunkCount)) {
    throw new Error('No published company database found yet.');
  }
  const items = [];
  for (let i = 0; i < Number(meta.chunkCount); i++) {
    if (onProgress) onProgress(`Downloading part ${i + 1} / ${meta.chunkCount}...`);
    const snap = await getDoc(doc(db, 'company_db', `chunk_${i}`));
    if (!snap.exists()) throw new Error(`Missing database chunk ${i}.`);
    const arr = JSON.parse((snap.data() && snap.data().data) || '[]');
    for (const raw of arr) {
      items.push({
        SapCode: '', Description: '', Family: '', TypeCol: '', FittingType: '',
        Kind: 'ST', IsTrunk: false, IsCover: false, WithCover: false, WithCoverRaw: '',
        CoverTH: 0, Finish: 'HDG50', FinishRaw: '', RungSpacing: 0, RungSize: '',
        L: 0, W1: 0, W2: 0, H: 0, TH: 0, R: 0, Angle: 90,
        ...raw
      });
    }
  }
  return { meta, items };
}

// ==================== ONEDRIVE / CLOUD AUTO-SYNC (via Apps Script) ====================
export async function fetchCompanyRawDbMeta() {
  const snap = await getDoc(doc(db, 'company_db', 'raw_meta'));
  return snap.exists() ? (snap.data() || null) : null;
}

export async function downloadCompanyRawXlsx(meta, onProgress) {
  const targetMeta = meta || await fetchCompanyRawDbMeta();
  if (!targetMeta || !Number(targetMeta.chunkCount)) {
    throw new Error('No OneDrive-synced database found yet.');
  }
  let b64 = '';
  for (let i = 0; i < Number(targetMeta.chunkCount); i++) {
    if (onProgress) onProgress(`Downloading Excel part ${i + 1} / ${targetMeta.chunkCount}...`);
    const snap = await getDoc(doc(db, 'company_db', `raw_xlsx_${i}`));
    if (!snap.exists()) throw new Error(`Missing raw Excel chunk ${i}.`);
    b64 += String((snap.data() && snap.data().data) || '');
  }
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return { meta: targetMeta, bytes };
}

async function callOneDriveWebhook(action, extra = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error('Must be signed in as Admin.');
  if (!CUSTOM_RESET_WEBHOOK_URL) {
    throw new Error('Apps Script webhook URL is not configured.');
  }
  const idToken = await user.getIdToken();
  const resp = await fetch(CUSTOM_RESET_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, idToken, ...extra })
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || `Request failed (HTTP ${resp.status}). Update Apps Script to the latest version first.`);
  }
  return data;
}

export function getOneDriveSyncStatus() {
  return callOneDriveWebhook('onedrive_status');
}

export function saveAndSyncOneDriveUrl(oneDriveUrl) {
  return callOneDriveWebhook('onedrive_save_and_sync', { oneDriveUrl: String(oneDriveUrl || '').trim() });
}

export function triggerOneDriveSyncNow(force = false) {
  return callOneDriveWebhook('onedrive_sync_now', { force: Boolean(force) });
}

export function clearOneDriveUrl() {
  return callOneDriveWebhook('onedrive_clear');
}
