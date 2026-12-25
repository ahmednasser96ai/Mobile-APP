// ============================================================================
// KAMA CAD & ERP MOBILE PRO v3.0.0 — Enhanced PDF & Image OCR Extractor
// ============================================================================
import { parseNum, normalizeDigits, tryDetectOrderHeader, isHeaderNoise, isFooterBoundary } from './engine.js';
import { ensurePdfJs, ensureTesseract } from './vendor-loader.js';

function hasArabicText(str) {
  return /[\u0600-\u06FF]/.test(String(str || ''));
}

export function joinCellTokens(tokens) {
  if (!tokens || tokens.length === 0) return '';
  if (tokens.length === 1) return tokens[0];
  const anyArabic = tokens.some(hasArabicText);
  if (!anyArabic) {
    return tokens.join(' ').replace(/\s+/g, ' ').trim();
  }
  const chunks = [];
  for (const tok of tokens) {
    if (!hasArabicText(tok)) {
      const prev = chunks[chunks.length - 1];
      if (prev && !prev.rtl) prev.parts.push(tok);
      else chunks.push({ rtl: false, parts: [tok] });
    } else {
      chunks.push({ rtl: true, parts: [tok] });
    }
  }
  return chunks.reverse().map(c => c.parts.join(' ')).join(' ').replace(/\s+/g, ' ').trim();
}

function groupIntoLines(items, tol = 3.6) {
  const sorted = [...items].sort((a, b) => (Math.abs(b.y - a.y) > tol ? b.y - a.y : a.x - b.x));
  const lines = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(it.y - last.y) <= tol) last.items.push(it);
    else lines.push({ y: it.y, items: [it] });
  }
  return lines;
}

function isCatalogItemText(txt) {
  return /\b(?:cable\s*tray|tray|trunk|duct|cover|elbow|tee|cross|reducer|c-?channel|channel|threaded\s*rod|acmon|ladder)\b/i.test(txt);
}

/**
 * Enhances an image or PDF canvas before OCR:
 * - Upscales small images for sharper decimal dots (e.g. 1.25 / 1.5)
 * - Converts to grayscale
 * - Stretches contrast & applies light adaptive binarization to suppress shadows/paper grain
 */
function preprocessCanvasForOcr(sourceCanvas) {
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  // Upscale small mobile photos slightly so digits are crisp for Tesseract
  const scale = srcW < 1200 ? Math.min(2.0, 1600 / Math.max(1, srcW)) : 1.0;
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, 0, 0, w, h);

  try {
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    // 1. Grayscale conversion + histogram bounds (1st & 99th percentile approximation)
    let sum = 0;
    const hist = new Uint32Array(256);
    const totalPx = w * h;
    for (let i = 0; i < d.length; i += 4) {
      const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      d[i] = d[i + 1] = d[i + 2] = g;
      hist[g]++;
      sum += g;
    }

    const lowCut = totalPx * 0.01;
    const highCut = totalPx * 0.99;
    let acc = 0, minG = 0, maxG = 255;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (acc >= lowCut) { minG = i; break; }
    }
    acc = 0;
    for (let i = 255; i >= 0; i--) {
      acc += hist[i];
      if (acc >= totalPx - highCut) { maxG = i; break; }
    }
    const range = Math.max(20, maxG - minG);
    const meanG = sum / Math.max(1, totalPx);
    // Soft threshold slightly below mean for clean text on shadowed paper
    const thr = Math.max(115, Math.min(205, meanG * 0.88));

    // 2. Contrast stretch + soft binarization (preserves thin decimal points)
    for (let i = 0; i < d.length; i += 4) {
      let v = ((d[i] - minG) * 255) / range;
      v = v < 0 ? 0 : (v > 255 ? 255 : v);
      if (v > thr + 22) v = 255;
      else if (v < thr - 35) v = 0;
      else v = Math.round(((v - (thr - 35)) / 57) * 255);
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Return upscaled canvas even if pixel buffer read fails
  }
  return out;
}

async function fileToCanvas(file) {
  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(file);
    try {
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      c.getContext('2d').drawImage(bmp, 0, 0);
      return c;
    } finally {
      try { bmp.close(); } catch {}
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const el = new Image();
      el.onload = () => res(el);
      el.onerror = rej;
      el.src = url;
    });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    c.getContext('2d').drawImage(img, 0, 0);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function extractQuotationPageRows(rawItems, pageIsRtl) {
  const lines = groupIntoLines(rawItems, 3.6);
  let headerY = -Infinity;
  let footerY = -Infinity;
  let descX = 75;
  let qtyMinX = 430;
  let foundHeader = false;
  let dimX = null;

  for (const ln of lines) {
    const txt = ln.items.map(i => i.str).join(' ').toLowerCase();
    if (!foundHeader && (txt.includes('item description') || (txt.includes('sn') && txt.includes('qty')))) {
      headerY = ln.y - 4;
      foundHeader = true;
      // Column centres of Width / Height / Thickness (may sit on a neighbouring header line)
      const mid = re => { const t = rawItems.find(i => Math.abs(i.y - ln.y) <= 14 && re.test(i.str)); return t ? t.x + t.w / 2 : null; };
      const cx = [mid(/^width$/i), mid(/^height$/i), mid(/^thickness$/i)];
      if (cx.every(v => v !== null)) dimX = cx;
      const dTok = ln.items.find(i => /description/i.test(i.str));
      const qTok = ln.items.find(i => /^qty$/i.test(i.str.trim()));
      const pTok = ln.items.find(i => /unit\s*price/i.test(i.str));
      if (dTok) descX = dTok.x - 10;
      if (qTok) qtyMinX = qTok.x - 18;
      else if (pTok) qtyMinX = pTok.x - 65;
    } else if (foundHeader && (txt.includes('terms & condition') || txt.includes('total price with 14% vat') || txt.includes('payment terms'))) {
      footerY = ln.y;
      break;
    }
  }

  if (!foundHeader) {
    const hasItems = rawItems.some(i => isCatalogItemText(i.str));
    if (!hasItems) return null;
    headerY = Infinity;
    footerY = -Infinity;
  }

  const bodyItems = rawItems.filter(it => it.y < headerY && it.y > footerY);
  if (bodyItems.length === 0) return null;

  const minX = Math.min(...bodyItems.map(i => i.x));
  const snMaxX = Math.max(descX, minX + 45);

  // "32 Threaded Rod M12" can arrive as one text item: split the serial from the name
  for (const it of [...bodyItems]) {
    const m = it.x <= snMaxX && it.str.match(/^(\d{1,3})\s+([A-Za-z\u0600-\u06FF].*)$/);
    if (m) {
      it.str = m[1]; it.w = m[1].length * 5;
      bodyItems.push({ x: it.x + 16, y: it.y, w: m[2].length * 4, str: m[2] });
    }
  }

  const rawAnchors = bodyItems
    .filter(it => it.x <= snMaxX && /^\d{1,3}$/.test(normalizeDigits(it.str).trim()))
    .map(it => ({ sn: parseInt(normalizeDigits(it.str).trim(), 10), x: it.x, y: it.y }))
    .filter(a => a.sn >= 1 && a.sn <= 250)
    .sort((a, b) => b.y - a.y);

  const anchors = [];
  for (const a of rawAnchors) {
    const prev = anchors[anchors.length - 1];
    if (prev && Math.abs(prev.y - a.y) <= 5) continue;
    anchors.push(a);
  }

  const rows = [];

  if (anchors.length >= 2) {
    for (let i = 0; i < anchors.length; i++) {
      const cur = anchors[i];
      const next = anchors[i + 1];
      // Text is vertically centred on the SN, so split halfway between neighbouring serials
      const prev = anchors[i - 1];
      const up = prev ? (prev.y - cur.y) / 2 : (next ? (cur.y - next.y) / 2 : 30);
      const yTop = cur.y + Math.min(up, 45);
      const yBot = Math.max(footerY, next ? (cur.y + next.y) / 2 : cur.y - Math.min(up, 45));

      const block = bodyItems.filter(it => it.y <= yTop && it.y > yBot);
      if (!block.length) continue;

      const descMaxX = dimX ? dimX[0] - (dimX[1] - dimX[0]) / 2 : qtyMinX;
      const descTokens = block.filter(it => it.x > cur.x + 8 && it.x < descMaxX);
      const dims = (dimX || [null, null, null]).map((c, n) => {
        if (c === null) return '';
        const half = (dimX[1] - dimX[0]) / 2;
        const hit = block.find(it => Math.abs(it.x + it.w / 2 - c) < half && /^\d+(?:\.\d+)?$/.test(normalizeDigits(it.str).trim()));
        return hit ? normalizeDigits(hit.str).trim() : '';
      });
      const dLines = groupIntoLines(descTokens, 3.2);
      const desc = dLines.map(dl => joinCellTokens(dl.items.map(t => t.str))).join(' ').replace(/\s+/g, ' ').trim();
      if (!desc || isHeaderNoise(desc)) continue;

      let unit = '';
      let qty = '';
      const rightItems = block.filter(it => it.x >= (dimX ? dimX[2] + (dimX[1] - dimX[0]) / 2 : qtyMinX - 25)).sort((a, b) => a.x - b.x);
      for (const it of rightItems) {
        const s = normalizeDigits(it.str).trim();
        if (/^(pcs?|ea|nos?|set|m|mt|m\.t|kg|roll|box)$/i.test(s)) {
          unit = s.toUpperCase();
        } else if (/^\d+(?:[.,]\d+)?$/.test(s)) {
          const n = parseNum(s);
          if (n > 0 && n <= 100000 && !qty) qty = s;
        }
      }
      rows.push([String(cur.sn), desc, ...dims, unit, qty]);
    }
  }

  if (rows.length === 0) {
    const lineGroups = groupIntoLines(bodyItems, 3.4);
    let sn = 1;
    for (const lg of lineGroups) {
      const ordered = pageIsRtl ? [...lg.items].reverse() : lg.items;
      const full = ordered.map(t => t.str).join(' ').replace(/\s+/g, ' ').trim();
      if (!full || isHeaderNoise(full) || isFooterBoundary(full)) continue;
      if (isCatalogItemText(full) || /\b(?:width|thickness|mm|pcs?)\b/i.test(full)) {
        rows.push([String(sn++), full, '', '', '', '', '']);
      }
    }
  }

  if (rows.length === 0) return null;
  return [['SN', 'Item Description', 'Width', 'Height', 'Thickness', 'Unit', 'Qty'], ...rows];
}

/**
 * Runs Tesseract.js OCR with pre-processed canvas and returns:
 * { text, avgConfidence, lowConfLines: [{ text, confidence }] }
 */
async function runOcrOnCanvas(rawCanvas, onStatus, sharedWorker = null) {
  const enhanced = preprocessCanvasForOcr(rawCanvas);
  let worker = sharedWorker;
  let ownsWorker = false;
  if (!worker) {
    const Tesseract = await ensureTesseract();
    worker = await Tesseract.createWorker(['eng', 'ara'], 1, {
      logger: m => {
        if (typeof onStatus === 'function' && m && m.status) {
          const pct = typeof m.progress === 'number' ? ` (${Math.round(m.progress * 100)}%)` : '';
          onStatus(`OCR: ${m.status}${pct}`);
        }
      }
    });
    ownsWorker = true;
  }
  try {
    const { data } = await worker.recognize(enhanced);
    const text = String((data && data.text) || '').trim();
    const avgConfidence = typeof data?.confidence === 'number' ? Math.round(data.confidence) : null;
    const rawLines = Array.isArray(data?.lines) ? data.lines : [];
    const lowConfLines = rawLines
      .filter(ln => typeof ln.confidence === 'number' && ln.confidence < 72 && String(ln.text || '').trim().length >= 3)
      .map(ln => ({
        text: String(ln.text || '').trim(),
        confidence: Math.round(ln.confidence)
      }));
    return { text, avgConfidence, lowConfLines };
  } finally {
    if (ownsWorker && worker) {
      try { await worker.terminate(); } catch {}
    }
  }
}

/**
 * Public OCR helper for image files (.png, .jpg, .jpeg, .webp, .bmp).
 * Returns { text, avgConfidence, lowConfLines }
 */
export async function extractTextFromImageFile(file, onStatus) {
  if (!file) return { text: '', avgConfidence: null, lowConfLines: [] };
  const canvas = await fileToCanvas(file);
  return await runOcrOnCanvas(canvas, onStatus);
}

async function ocrPdfPages(pdf, onProgress, pageNumbers = null) {
  const texts = [];
  const lowConfLines = [];
  const confList = [];
  const stillFailed = [];
  const scale = 2.2;
  const targetPages = Array.isArray(pageNumbers) && pageNumbers.length > 0
    ? pageNumbers
    : Array.from({ length: pdf.numPages }, (_, i) => i + 1);

  let sharedWorker = null;
  let lastProgressLabel = '';
  try {
    const Tesseract = await ensureTesseract();
    sharedWorker = await Tesseract.createWorker(['eng', 'ara'], 1, {
      logger: m => {
        if (typeof onProgress === 'function' && m && m.status) {
          const pct = typeof m.progress === 'number' ? ` (${Math.round(m.progress * 100)}%)` : '';
          onProgress(`${lastProgressLabel}OCR: ${m.status}${pct}`);
        }
      }
    });

    for (let idx = 0; idx < targetPages.length; idx++) {
      const p = targetPages[idx];
      lastProgressLabel = `Page ${p}/${pdf.numPages} • `;
      if (typeof onProgress === 'function') {
        onProgress(`OCR page ${p} (${idx + 1}/${targetPages.length})...`);
      }
      try {
        const page = await pdf.getPage(p);
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d');
        await page.render({ canvasContext: ctx, viewport }).promise;
        const res = await runOcrOnCanvas(canvas, null, sharedWorker);
        if (res.text) texts.push(res.text);
        if (typeof res.avgConfidence === 'number') confList.push(res.avgConfidence);
        if (res.lowConfLines.length) lowConfLines.push(...res.lowConfLines);
        if (!res.text) stillFailed.push(p);
      } catch {
        stillFailed.push(p);
      }
    }
  } finally {
    if (sharedWorker) {
      try { await sharedWorker.terminate(); } catch {}
    }
  }

  const avgConfidence = confList.length > 0
    ? Math.round(confList.reduce((a, b) => a + b, 0) / confList.length)
    : null;
  return { text: texts.join('\n').trim(), avgConfidence, lowConfLines, stillFailed };
}

export async function extractPdfToTableRows(arrayBuffer, onProgress) {
  const pdfjsLib = await ensurePdfJs();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;
  const allRows = [];
  const rawTextLines = [];
  let headerColsX = null;
  let pageIsRtl = false;
  const missedPages = [];

  try {
    for (let p = 1; p <= pdf.numPages; p++) {
      if (typeof onProgress === 'function') {
        onProgress(p, pdf.numPages);
      }
      try {
        const page = await pdf.getPage(p);
        const tc = await page.getTextContent();
        const rawItems = tc.items
          .filter(it => it.str && it.str.trim())
          .map(it => ({
            x: it.transform[4],
            y: it.transform[5],
            w: it.width || it.str.length * 4,
            str: it.str.trim()
          }));

        if (rawItems.length === 0) { missedPages.push(p); continue; }

        const pageSample = rawItems.map(i => i.str).join(' ');
        rawTextLines.push(pageSample);
        const arChars = (pageSample.match(/[\u0600-\u06FF]/g) || []).length;
        const enChars = (pageSample.match(/[A-Za-z]/g) || []).length;
        pageIsRtl = arChars > enChars && arChars > 12;

        const quotRows = extractQuotationPageRows(rawItems, pageIsRtl);
        if (quotRows && quotRows.length > 0) {
          allRows.push(...quotRows);
          continue;
        }

        const vlines = groupIntoLines(rawItems, 2.8);
        const cellLines = vlines.map(vl => {
          vl.items.sort((a, b) => a.x - b.x);
          const rawCells = [];
          let cur = { x0: vl.items[0].x, x1: vl.items[0].x + vl.items[0].w, tokens: [vl.items[0].str] };
          for (let k = 1; k < vl.items.length; k++) {
            const it = vl.items[k];
            if (it.x - cur.x1 > 12) {
              rawCells.push(cur);
              cur = { x0: it.x, x1: it.x + it.w, tokens: [it.str] };
            } else {
              cur.tokens.push(it.str);
              cur.x1 = Math.max(cur.x1, it.x + it.w);
            }
          }
          rawCells.push(cur);
          return {
            y: vl.y,
            cells: rawCells.map(c => ({ x0: c.x0, x1: c.x1, txt: joinCellTokens(c.tokens) }))
          };
        });

        let hdrY = -1;
        for (let i = 0; i < cellLines.length; i++) {
          const joined = cellLines[i].cells.map(c => c.txt).join(' ').toLowerCase();
          if ((joined.includes('description') || joined.includes('توصيف') || joined.includes('المواصفات') || joined.includes('الوصف')) &&
              (joined.includes('width') || joined.includes('qty') || joined.includes('unit') || joined.includes('الكمية') || joined.includes('العرض'))) {
            const hCells = [...cellLines[i].cells];
            if (i > 0 && Math.abs(cellLines[i - 1].y - cellLines[i].y) <= 16) hCells.push(...cellLines[i - 1].cells);
            if (i + 1 < cellLines.length && Math.abs(cellLines[i].y - cellLines[i + 1].y) <= 16) hCells.push(...cellLines[i + 1].cells);
            hCells.sort((a, b) => a.x0 - b.x0);
            const buckets = [];
            for (const hc of hCells) {
              const b = buckets.find(bk => Math.abs(bk.x0 - hc.x0) < 28 || (hc.x0 >= bk.x0 - 8 && hc.x0 <= bk.x1 + 8));
              if (b) {
                b.txt += ' ' + hc.txt;
                b.x0 = Math.min(b.x0, hc.x0);
                b.x1 = Math.max(b.x1, hc.x1);
              } else {
                buckets.push({ x0: hc.x0, x1: hc.x1, txt: hc.txt });
              }
            }
            buckets.sort((a, b) => a.x0 - b.x0);
            if (tryDetectOrderHeader(buckets.map(b => b.txt))) {
              headerColsX = buckets;
              allRows.push(buckets.map(b => b.txt));
              hdrY = cellLines[i].y - 12;
              break;
            }
          }
        }

        if (headerColsX && headerColsX.length >= 4) {
          const map = tryDetectOrderHeader(headerColsX.map(b => b.txt));
          const boundaries = headerColsX.map((b, idx) =>
            idx === 0 ? -9999 : (headerColsX[idx - 1].x1 + b.x0) / 2
          );
          const getColIdx = cell => {
            const cx = (cell.x0 + cell.x1) / 2;
            const probeX = /^[\d.,]+$/.test(normalizeDigits(cell.txt).trim())
              ? cx
              : (cell.x0 + Math.min(10, (cell.x1 - cell.x0) * 0.25));
            for (let c = boundaries.length - 1; c >= 0; c--) {
              if (probeX >= boundaries[c]) return c;
            }
            return 0;
          };

          const dataLines = cellLines.filter(cl => hdrY < 0 || cl.y < hdrY);
          let pendingDesc = [];
          let activeRow = null;
          const flushActive = () => {
            if (activeRow) {
              allRows.push(activeRow);
              activeRow = null;
            }
          };

          for (const cl of dataLines) {
            const orderedCells = pageIsRtl ? [...cl.cells].reverse() : cl.cells;
            const fullTxt = orderedCells.map(c => c.txt).join(' ');
            if (isFooterBoundary(fullTxt)) { flushActive(); break; }
            if (isHeaderNoise(fullTxt) && !/^[·•(]/.test(fullTxt.trim())) continue;

            const mapped = new Array(headerColsX.length).fill('');
            for (const cell of cl.cells) {
              const ci = getColIdx(cell);
              mapped[ci] = mapped[ci] ? (mapped[ci] + ' ' + cell.txt) : cell.txt;
            }
            const snVal = map.ColSn >= 0 ? normalizeDigits(mapped[map.ColSn]).trim() : '';
            const wVal = map.ColW >= 0 ? mapped[map.ColW].trim() : '';
            const qVal = map.ColQty >= 0 ? normalizeDigits(mapped[map.ColQty]).trim() : '';
            const uVal = map.ColUnit >= 0 ? mapped[map.ColUnit].trim() : '';
            const dVal = map.ColDesc >= 0 ? mapped[map.ColDesc].trim() : '';

            const isNumericAnchor =
              /^\d{1,3}$/.test(snVal) ||
              (parseNum(wVal) >= 30 && (qVal || uVal)) ||
              (qVal && /^(M|MT|EA|PC|PCS|SET|NO|NOS)$/i.test(uVal));

            if (isNumericAnchor) {
              flushActive();
              if (pendingDesc.length) {
                mapped[map.ColDesc] = (pendingDesc.join(' ') + ' ' + dVal).trim();
                pendingDesc = [];
              }
              activeRow = mapped;
            } else if (dVal) {
              const isTail = /^[·•(\-*]|^(material|width|length|and\s|with\s|complete|splices|plates|bolts|nuts|washers|electrostatic)/i.test(dVal);
              if (activeRow && isTail) {
                activeRow[map.ColDesc] = (activeRow[map.ColDesc] + ' ' + dVal).trim();
              } else {
                flushActive();
                pendingDesc.push(dVal);
              }
            }
          }
          flushActive();
        } else {
          for (const cl of cellLines) {
            const orderedCells = pageIsRtl ? [...cl.cells].reverse() : cl.cells;
            allRows.push(orderedCells.map(c => c.txt));
          }
        }
      } catch {
        missedPages.push(p);
        // Isolate per-page errors
      }
    }

    const totalNativeChars = rawTextLines.join('').replace(/\s+/g, '').length;
    if (allRows.length === 0 || totalNativeChars < 40) {
      const ocrRes = await ocrPdfPages(pdf, statusMsg => {
        if (typeof onProgress === 'function') onProgress(statusMsg, 0, true);
      });
      return {
        rows: allRows,
        ocrText: ocrRes.text,
        extraOcrText: '',
        usedOcr: Boolean(ocrRes.text),
        avgConfidence: ocrRes.avgConfidence,
        lowConfLines: ocrRes.lowConfLines,
        missedPages: ocrRes.stillFailed || []
      };
    }

    if (missedPages.length > 0) {
      const ocrRes = await ocrPdfPages(pdf, statusMsg => {
        if (typeof onProgress === 'function') onProgress(statusMsg, 0, true);
      }, missedPages);
      return {
        rows: allRows,
        ocrText: rawTextLines.join('\n'),
        extraOcrText: ocrRes.text,
        usedOcr: Boolean(ocrRes.text),
        avgConfidence: ocrRes.avgConfidence,
        lowConfLines: ocrRes.lowConfLines,
        missedPages: ocrRes.stillFailed || []
      };
    }

    return { rows: allRows, ocrText: rawTextLines.join('\n'), extraOcrText: '', usedOcr: false, avgConfidence: null, lowConfLines: [], missedPages: [] };
  } finally {
    try { await pdf.destroy(); } catch {}
  }
}
