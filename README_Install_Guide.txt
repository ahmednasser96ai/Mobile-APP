kama Mobile APP v4.1.0 (100% Free Spark Plan — No Credit Card / No IT Needed)
==============================================================================
1. Upload all root files directly to GitHub (ahmednasser96ai/Mobile-APP).
   - Note: Includes the new i18n.js file for Arabic/English (RTL/LTR) support.
   - NO changes needed in Google Apps Script (your existing v4.0.0 live URL stays the same!).
2. Update Firestore Security Rules (required for per-user Cloud Sync & shared Company DB):
   - Firebase Console -> Firestore Database -> Rules -> paste server_setup/firestore.rules -> Publish.
3. After uploading to GitHub, open the app and tap "Update App / Clear Cache" once.
4. What's new in v4.1.0:
   - Removed ALL pricing fields, unit price inputs, totals, EGP/VAT lines, and WhatsApp pricing output.
   - Restored optional Personal Recovery Email on signup (since plain-text 6-digit OTP now arrives cleanly at @kamamanufacturing.com).
   - Strict per-user storage isolation (orders, history, and preferences are scoped by user UID and cleared on sign-out).
   - Private per-user Cloud Sync (orders & settings) + centralized Admin-published Company SAP DB (chunked for free Firestore limits).
   - Bilingual Arabic / English toggle (RTL / LTR) with pre-login persistence.
   - Password visibility eye toggles, Android Share Target (share Excel/PDF/image straight into the app), Camera capture button, and haptic feedback.
   - Automatic Accessories / BOM estimator (splice plates, bolts, support brackets, cover clamps — zero pricing).
   - Missing SAP Code Request exporter (Excel & WhatsApp text with suggested 40-char SAP names).
   - Upgraded History (up to 100 orders, search, Draft/Sent/Approved/Rejected status & notes), Quick Technical Spec Guide, Red Admin badge for pending reset requests, and remembers last active tab.
   - Keeps all standing rules: Delete button untouched, no yellow .sec-note boxes in Admin, no desktop PO JSON export.
