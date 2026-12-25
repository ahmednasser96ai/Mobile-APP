// ============================================================================
// KAMA Mobile APP v3.2.0 — FREE Password Reset Mailer (Google Apps Script)
// ============================================================================
// Runs 100% FREE under ahmed.nasser96.ai@gmail.com:
//   - NO Credit Card / NO Firebase Blaze Plan / NO IT / NO Node.js CLI
//   - Sends the REAL Firebase password reset link via Gmail (MailApp)
//   - If the user saved a personal Recovery Email (e.g. Gmail), sends it there
//     so Microsoft 365 filtering is bypassed 100%!
//
// SETUP:
//   1. Store your Firebase Service Account JSON inside:
//      Apps Script → Project Settings → Script Properties
//      Key:   FIREBASE_SERVICE_ACCOUNT
//      Value: <entire downloaded JSON file>
//   2. Deploy → New deployment → Web app
//      Execute as: Me (ahmed.nasser96.ai@gmail.com)
//      Who has access: Anyone
//   3. Paste the Web App URL into CUSTOM_RESET_WEBHOOK_URL in firebase-auth.js
// ============================================================================

const PROJECT_ID = 'kama-mobile-app';
const ALLOWED_DOMAIN = 'kamamanufacturing.com';
const MAIN_ADMIN_EMAIL = 'ahmed.nasser96.ai@gmail.com';
const CONTINUE_URL = 'https://ahmednasser96ai.github.io/Mobile-APP/';
const COOLDOWN_SECONDS = 120;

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
      if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) return clean;
    }
  }
  return '';
}

function generateFirebaseResetLink(accessToken, emailLower) {
  const url = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:sendOobCode`;
  const payload = {
    requestType: 'PASSWORD_RESET',
    email: emailLower,
    returnOobLink: true,
    continueUrl: CONTINUE_URL
  };
  const resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + accessToken },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  const code = resp.getResponseCode();
  const data = JSON.parse(resp.getContentText() || '{}');
  if (code !== 200) {
    const msg = (data.error && data.error.message) ? String(data.error.message) : '';
    if (msg.includes('EMAIL_NOT_FOUND') || msg.includes('USER_NOT_FOUND')) {
      return '';
    }
    throw new Error('Firebase reset link error: ' + (msg || resp.getContentText()));
  }
  return data.oobLink || '';
}

function doGet() {
  return jsonOut({ ok: true, service: 'KAMA Mobile APP Free Reset Mailer v3.2.0' });
}

function doPost(e) {
  try {
    const rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(rawBody);
    const email = String(body.email || '').trim().toLowerCase();

    const isAllowed = email === MAIN_ADMIN_EMAIL || /^[a-z0-9._%+-]+@kamamanufacturing\.com$/.test(email);
    if (!isAllowed) {
      return jsonOut({ ok: false, error: `Only @${ALLOWED_DOMAIN} emails are allowed.` });
    }

    // Per-email cooldown prevents spamming Gmail daily quota (100/day free)
    const cache = CacheService.getScriptCache();
    const coolKey = 'cool_' + Utilities.base64EncodeWebSafe(email).slice(0, 40);
    if (cache.get(coolKey)) {
      return jsonOut({ ok: false, error: 'Please wait 2 minutes before requesting another reset email.' });
    }
    cache.put(coolKey, '1', COOLDOWN_SECONDS);

    const accessToken = getGoogleAccessToken();
    const resetLink = generateFirebaseResetLink(accessToken, email);
    if (!resetLink) {
      // Do not leak whether an email exists
      return jsonOut({ ok: true, sentToRecovery: false });
    }

    const recoveryEmail = findRecoveryEmailInFirestore(accessToken, email);
    const targetEmail = recoveryEmail || email;
    const isRecovery = Boolean(recoveryEmail && recoveryEmail !== email);

    const subject = 'KAMA Mobile APP - Reset Your Password';
    const plainBody = [
      'Hello,',
      '',
      'We received a request to reset the password for your KAMA Mobile APP account:',
      email,
      '',
      'Open this link to choose a new password:',
      resetLink,
      '',
      'If you did not request this, you can safely ignore this email.',
      '',
      'Regards,',
      'KAMA Manufacturing Admin'
    ].join('\n');

    const htmlBody = `
      <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;">
        <h2 style="margin:0 0 10px;color:#0f172a;">KAMA Mobile APP — Reset Password</h2>
        <p style="color:#334155;font-size:14px;line-height:1.5;">
          We received a request to reset the password for <b>${email}</b>.
        </p>
        <p style="margin:18px 0;">
          <a href="${resetLink}" style="display:inline-block;background:#0284c7;color:#ffffff;text-decoration:none;font-weight:700;padding:11px 18px;border-radius:8px;">
            Reset Password
          </a>
        </p>
        <p style="color:#64748b;font-size:12px;line-height:1.5;">
          If the button does not work, copy this link into your browser:<br>
          <span style="word-break:break-all;">${resetLink}</span>
        </p>
        <p style="color:#94a3b8;font-size:11px;">If you did not request this change, ignore this email.</p>
      </div>
    `;

    MailApp.sendEmail({
      to: targetEmail,
      subject: subject,
      body: plainBody,
      htmlBody: htmlBody,
      name: 'KAMA Mobile APP Admin'
    });

    // Never expose recoveryEmail or resetLink in HTTP response!
    return jsonOut({ ok: true, sentToRecovery: isRecovery });
  } catch (err) {
    console.error('[KAMA Reset Error]', err);
    return jsonOut({ ok: false, error: 'Could not send reset email right now.' });
  }
}

// Run this once manually inside Apps Script Editor to verify your Service Account & Gmail auth
function testSetup() {
  const token = getGoogleAccessToken();
  Logger.log('OAuth2 Token OK! Length = ' + token.length);
  Logger.log('Remaining Gmail daily quota = ' + MailApp.getRemainingDailyQuota());
}
