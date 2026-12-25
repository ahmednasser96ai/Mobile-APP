// ============================================================================
// KAMA CAD & ERP MOBILE PRO v1.0.16 — Cached IndexedDB, History & Prefs Storage
// ============================================================================
import { DEFAULT_PREFS, DEFAULT_GIST_CONFIG } from './catalog.js';

const DB_NAME = 'KamaCadMobileDB';
const DB_VERSION = 1;
const STORE_KV = 'kv';
const MAX_ORDER_HISTORY = 15;

const PREFS_KEY = 'kama_prefs_v1';
const GIST_CFG_KEY = 'kama_gist_cfg';
const GIST_TOK_SESSION_KEY = 'kama_gist_tok_sess';

let _dbPromise = null;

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

// ---------------- Order History ----------------
export async function getOrderHistory() {
  try {
    const list = await idbGet('po_history');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function saveOrderToHistory(sourceName, rows) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const list = await getOrderHistory();
  const safeName = String(sourceName || ('Order_' + new Date().toISOString().slice(0, 10))).trim();
  const id = 'ord_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  const matched = rows.filter(r => r.Status === 'EXACT MATCH' || r.Status === 'BODY+COV MATCH').length;
  const missing = rows.filter(r => String(r.Status || '').startsWith('GEN')).length;
  const entry = {
    id,
    name: safeName,
    savedAt: new Date().toISOString(),
    total: rows.length,
    matched,
    missing,
    rows
  };
  const filtered = list.filter(item => !(item.name === safeName && item.total === rows.length && (Date.now() - Date.parse(item.savedAt || 0) < 60000)));
  const updated = [entry, ...filtered].slice(0, MAX_ORDER_HISTORY);
  await idbSet('po_history', updated);
  return updated;
}

export async function deleteOrderFromHistory(id) {
  const list = await getOrderHistory();
  const updated = list.filter(x => x.id !== id);
  await idbSet('po_history', updated);
  return updated;
}

// ---------------- User Preferences ----------------
export function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return { ...DEFAULT_PREFS, ...saved };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...DEFAULT_PREFS, ...prefs }));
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
