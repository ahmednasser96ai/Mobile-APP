kama mobile APP (Construction Sector) v1.0.13 — Deployment & Usage Guide
=====================================================

1. Deploying / Updating on GitHub Pages:
   - Upload the updated files to your GitHub repository root (index.html, styles.css, sw.js, js/, README_Install_Guide.txt).
   - Wait ~1 minute for GitHub Pages to publish, then open the app on your phone and tap "Update Now".

2. What's New in v1.0.10:
   - Pasted SAP names are no longer dropped; serial numbers are not read as sizes.
   - Fixed C-Channel height and Cross Cover width; PDF unread pages are reported.
   - Unit price now saves from the edit dialog; prices added to Excel/CSV.
   - A failed import no longer wipes the current order; replaced orders go to History.
   - SAP short names (HT/HC/HE/CR W...) are recognised.

   Previous (v1.0.8):
   - [OCR Image Pre-Processing] Automatic upscaling, grayscale conversion, contrast stretching, and soft binarization on images and scanned PDF pages before Tesseract.js OCR runs, improving decimal/dimension clarity (1.25, 1.5, 2.0).
   - [OCR Confidence Warnings] Measures per-line and overall OCR confidence; low-confidence items (< 72%) are automatically flagged with `CHECK: OCR` so you can quickly verify them in the Orders list.
   - [No Extra ERP Complexity] Focused purely on fast mobile order reading, matching, pricing, and CAD calculation.
