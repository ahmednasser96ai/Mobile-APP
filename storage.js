// ============================================================================
// KAMA CAD & ERP MOBILE PRO (Demo) — Per-User Scoped IndexedDB, Smart History, Templates & Prefs
// ============================================================================
import { DEFAULT_PREFS, DEFAULT_GIST_CONFIG } from './catalog.js';

const DB_NAME = 'KamaCadMobileDB';
const DB_VERSION = 1;
const STORE_KV = 'kv';
const MAX_ORDER_HISTORY = 100;

const PREFS_BASE_KEY = 'kama_prefs_v1';
const LANG_GLOBAL_KEY = 'kama_lang';
const GIST_CFG_KEY = 'kama_gist_cfg';
const GIST_TOK_SESSION_KEY = 'kama_gist_tok_sess';

let _dbPromise = null;
let _activeUid = 'anon';

export function setActiveStorageUser(uid) {
  const clean = String(uid || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  _activeUid = clean || 'anon';
  return _activeUid;
}

export function getActiveStorageUser() {
  return _activeUid;
}

function userKey(base) {
  return `${base}_${_activeUid}`;
}

function openIdb() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((res, rej) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = e => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        try { db.close(); } catch {}
        _dbPromise = null;
      };
      db.onclose = () => { _dbPromise = null; };
      res(db);
    };
    req.onerror = () => {
      _dbPromise = null;
      rej(req.error);
    };
  });
  return _dbPromise;
}

export async function idbSet(key, val) {
  const db = await openIdb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE_KV, 'readwrite');
    tx.objectStore(STORE_KV).put(val, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export async function idbGet(key) {
  const db = await openIdb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE_KV, 'readonly');
    const r = tx.objectStore(STORE_KV).get(key);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function idbDelete(key) {
  const db = await openIdb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE_KV, 'readwrite');
    tx.objectStore(STORE_KV).delete(key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

// ---------------- Per-User Active Order ----------------
export async function saveCurrentPo(rows, sourceName) {
  if (_activeUid === 'anon') return;
  await idbSet(userKey('po_rows'), Array.isArray(rows) ? rows : []);
  await idbSet(userKey('po_source'), String(sourceName || ''));
}

export async function loadCurrentPo() {
  if (_activeUid === 'anon') return { rows: [], sourceName: '' };
  const [rows, src] = await Promise.all([
    idbGet(userKey('po_rows')).catch(() => []),
    idbGet(userKey('po_source')).catch(() => '')
  ]);
  return {
    rows: Array.isArray(rows) ? rows : [],
    sourceName: String(src || '')
  };
}

// ---------------- Per-User Smart Order History (up to 100 orders) ----------------
export const ORDER_STATUSES = Object.freeze(['draft', 'sent', 'approved', 'rejected']);

export async function getOrderHistory() {
  if (_activeUid === 'anon') return [];
  try {
    const list = await idbGet(userKey('po_history'));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function saveOrderToHistory(sourceName, rows, opts = {}) {
  if (_activeUid === 'anon' || !Array.isArray(rows) || rows.length === 0) return { list: [], entry: null };
  const list = await getOrderHistory();
  const safeName = String(sourceName || ('Order_' + new Date().toISOString().slice(0, 10))).trim();
  const id = opts.id || ('ord_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6));
  const matched = rows.filter(r => r.Status === 'EXACT MATCH' || r.Status === 'BODY+COV MATCH').length;
  const missing = rows.filter(r => String(r.Status || '').startsWith('GEN')).length;
  const cleanStatus = ORDER_STATUSES.includes(opts.status) ? opts.status : 'draft';
  const entry = {
    id,
    name: safeName,
    savedAt: opts.savedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: cleanStatus,
    notes: String(opts.notes || '').slice(0, 500),
    synced: Boolean(opts.synced),
    total: rows.length,
    matched,
    missing,
    rows
  };
  const filtered = list.filter(item => {
    if (item.id === id) return false;
    return !(item.name === safeName && item.total === rows.length && (Date.now() - Date.parse(item.savedAt || 0) < 60000));
  });
  const updated = [entry, ...filtered].slice(0, MAX_ORDER_HISTORY);
  await idbSet(userKey('po_history'), updated);
  return { list: updated, entry };
}

export async function updateOrderHistoryMeta(id, patch = {}) {
  if (_activeUid === 'anon') return { list: [], entry: null };
  const list = await getOrderHistory();
  let updatedEntry = null;
  const updated = list.map(item => {
    if (item.id !== id) return item;
    const next = { ...item, updatedAt: new Date().toISOString() };
    if (patch.name !== undefined) {
      const n = String(patch.name || '').trim();
      if (n) next.name = n.slice(0, 120);
    }
    if (patch.status !== undefined && ORDER_STATUSES.includes(patch.status)) {
      next.status = patch.status;
    }
    if (patch.notes !== undefined) {
      next.notes = String(patch.notes || '').slice(0, 500);
    }
    if (patch.synced !== undefined) {
      next.synced = Boolean(patch.synced);
    }
    updatedEntry = next;
    return next;
  });
  await idbSet(userKey('po_history'), updated);
  return { list: updated, entry: updatedEntry };
}

export async function deleteOrderFromHistory(id) {
  if (_activeUid === 'anon') return [];
  const list = await getOrderHistory();
  const updated = list.filter(x => x.id !== id);
  await idbSet(userKey('po_history'), updated);
  return updated;
}

export async function replaceOrderHistory(list) {
  if (_activeUid === 'anon') return [];
  const clean = (Array.isArray(list) ? list : [])
    .slice()
    .sort((a, b) => String(b.updatedAt || b.savedAt || '').localeCompare(String(a.updatedAt || a.savedAt || '')))
    .slice(0, MAX_ORDER_HISTORY);
  await idbSet(userKey('po_history'), clean);
  return clean;
}

// ---------------- Per-User Order Templates / Favorites ----------------
const MAX_TEMPLATES = 40;

export async function getOrderTemplates() {
  if (_activeUid === 'anon') return [];
  const list = await idbGet(userKey('po_templates'));
  return Array.isArray(list) ? list : [];
}

export async function saveOrderTemplate(name, rows, notes = '') {
  if (_activeUid === 'anon') return { list: [], entry: null };
  const list = await getOrderTemplates();
  const cleanName = String(name || 'Template').trim().slice(0, 80) || 'Template';
  const nowIso = new Date().toISOString();
  const entry = {
    id: 'tpl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    name: cleanName,
    notes: String(notes || '').trim().slice(0, 200),
    updatedAt: nowIso,
    count: (rows || []).length,
    rows: structuredClone(rows || [])
  };
  const next = [entry, ...list].slice(0, MAX_TEMPLATES);
  await idbSet(userKey('po_templates'), next);
  return { list: next, entry };
}

export async function deleteOrderTemplate(id) {
  if (_activeUid === 'anon') return [];
  const list = await getOrderTemplates();
  const next = list.filter(x => x.id !== id);
  await idbSet(userKey('po_templates'), next);
  return next;
}

export async function replaceOrderTemplates(list) {
  if (_activeUid === 'anon') return [];
  const clean = (Array.isArray(list) ? list : [])
    .filter(x => x && x.id && Array.isArray(x.rows))
    .slice()
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
    .slice(0, MAX_TEMPLATES);
  await idbSet(userKey('po_templates'), clean);
  return clean;
}

// ---------------- Local Fallback Admin Audit Log ----------------
const MAX_AUDIT_LOGS = 60;

export async function getLocalAdminLogs() {
  const list = await idbGet('admin_audit_local');
  return Array.isArray(list) ? list : [];
}

export async function appendLocalAdminLog(entry) {
  if (!entry) return [];
  const list = await getLocalAdminLogs();
  const clean = [entry, ...list].slice(0, MAX_AUDIT_LOGS);
  await idbSet('admin_audit_local', clean);
  return clean;
}

// ---------------- Per-User Preferences & Global Pre-Login Language ----------------
export function getGlobalLang() {
  try {
    const v = localStorage.getItem(LANG_GLOBAL_KEY);
    return v === 'ar' ? 'ar' : 'en';
  } catch {
    return 'en';
  }
}

export function setGlobalLang(lang) {
  try {
    localStorage.setItem(LANG_GLOBAL_KEY, lang === 'ar' ? 'ar' : 'en');
  } catch {}
}

export function loadPrefs() {
  try {
    const k = _activeUid === 'anon' ? PREFS_BASE_KEY : userKey(PREFS_BASE_KEY);
    const saved = JSON.parse(localStorage.getItem(k) || '{}');
    return { ...DEFAULT_PREFS, lang: getGlobalLang(), ...saved };
  } catch {
    return { ...DEFAULT_PREFS, lang: getGlobalLang() };
  }
}

export function savePrefs(prefs) {
  try {
    const k = _activeUid === 'anon' ? PREFS_BASE_KEY : userKey(PREFS_BASE_KEY);
    const merged = { ...DEFAULT_PREFS, ...prefs };
    localStorage.setItem(k, JSON.stringify(merged));
    if (merged.lang === 'ar' || merged.lang === 'en') {
      setGlobalLang(merged.lang);
    }
  } catch {}
}

// ---------------- Gist Configuration (Session vs Local Token Choice) ----------------
export function loadGistCfg() {
  try {
    const c = JSON.parse(localStorage.getItem(GIST_CFG_KEY) || '{}');
    const sessTok = sessionStorage.getItem(GIST_TOK_SESSION_KEY) || '';
    const rememberToken = c.rememberToken !== undefined ? Boolean(c.rememberToken) : Boolean(c.token);
    return {
      user: c.user || DEFAULT_GIST_CONFIG.user,
      id: c.id || DEFAULT_GIST_CONFIG.id,
      token: sessTok || (rememberToken ? (c.token || '') : ''),
      rememberToken
    };
  } catch {
    return {
      user: DEFAULT_GIST_CONFIG.user,
      id: DEFAULT_GIST_CONFIG.id,
      token: '',
      rememberToken: false
    };
  }
}

export function saveGistCfg({ user, id, token, rememberToken }) {
  try {
    const payload = {
      user: String(user || '').trim(),
      id: String(id || '').trim(),
      rememberToken: Boolean(rememberToken),
      token: rememberToken ? String(token || '').trim() : ''
    };
    localStorage.setItem(GIST_CFG_KEY, JSON.stringify(payload));
    if (rememberToken) {
      sessionStorage.removeItem(GIST_TOK_SESSION_KEY);
    } else if (token) {
      sessionStorage.setItem(GIST_TOK_SESSION_KEY, String(token).trim());
    } else {
      sessionStorage.removeItem(GIST_TOK_SESSION_KEY);
    }
  } catch {}
}

export function clearGistToken() {
  try {
    sessionStorage.removeItem(GIST_TOK_SESSION_KEY);
    const c = JSON.parse(localStorage.getItem(GIST_CFG_KEY) || '{}');
    c.token = '';
    c.rememberToken = false;
    localStorage.setItem(GIST_CFG_KEY, JSON.stringify(c));
  } catch {}
}
