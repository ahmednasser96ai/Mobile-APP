// ============================================================================
// KAMA CAD & ERP MOBILE PRO v3.0.1 — Lazy Vendor Script Loader
// ============================================================================

const _inflight = new Map();

function loadScriptOnce(src) {
  if (_inflight.has(src)) return _inflight.get(src);
  const p = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.onload = () => resolve();
    s.onerror = () => {
      _inflight.delete(src);
      reject(new Error(`Failed to load library: ${src}`));
    };
    document.head.appendChild(s);
  });
  _inflight.set(src, p);
  return p;
}

export async function ensureXlsx() {
  if (window.XLSX) return window.XLSX;
  await loadScriptOnce('./xlsx.full.min.js');
  if (!window.XLSX) {
    throw new Error('Excel library (SheetJS) is unavailable. Make sure xlsx.full.min.js is deployed in the app root folder.');
  }
  return window.XLSX;
}

export async function ensurePdfJs() {
  if (!window.pdfjsLib) {
    await loadScriptOnce('./pdf.min.js');
  }
  if (!window.pdfjsLib) {
    throw new Error('PDF.js library is unavailable. Make sure pdf.min.js and pdf.worker.min.js are deployed in the app root folder.');
  }
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.js', window.location.href).href;
  return window.pdfjsLib;
}

export async function ensureTesseract() {
  if (window.Tesseract && typeof window.Tesseract.createWorker === 'function') {
    return window.Tesseract;
  }
  await loadScriptOnce('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
  if (!window.Tesseract || typeof window.Tesseract.createWorker !== 'function') {
    throw new Error('OCR engine (Tesseract.js) could not be loaded.');
  }
  return window.Tesseract;
}
