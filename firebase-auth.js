// ============================================================================
// KAMA Mobile APP v1.0.19 — Firebase Auth & Admin Approval User Registry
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
  collection,
  getDocs
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

export const ALLOWED_DOMAIN = 'kamamanufacturing.com';
export const ADMIN_EMAILS = new Set([
  'anasser@kamamanufacturing.com',
  'anaser@kamamanufacturing.com',
  'ahmed9696nasser@gmail.com'
]);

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

export function isAdminEmail(email) {
  return ADMIN_EMAILS.has(normalizeEmail(email));
}

export function isCompanyEmail(email) {
  const e = normalizeEmail(email);
  if (isAdminEmail(e)) return true;
  return e.endsWith('@' + ALLOWED_DOMAIN) && e.indexOf('@') > 0;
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
    return 'Permission denied by Firestore Rules. Please publish the updated Rules in Firebase.';
  }
  return (err && err.message) ? err.message : 'Authentication error.';
}

async function evaluateCurrentUser(user) {
  if (!user) {
    return { status: 'signed_out', user: null, isAdmin: false, blocked: false };
  }
  const email = normalizeEmail(user.email);
  if (!isCompanyEmail(email)) {
    try { await signOut(auth); } catch {}
    return { status: 'signed_out', user: null, isAdmin: false, blocked: false, error: `Only @${ALLOWED_DOMAIN} emails are allowed.` };
  }

  const adminFlag = isAdminEmail(email);
  let approved = adminFlag;
  let blocked = false;

  try {
    const profile = await syncUserProfileToFirestore(user);
    approved = adminFlag ? true : Boolean(profile && profile.approved);
    blocked = adminFlag ? false : Boolean(profile && profile.blocked);
  } catch (err) {
    // If offline on a previously approved device, allow admin or cached session
    if (adminFlag) {
      approved = true;
      blocked = false;
    } else {
      const cachedOk = localStorage.getItem('kama_approved_uid') === user.uid;
      if (cachedOk) {
        approved = true;
      } else {
        return { status: 'pending', user, isAdmin: false, blocked: false, error: formatFirebaseError(err) };
      }
    }
  }

  if (blocked && !adminFlag) {
    localStorage.removeItem('kama_approved_uid');
    try { await signOut(auth); } catch {}
    return { status: 'signed_out', user: null, isAdmin: false, blocked: true, error: 'Your account has been suspended by the administrator.' };
  }

  if (!approved && !adminFlag) {
    localStorage.removeItem('kama_approved_uid');
    return { status: 'pending', user, isAdmin: false, blocked: false };
  }

  localStorage.setItem('kama_approved_uid', user.uid);
  return { status: 'authenticated', user, isAdmin: adminFlag, blocked: false };
}

export function initFirebaseAuth(callback) {
  return onAuthStateChanged(auth, async user => {
    const state = await evaluateCurrentUser(user);
    callback(state);
  });
}

export async function recheckApprovalStatus() {
  return evaluateCurrentUser(auth.currentUser);
}

export async function syncUserProfileToFirestore(user) {
  if (!user || !user.uid) return { approved: false, blocked: false };
  const email = normalizeEmail(user.email);
  const adminFlag = isAdminEmail(email);
  const role = adminFlag ? 'ADMIN' : 'USER';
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
      approved: adminFlag ? true : Boolean(data.approved),
      blocked: adminFlag ? false : Boolean(data.blocked),
      role: data.role || role
    };
  } else {
    const initialApproved = adminFlag;
    await setDoc(ref, {
      email,
      name: user.displayName || email.split('@')[0],
      role,
      approved: initialApproved,
      blocked: false,
      createdAt: nowIso,
      lastLoginAt: nowIso
    });
    return { approved: initialApproved, blocked: false, role };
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
  return cred.user;
}

export async function sendCompanyPasswordReset(email) {
  const e = normalizeEmail(email);
  if (!isCompanyEmail(e)) {
    throw new Error(`Enter your @${ALLOWED_DOMAIN} email first.`);
  }
  await sendPasswordResetEmail(auth, e);
}

export async function signOutCompanyUser() {
  localStorage.removeItem('kama_approved_uid');
  await signOut(auth);
}

export async function fetchAllRegisteredUsers() {
  const snap = await getDocs(collection(db, 'users'));
  const list = [];
  snap.forEach(d => {
    list.push({ uid: d.id, ...(d.data() || {}) });
  });
  // Sort: Pending first, then Admin, then most recent login
  list.sort((a, b) => {
    const aPend = !a.approved && !isAdminEmail(a.email) ? 0 : 1;
    const bPend = !b.approved && !isAdminEmail(b.email) ? 0 : 1;
    if (aPend !== bPend) return aPend - bPend;
    return String(b.lastLoginAt || '').localeCompare(String(a.lastLoginAt || ''));
  });
  return list;
}

export async function setUserApprovedStatus(uid, approved) {
  const ref = doc(db, 'users', uid);
  await updateDoc(ref, { approved: Boolean(approved), blocked: false });
}

export async function setUserBlockedStatus(uid, blocked) {
  const ref = doc(db, 'users', uid);
  await updateDoc(ref, { blocked: Boolean(blocked) });
}
