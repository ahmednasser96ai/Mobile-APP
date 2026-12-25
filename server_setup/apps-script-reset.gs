// ============================================================================
// KAMA Mobile APP v4.0.0 — FREE Plain-Text 6-Digit OTP Reset Mailer (Apps Script)
// ============================================================================
// Runs 100% FREE under ahmed.nasser96.ai@gmail.com:
//   - NO Credit Card / NO Firebase Blaze Plan / NO IT / NO Node.js CLI
//   - Sends a PURE PLAIN-TEXT 6-digit verification code (NO links, NO HTML,
//     NO brand spoofing in sender name) so Microsoft 365 anti-phishing / Safe Links
//     filters are far less likely to quarantine it!
//   - If the user has a personal Recovery Email (e.g. Gmail), sends it there
//     for 100% guaranteed delivery.
//   - Verifies the code server-side (salted SHA-256 hash, 10-min TTL, max 5
//     attempts, LockService anti-race) and updates the password via Firebase
//     Identity Toolkit REST API (accounts:lookup + accounts:update).
//
// SETUP (updating an existing deployment keeps the EXACT SAME /exec URL!):
//   Deploy -> Manage deployments -> Edit (pencil) -> Version: New version -> Deploy
// ============================================================================

const PROJECT_ID = 'kama-mobile-app';
const ALLOWED_DOMAIN = 'kamamanufacturing.com';
const MAIN_ADMIN_EMAIL = 'ahmed.nasser96.ai@gmail.com';
const COOLDOWN_SECONDS = 120;
const OTP_TTL_SECONDS = 600;
const OTP_MAX_ATTEMPTS = 5;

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

function doGet() {
  return jsonOut({ ok: true, service: 'KAMA Mobile APP Plain-Text OTP Mailer v4.0.0' });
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
    // Do not leak whether an account exists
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

  // Pure plain text, NO links, NO HTML, NO brand spoofing in display name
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

  // Never expose recoveryEmail or code in HTTP response!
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

    // Consume OTP immediately (single-use)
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

function doPost(e) {
  try {
    const rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(rawBody);
    const action = String(body.action || 'request_otp').trim();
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
    console.error('[KAMA Reset Error]', err);
    return jsonOut({ ok: false, error: 'Could not complete password reset right now.' });
  }
}

function testSetup() {
  const token = getGoogleAccessToken();
  Logger.log('OAuth2 Token OK! Length = ' + token.length);
  Logger.log('Remaining Gmail daily quota = ' + MailApp.getRemainingDailyQuota());
}
