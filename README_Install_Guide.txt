kama Mobile APP v5.0.0 (100% Free Spark Plan — No Credit Card / No IT Needed)
==============================================================================
1. Upload all root files directly to GitHub (ahmednasser96ai/Mobile-APP).
   - If upgrading from v4.0.0, make sure the new i18n.js file is uploaded too.
   - NO changes needed in Google Apps Script (your existing live URL stays the same!).
   - NO changes needed in Firestore Rules if you already published the v4.1.0 rules.
     (If upgrading from v4.0.0 or older, paste server_setup/firestore.rules into
      Firebase Console -> Firestore Database -> Rules -> Publish.)
2. After uploading to GitHub, open the app and tap "Update App / Clear Cache" once.
3. What's new in v5.0.0:
   - Redesigned clean, responsive header bar: logo sits neatly beside single-line
     "kama mobile APP" and "Construction Sector" with zero stacking on mobile.
   - Smarter Centralized Company SAP DB sync:
     * New users with no local DB auto-download the Company DB automatically.
     * Existing users get a toast notification + blue indicator ring on the top
       DB chip whenever Admin publishes a newer version.
     * Clearing local DB resets db_cloud_ver so updates appear immediately again.
   - Fixed Arabic RTL email suffix bidi formatting in login/signup label.
   - Keeps all v4.1.0 features (zero pricing anywhere, optional recovery email,
     per-user isolated Cloud Sync, AR/EN RTL, password eye toggles, BOM estimator,
     Missing SAP Request exporter, 100-order History with status & notes, Spec Guide,
     Android Share Target, Camera button, Delete button untouched, no yellow Admin notes).
