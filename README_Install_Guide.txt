kama Mobile APP v3.0.1 (Production Release — Flat Phone-Ready Structure)
======================================================================
1. All app files sit directly in the repository root (no subfolders required for GitHub Pages).
   Note: server_setup/ and RESET_EMAIL_SETUP_AR.md are optional backend helpers for Firebase.
2. What's fixed and improved in v3.0.1:
   - Fixed broken HTML (<div id="authOverlay"> moved cleanly inside <body>) and removed dead orphan approval buttons.
   - Fixed undefined CSS variable var(--card) -> var(--surface) on the login card.
   - Added Forgot Password Microsoft 365 Quarantine guidance + Admin Password Reset Requests panel + mailto fallback.
   - Added ready-to-deploy Firebase Cloud Function template (server_setup/reset-email-function.js) to send real Gmail-signed reset emails from ahmed9696nasser@gmail.com safely via Secret Manager.
   - Added strict Firestore Security Rules template (server_setup/firestore.rules).
   - Fixed offline fallback in firebase-auth.js so permission-denied errors are never silently bypassed.
   - Reused a single Tesseract OCR worker across all scanned PDF pages (much faster, less mobile data).
   - Updated Service Worker (v3.0.1) to use network-first for HTML/manifest so future updates land cleanly.
   - Fixed stale vendor/ error messages, duplicate Admin text, deprecated reload(true), and engine.test.mjs imports.
   - Kept Delete user button behavior unchanged and kept mobile app independent of desktop PO JSON export.
