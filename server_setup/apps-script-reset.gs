// ============================================================================
// KAMA Mobile APP v1.1.0 — FREE OTP Reset Mailer + OneDrive Auto-Sync Engine
// ============================================================================
// Runs 100% FREE under ahmed.nasser96.ai@gmail.com:
//   - NO Credit Card / NO Firebase Blaze Plan / NO IT / NO Node.js CLI
//   - Part 1: Pure plain-text 6-digit OTP password reset (bypasses Microsoft 365
//     anti-phishing filters; salted SHA-256 hash, 10-min TTL, max 5 attempts).
//   - Part 2: Automatic OneDrive / SharePoint / Google Drive / Google Sheets
//     Excel Database sync! Runs server-side (bypasses CORS), checks SHA-256 hash
//     so it only writes when the Excel file actually changes, and stores raw
//     Base64 chunks inside Firestore company_db/raw_xlsx_* + company_db/raw_meta.
//
// SETUP (updating your EXISTING deployment keeps the EXACT SAME /exec URL!):
//   1. Paste this entire file into Code.gs on script.google.com and Save.
//   2. Deploy -> Manage deployments -> Edit (pencil) -> Version: New version -> Deploy.
//   3. To check OneDrive automatically every 15 minutes even when your phone is off:
//      In the Apps Script editor, pick `setupAutoSyncTrigger` from the top dropdown
//      and click Run ONCE (and authorize the trigger permission).
// ============================================================================

const PROJECT_ID = 'kama-mobile-app';
const FIREBASE_WEB_API_KEY = 'AIzaSyBf2L-8OcuLB7vGeakNPTuZ7wCycxcDdVk';
const ALLOWED_DOMAIN = 'kamamanufacturing.com';
const MAIN_ADMIN_EMAIL = 'ahmed.nasser96.ai@gmail.com';
const COOLDOWN_SECONDS = 120;
const OTP_TTL_SECONDS = 600;
const OTP_MAX_ATTEMPTS = 5;
const RAW_CHUNK_CHARS = 550000;
const MAX_XLSX_BYTES = 4 * 1024 * 1024; // 4 MB safety cap (Spark free tier)

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function base64UrlNoPad(input) {
  const raw = (typeof input === 'string')
    ? Utilities.base64EncodeWebSafe(input, Utilities.Charset.UTF_8)
    : Utilities.base64EncodeWebSafe(input);
  return raw.replace(/=+$/, '');
}

function sha256Hex(str) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str), Utilities.Charset.UTF_8);
  return bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

function sha256HexBytes(byteArr) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, byteArr);
  return bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

function safeEqual(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  return diff === 0;
}

function generateSixDigitCode(emailLower) {
  const seed = Utilities.getUuid() + ':' + Date.now() + ':' + emailLower + ':' + Math.random();
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed, Utilities.Charset.UTF_8);
  const n = (((digest[0] & 0xff) << 24) | ((digest[1] & 0xff) << 16) | ((digest[2] & 0xff) << 8) | (digest[3] & 0xff)) >>> 0;
  return String(100000 + (n % 900000));
}

function getCacheKey(prefix, emailLower) {
  return prefix + '_' + sha256Hex(emailLower).slice(0, 32);
}

function getServiceAccount() {
  const raw = PropertiesService.getScriptProperties().getProperty('FIREBASE_SERVICE_ACCOUNT');
  if (!raw) throw new Error('Missing Script Property: FIREBASE_SERVICE_ACCOUNT');
  const sa = JSON.parse(raw);
  if (!sa.client_email || !sa.private_key) {
    throw new Error('Invalid FIREBASE_SERVICE_ACCOUNT JSON (missing client_email or private_key).');
  }
  sa.private_key = String(sa.private_key).replace(/\\n/g, '\n');
  return sa;
}

function getGoogleAccessToken() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('kama_sa_token');
  if (cached) return cached;

  const sa = getServiceAccount();
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlNoPad(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlNoPad(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }));

  const signingInput = header + '.' + claim;
  const sigBytes = Utilities.computeRsaSha256Signature(signingInput, sa.private_key);
  const jwt = signingInput + '.' + base64UrlNoPad(sigBytes);

  const resp = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    payload: {
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt
    },
    muteHttpExceptions: true
  });

  const data = JSON.parse(resp.getContentText() || '{}');
  if (resp.getResponseCode() !== 200 || !data.access_token) {
    throw new Error('OAuth token error: ' + (data.error_description || resp.getContentText()));
  }
  cache.put('kama_sa_token', data.access_token, 3000);
  return data.access_token;
}

// ==================== FIREBASE ADMIN ID TOKEN CHECK ====================
function verifyAdminIdToken(idToken) {
  const tok = String(idToken || '').trim();
  if (!tok) throw new Error('Missing Admin authentication token.');

  const resp = UrlFetchApp.fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(FIREBASE_WEB_API_KEY),
    {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ idToken: tok }),
      muteHttpExceptions: true
    }
  );
  if (resp.getResponseCode() !== 200) {
    throw new Error('Invalid or expired sign-in session. Please sign in again.');
  }
  const data = JSON.parse(resp.getContentText() || '{}');
  const u = (Array.isArray(data.users) && data.users[0]) ? data.users[0] : null;
  if (!u || !u.email || !u.localId) {
    throw new Error('Could not verify user identity.');
  }
  const email = String(u.email).trim().toLowerCase();
  if (email === MAIN_ADMIN_EMAIL) return { email: email, uid: String(u.localId) };

  // Check Firestore role for non-main Admins
  const accessToken = getGoogleAccessToken();
  const docUrl = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${encodeURIComponent(u.localId)}`;
  const uResp = UrlFetchApp.fetch(docUrl, {
    method: 'get',
    headers: { Authorization: 'Bearer ' + accessToken },
    muteHttpExceptions: true
  });
  if (uResp.getResponseCode() !== 200) throw new Error('Admin access required.');
  const uDoc = JSON.parse(uResp.getContentText() || '{}');
  const fields = uDoc.fields || {};
  const role = fields.role && fields.role.stringValue ? String(fields.role.stringValue).toUpperCase() : '';
  const blocked = Boolean(fields.blocked && fields.blocked.booleanValue === true);
  if (role !== 'ADMIN' || blocked) {
    throw new Error('Admin access required.');
  }
  return { email: email, uid: String(u.localId) };
}

// ==================== FIRESTORE REST HELPERS ====================
function firestoreDocUrl(collection, docId) {
  return `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${collection}/${encodeURIComponent(docId)}`;
}

function firestoreGetDoc(accessToken, collection, docId) {
  const resp = UrlFetchApp.fetch(firestoreDocUrl(collection, docId), {
    method: 'get',
    headers: { Authorization: 'Bearer ' + accessToken },
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() === 404) return null;
  if (resp.getResponseCode() !== 200) return null;
  return JSON.parse(resp.getContentText() || '{}');
}

function firestoreSetDoc(accessToken, collection, docId, fields) {
  const resp = UrlFetchApp.fetch(firestoreDocUrl(collection, docId), {
    method: 'patch',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + accessToken },
    payload: JSON.stringify({ fields: fields }),
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() < 200 || resp.getResponseCode() >= 300) {
    throw new Error(`Firestore write failed (${collection}/${docId}): HTTP ${resp.getResponseCode()}`);
  }
}

function firestoreDeleteDoc(accessToken, collection, docId) {
  UrlFetchApp.fetch(firestoreDocUrl(collection, docId), {
    method: 'delete',
    headers: { Authorization: 'Bearer ' + accessToken },
    muteHttpExceptions: true
  });
}

// ==================== PART 1: PLAIN-TEXT 6-DIGIT OTP ====================
function findRecoveryEmailInFirestore(accessToken, emailLower) {
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:runQuery`;
  const body = {
    structuredQuery: {
      from: [{ collectionId: 'users' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'email' },
          op: 'EQUAL',
          value: { stringValue: emailLower }
        }
      },
      limit: 1
    }
  };
  const resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + accessToken },
    payload: JSON.stringify(body),
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) return '';
  const rows = JSON.parse(resp.getContentText() || '[]');
  for (const row of rows) {
    const rec = row && row.document && row.document.fields && row.document.fields.recoveryEmail;
    if (rec && rec.stringValue) {
      const clean = String(rec.stringValue).trim().toLowerCase();
      if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean) && !clean.endsWith('@' + ALLOWED_DOMAIN)) {
        return clean;
      }
    }
  }
  return '';
}

function lookupUserLocalIdByEmail(accessToken, emailLower) {
  const url = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:lookup`;
  const resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + accessToken },
    payload: JSON.stringify({ email: [emailLower] }),
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) {
    throw new Error('Account lookup error: HTTP ' + resp.getResponseCode());
  }
  const data = JSON.parse(resp.getContentText() || '{}');
  if (Array.isArray(data.users) && data.users.length > 0 && data.users[0].localId) {
    return String(data.users[0].localId);
  }
  return '';
}

function updateUserPasswordByLocalId(accessToken, localId, newPassword) {
  const url = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:update`;
  const resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + accessToken },
    payload: JSON.stringify({ localId: localId, password: newPassword }),
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) {
    const data = JSON.parse(resp.getContentText() || '{}');
    const msg = (data.error && data.error.message) ? String(data.error.message) : ('HTTP ' + resp.getResponseCode());
    throw new Error('Password update error: ' + msg);
  }
}

function handleRequestOtp(email) {
  const cache = CacheService.getScriptCache();
  const coolKey = getCacheKey('cool', email);
  if (cache.get(coolKey)) {
    return jsonOut({ ok: false, error: 'Please wait 2 minutes before requesting another code.' });
  }
  cache.put(coolKey, '1', COOLDOWN_SECONDS);

  const accessToken = getGoogleAccessToken();
  const localId = lookupUserLocalIdByEmail(accessToken, email);
  if (!localId) {
    return jsonOut({ ok: true, mode: 'otp', sentToRecovery: false });
  }

  const recoveryEmail = findRecoveryEmailInFirestore(accessToken, email);
  const targetEmail = recoveryEmail || email;
  const isRecovery = Boolean(recoveryEmail && recoveryEmail !== email);

  const code = generateSixDigitCode(email);
  const salt = Utilities.getUuid();
  const record = {
    salt: salt,
    hash: sha256Hex(salt + ':' + code),
    attempts: 0,
    exp: Date.now() + (OTP_TTL_SECONDS * 1000)
  };
  cache.put(getCacheKey('otp', email), JSON.stringify(record), OTP_TTL_SECONDS);

  MailApp.sendEmail({
    to: targetEmail,
    subject: 'Verification code',
    body: [
      'Hi,',
      '',
      'Your verification code is: ' + code,
      '',
      'This code expires in 10 minutes.',
      'If you did not ask for this, ignore this message.'
    ].join('\n'),
    name: 'Ahmed Nasser'
  });

  return jsonOut({ ok: true, mode: 'otp', sentToRecovery: isRecovery });
}

function handleVerifyOtp(email, code, newPassword) {
  if (!/^\d{6}$/.test(code)) {
    return jsonOut({ ok: false, error: 'Enter the 6-digit verification code.' });
  }
  if (!newPassword || newPassword.length < 6) {
    return jsonOut({ ok: false, error: 'New password must be at least 6 characters.' });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const cache = CacheService.getScriptCache();
    const otpKey = getCacheKey('otp', email);
    const raw = cache.get(otpKey);
    if (!raw) {
      return jsonOut({ ok: false, error: 'Code expired or not found. Please request a new code.' });
    }
    const record = JSON.parse(raw);
    if (!record || Date.now() > Number(record.exp || 0)) {
      cache.remove(otpKey);
      return jsonOut({ ok: false, error: 'Code expired. Please request a new code.' });
    }
    if (Number(record.attempts || 0) >= OTP_MAX_ATTEMPTS) {
      cache.remove(otpKey);
      return jsonOut({ ok: false, error: 'Too many wrong attempts. Please request a new code.' });
    }

    const expectedHash = String(record.hash || '');
    const actualHash = sha256Hex(String(record.salt || '') + ':' + code);
    if (!safeEqual(actualHash, expectedHash)) {
      record.attempts = Number(record.attempts || 0) + 1;
      if (record.attempts >= OTP_MAX_ATTEMPTS) {
        cache.remove(otpKey);
        return jsonOut({ ok: false, error: 'Too many wrong attempts. Please request a new code.' });
      }
      const remSec = Math.max(30, Math.floor((record.exp - Date.now()) / 1000));
      cache.put(otpKey, JSON.stringify(record), remSec);
      const left = OTP_MAX_ATTEMPTS - record.attempts;
      return jsonOut({ ok: false, error: `Incorrect code. ${left} attempt(s) left.` });
    }

    cache.remove(otpKey);
    const accessToken = getGoogleAccessToken();
    const localId = lookupUserLocalIdByEmail(accessToken, email);
    if (!localId) {
      return jsonOut({ ok: false, error: 'Account not found.' });
    }
    updateUserPasswordByLocalId(accessToken, localId, newPassword);
    return jsonOut({ ok: true, mode: 'otp_verified' });
  } finally {
    lock.releaseLock();
  }
}

// ==================== PART 2: ONEDRIVE / SHAREPOINT / GDRIVE AUTO-SYNC ====================
function isAllowedDbUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!/^https:\/\//i.test(s)) return false;
  const m = s.match(/^https:\/\/([^\/\?#:]+)/i);
  if (!m) return false;
  const host = m[1].toLowerCase();
  return (
    host === '1drv.ms' ||
    host === 'onedrive.live.com' ||
    host === 'api.onedrive.com' ||
    host.endsWith('.sharepoint.com') ||
    host === 'drive.google.com' ||
    host === 'docs.google.com'
  );
}

function appendDownloadParam(url) {
  if (/[?&]download=1\b/i.test(url)) return url;
  return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'download=1';
}

function buildCandidateDownloadUrls(shareUrl) {
  const u = String(shareUrl || '').trim();
  const candidates = [];

  // Google Sheets -> export as XLSX
  const gsMatch = u.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i);
  if (gsMatch) {
    candidates.push(`https://docs.google.com/spreadsheets/d/${gsMatch[1]}/export?format=xlsx`);
    return candidates;
  }

  // Google Drive file link -> direct download
  const gdMatch = u.match(/^https:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=)([a-zA-Z0-9_-]+)/i);
  if (gdMatch) {
    candidates.push(`https://drive.google.com/uc?export=download&id=${gdMatch[1]}`);
    return candidates;
  }

  // OneDrive Personal (1drv.ms / onedrive.live.com) -> official shares API + ?download=1 fallback
  if (/^https:\/\/(1drv\.ms|onedrive\.live\.com)\//i.test(u)) {
    const encoded = 'u!' + base64UrlNoPad(u);
    candidates.push(`https://api.onedrive.com/v1.0/shares/${encoded}/root/content`);
    candidates.push(appendDownloadParam(u));
    return candidates;
  }

  // OneDrive for Business / SharePoint -> ?download=1
  candidates.push(appendDownloadParam(u));
  return candidates;
}

function isExcelMagicBytes(bytes) {
  if (!bytes || bytes.length < 4) return false;
  const b0 = bytes[0] & 0xff;
  const b1 = bytes[1] & 0xff;
  const b2 = bytes[2] & 0xff;
  const b3 = bytes[3] & 0xff;
  // .xlsx (ZIP): PK\x03\x04
  if (b0 === 0x50 && b1 === 0x4b) return true;
  // .xls (OLE2): D0 CF 11 E0
  if (b0 === 0xd0 && b1 === 0xcf && b2 === 0x11 && b3 === 0xe0) return true;
  return false;
}

function extractFilenameFromHeaders(headers, fallback) {
  if (headers) {
    const cd = headers['Content-Disposition'] || headers['content-disposition'] || '';
    const m = String(cd).match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
    if (m && m[1]) {
      try { return decodeURIComponent(m[1]).slice(0, 120); } catch {}
      return String(m[1]).slice(0, 120);
    }
  }
  return fallback || 'OneDrive_DataBase.xlsx';
}

function fetchExcelFromShareUrl(shareUrl) {
  if (!isAllowedDbUrl(shareUrl)) {
    throw new Error('Unsupported URL. Use an https:// link from OneDrive, SharePoint, Google Drive, or Google Sheets.');
  }
  const candidates = buildCandidateDownloadUrls(shareUrl);
  let lastInfo = '';

  for (const url of candidates) {
    const resp = UrlFetchApp.fetch(url, {
      method: 'get',
      followRedirects: true,
      muteHttpExceptions: true,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KamaSync/1.0)' }
    });
    const code = resp.getResponseCode();
    if (code >= 200 && code < 300) {
      const blob = resp.getBlob();
      const bytes = blob.getBytes();
      if (isExcelMagicBytes(bytes)) {
        if (bytes.length > MAX_XLSX_BYTES) {
          throw new Error(`Excel file is too large (${(bytes.length / 1048576).toFixed(2)} MB). Max allowed is 4 MB.`);
        }
        const headers = resp.getAllHeaders ? resp.getAllHeaders() : {};
        const fileName = extractFilenameFromHeaders(headers, blob.getName() || 'OneDrive_DataBase.xlsx');
        return { bytes: bytes, fileName: fileName };
      }
      lastInfo = `Received non-Excel content (likely a login page or preview HTML, HTTP ${code}).`;
    } else {
      lastInfo = `HTTP ${code}`;
    }
  }
  throw new Error(
    'Could not download the Excel file automatically (' + lastInfo + '). ' +
    'Set sharing permission to "Anyone with the link can view". If your company Microsoft 365 IT policy blocks public links, use a personal OneDrive, Google Drive, or Google Sheets link instead.'
  );
}

function syncOneDriveDb_(force, triggeredBy) {
  const props = PropertiesService.getScriptProperties();
  const shareUrl = String(props.getProperty('ONEDRIVE_DB_URL') || '').trim();
  if (!shareUrl) {
    return { ok: false, error: 'No OneDrive / Cloud Excel link saved yet.' };
  }

  const nowIso = new Date().toISOString();
  try {
    const { bytes, fileName } = fetchExcelFromShareUrl(shareUrl);
    const sha = sha256HexBytes(bytes);
    const lastSha = String(props.getProperty('ONEDRIVE_LAST_SHA') || '');

    if (!force && lastSha && safeEqual(sha, lastSha)) {
      props.setProperty('ONEDRIVE_LAST_CHECK', nowIso);
      props.setProperty('ONEDRIVE_LAST_ERR', '');
      return {
        ok: true,
        updated: false,
        sha256: sha,
        fileName: fileName,
        byteSize: bytes.length,
        lastCheck: nowIso
      };
    }

    const b64 = Utilities.base64Encode(bytes);
    const chunks = [];
    for (let i = 0; i < b64.length; i += RAW_CHUNK_CHARS) {
      chunks.push(b64.slice(i, i + RAW_CHUNK_CHARS));
    }

    const accessToken = getGoogleAccessToken();
    const oldMeta = firestoreGetDoc(accessToken, 'company_db', 'raw_meta');
    const oldCount = (oldMeta && oldMeta.fields && oldMeta.fields.chunkCount && Number(oldMeta.fields.chunkCount.integerValue)) || 0;

    for (let i = 0; i < chunks.length; i++) {
      firestoreSetDoc(accessToken, 'company_db', 'raw_xlsx_' + i, {
        data: { stringValue: chunks[i] }
      });
    }
    for (let j = chunks.length; j < oldCount; j++) {
      firestoreDeleteDoc(accessToken, 'company_db', 'raw_xlsx_' + j);
    }

    const version = Date.now();
    firestoreSetDoc(accessToken, 'company_db', 'raw_meta', {
      version: { integerValue: String(version) },
      sha256: { stringValue: sha },
      fileName: { stringValue: String(fileName || 'OneDrive_DataBase.xlsx') },
      byteSize: { integerValue: String(bytes.length) },
      chunkCount: { integerValue: String(chunks.length) },
      source: { stringValue: 'onedrive' },
      updatedAt: { stringValue: nowIso },
      updatedBy: { stringValue: String(triggeredBy || 'auto-sync') }
    });

    props.setProperty('ONEDRIVE_LAST_SHA', sha);
    props.setProperty('ONEDRIVE_LAST_SYNC', nowIso);
    props.setProperty('ONEDRIVE_LAST_CHECK', nowIso);
    props.setProperty('ONEDRIVE_LAST_FILE', fileName);
    props.setProperty('ONEDRIVE_LAST_ERR', '');

    return {
      ok: true,
      updated: true,
      version: version,
      sha256: sha,
      fileName: fileName,
      byteSize: bytes.length,
      chunkCount: chunks.length,
      updatedAt: nowIso
    };
  } catch (err) {
    const msg = String(err && err.message ? err.message : err);
    props.setProperty('ONEDRIVE_LAST_CHECK', nowIso);
    props.setProperty('ONEDRIVE_LAST_ERR', msg.slice(0, 400));
    return { ok: false, error: msg };
  }
}

function getOneDriveStatusObj() {
  const props = PropertiesService.getScriptProperties();
  const url = String(props.getProperty('ONEDRIVE_DB_URL') || '');
  const hasTrigger = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'scheduledOneDriveSync');
  return {
    ok: true,
    configured: Boolean(url),
    urlPreview: url ? (url.length > 60 ? url.slice(0, 60) + '…' : url) : '',
    lastCheck: props.getProperty('ONEDRIVE_LAST_CHECK') || '',
    lastSync: props.getProperty('ONEDRIVE_LAST_SYNC') || '',
    lastFile: props.getProperty('ONEDRIVE_LAST_FILE') || '',
    lastError: props.getProperty('ONEDRIVE_LAST_ERR') || '',
    autoTriggerActive: hasTrigger
  };
}

// Run this function manually via a Time-Driven Trigger (every 15 min) or setupAutoSyncTrigger()!
function scheduledOneDriveSync() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    const res = syncOneDriveDb_(false, 'auto-trigger');
    Logger.log('scheduledOneDriveSync: ' + JSON.stringify(res));
  } finally {
    lock.releaseLock();
  }
}

// Run ONCE from the Apps Script editor dropdown to enable automatic checking every 15 minutes!
function setupAutoSyncTrigger() {
  removeAutoSyncTrigger();
  ScriptApp.newTrigger('scheduledOneDriveSync')
    .timeBased()
    .everyMinutes(15)
    .create();
  Logger.log('Auto-sync trigger created: runs every 15 minutes!');
}

function removeAutoSyncTrigger() {
  const triggers = ScriptApp.getProjectTriggers();
  for (const t of triggers) {
    if (t.getHandlerFunction() === 'scheduledOneDriveSync') {
      ScriptApp.deleteTrigger(t);
    }
  }
}

// ==================== HTTP ENTRY POINTS ====================
function doGet() {
  return jsonOut({ ok: true, service: 'KAMA Mobile APP OTP + OneDrive Auto-Sync v1.1.0' });
}

function doPost(e) {
  try {
    const rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(rawBody);
    const action = String(body.action || 'request_otp').trim();

    // Admin-authenticated OneDrive sync endpoints
    if (action === 'onedrive_status') {
      verifyAdminIdToken(body.idToken);
      return jsonOut(getOneDriveStatusObj());
    }
    if (action === 'onedrive_save_and_sync') {
      const admin = verifyAdminIdToken(body.idToken);
      const url = String(body.oneDriveUrl || '').trim();
      if (!isAllowedDbUrl(url)) {
        return jsonOut({ ok: false, error: 'Please paste a valid https:// link from OneDrive, SharePoint, Google Drive, or Google Sheets.' });
      }
      const props = PropertiesService.getScriptProperties();
      props.setProperty('ONEDRIVE_DB_URL', url);
      props.setProperty('ONEDRIVE_LAST_SHA', ''); // force first check of new URL
      const res = syncOneDriveDb_(true, admin.email);
      return jsonOut(res);
    }
    if (action === 'onedrive_sync_now') {
      const admin = verifyAdminIdToken(body.idToken);
      const res = syncOneDriveDb_(Boolean(body.force), admin.email);
      return jsonOut(res);
    }
    if (action === 'onedrive_clear') {
      verifyAdminIdToken(body.idToken);
      const props = PropertiesService.getScriptProperties();
      props.deleteProperty('ONEDRIVE_DB_URL');
      props.deleteProperty('ONEDRIVE_LAST_SHA');
      props.deleteProperty('ONEDRIVE_LAST_ERR');
      return jsonOut({ ok: true, cleared: true });
    }

    // Password reset OTP endpoints
    const email = String(body.email || '').trim().toLowerCase();
    const isAllowed = email === MAIN_ADMIN_EMAIL || /^[a-z0-9._%+-]+@kamamanufacturing\.com$/.test(email);
    if (!isAllowed) {
      return jsonOut({ ok: false, error: `Only @${ALLOWED_DOMAIN} emails are allowed.` });
    }

    if (action === 'verify_otp') {
      const code = String(body.code || '').trim();
      const newPassword = String(body.newPassword || '');
      return handleVerifyOtp(email, code, newPassword);
    }

    return handleRequestOtp(email);
  } catch (err) {
    console.error('[KAMA Backend Error]', err);
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : 'Request failed right now.') });
  }
}

function testSetup() {
  const token = getGoogleAccessToken();
  Logger.log('OAuth2 Token OK! Length = ' + token.length);
  Logger.log('Remaining Gmail daily quota = ' + MailApp.getRemainingDailyQuota());
  Logger.log('OneDrive status = ' + JSON.stringify(getOneDriveStatusObj()));
}

function testOneDriveSync() {
  const res = syncOneDriveDb_(true, 'manual-test');
  Logger.log(JSON.stringify(res, null, 2));
}
