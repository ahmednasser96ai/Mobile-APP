// ============================================================================
// KAMA Mobile APP — Optional Firebase Cloud Function (v2)
// Automatically sends real Gmail-signed Password Reset emails from
// ahmed.nasser96.ai@gmail.com (NEVER put your Gmail password in GitHub/HTML!).
//
// Dependencies (inside your Firebase functions/package.json):
//   "firebase-admin": "^12.0.0",
//   "firebase-functions": "^5.0.0",
//   "nodemailer": "^6.9.14"
//
// Store your Gmail 16-char App Password securely in Secret Manager:
//   firebase functions:secrets:set GMAIL_APP_PASSWORD
// ============================================================================
const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const nodemailer = require('nodemailer');

admin.initializeApp();

const GMAIL_APP_PASSWORD = defineSecret('GMAIL_APP_PASSWORD');
const SENDER_EMAIL = 'ahmed.nasser96.ai@gmail.com';
const ALLOWED_DOMAIN = 'kamamanufacturing.com';
const ALLOWED_ORIGINS = new Set([
  'https://ahmednasser96ai.github.io',
  'http://127.0.0.1:8787',
  'http://localhost:8787'
]);

exports.sendCompanyPasswordReset = onRequest(
  {
    region: 'europe-west1',
    secrets: [GMAIL_APP_PASSWORD],
    cors: false,
    maxInstances: 5
  },
  async (req, res) => {
    const origin = req.headers.origin || '';
    if (ALLOWED_ORIGINS.has(origin)) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Vary', 'Origin');
    }
    res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.status(204).send('');
      return;
    }
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed.' });
      return;
    }

    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    const isAllowed = email === SENDER_EMAIL || /^[a-z0-9._%+-]+@kamamanufacturing\.com$/.test(email);
    if (!isAllowed) {
      res.status(400).json({ error: `Only @${ALLOWED_DOMAIN} emails are allowed.` });
      return;
    }

    try {
      // Generate the real Firebase reset link using Admin SDK
      const resetLink = await admin.auth().generatePasswordResetLink(email, {
        url: 'https://ahmednasser96ai.github.io/Mobile-APP/'
      });

      const transporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: {
          user: SENDER_EMAIL,
          pass: GMAIL_APP_PASSWORD.value()
        }
      });

      await transporter.sendMail({
        from: `"KAMA Mobile APP Admin" <${SENDER_EMAIL}>`,
        to: email,
        subject: 'KAMA Mobile APP - Reset Your Password',
        text: [
          'Hello,',
          '',
          'We received a request to reset your KAMA Mobile APP password.',
          'Open the link below to set a new password:',
          resetLink,
          '',
          'If you did not request this, you can safely ignore this email.',
          '',
          'Regards,',
          'KAMA Manufacturing Admin'
        ].join('\n'),
        html: `
          <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;">
            <h2 style="margin:0 0 10px;color:#0f172a;">KAMA Mobile APP — Password Reset</h2>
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
            <p style="color:#94a3b8;font-size:11px;">If you did not request this change, you can ignore this email.</p>
          </div>
        `
      });

      res.status(200).json({ ok: true });
    } catch (err) {
      // Avoid leaking whether an email exists to unauthenticated callers
      if (err && err.code === 'auth/user-not-found') {
        res.status(200).json({ ok: true });
        return;
      }
      console.error('[ResetEmailError]', err);
      res.status(500).json({ error: 'Unable to send reset email right now.' });
    }
  }
);
