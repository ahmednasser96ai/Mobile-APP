// ============================================================================
// kama Mobile APP v3.0.0 — Pure Core Engine (Zero DOM Dependencies)
// ============================================================================
import {
  APP_VERSION,
  COVER_MAP,
  W2_KINDS,
  ANGLE_KINDS,
  RADIUS_KINDS,
  LENGTH_KINDS,
  KNOWN_RAL_CODES,
  DESKTOP_JSON_FIELDS
} from './catalog.js';

// ---------------- Safe HTML Escaping ----------------
export function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ---------------- Digit Normalization & Numbers ----------------
const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_ARABIC = '۰۱۲۳۴۵۶۷۸۹';

export function normalizeDigits(raw) {
  if (raw === null || raw === undefined) return '';
  let out = String(raw);
  out = out.replace(/[٠-٩]/g, ch => String(ARABIC_INDIC.indexOf(ch)));
  out = out.replace(/[۰-۹]/g, ch => String(EASTERN_ARABIC.indexOf(ch)));
  out = out.replace(/٫/g, '.').replace(/٬/g, ',');
  return out;
}

export function parseNum(s) {
  if (s === null || s === undefined || s === '') return 0;
  if (typeof s === 'number') return Number.isFinite(s) ? Math.round(s * 1000) / 1000 : 0;
  const cl = normalizeDigits(s).trim().replace(/,/g, '');
  if (!cl) return 0;
  if (/^[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?$/.test(cl)) {
    const f = Number(cl);
    return Number.isFinite(f) ? Math.round(f * 1000) / 1000 : 0;
  }
  const m = cl.match(/[-+]?\d+(?:\.\d+)?/);
  if (!m) return 0;
  const v = parseFloat(m[0]);
  return Number.isFinite(v) ? Math.round(v * 1000) / 1000 : 0;
}

export function fmtNum(v) {
  if (v === null || v === undefined || !Number.isFinite(Number(v)) || Number(v) === 0) return '0';
  return String(Math.round(Number(v) * 1000) / 1000);
}

// ---------------- Finish & Kind Helpers ----------------
export function normalizeFinish(s) {
  if (!s) return '';
  const orig = normalizeDigits(s).toUpperCase().trim();
  const compact = orig.replace(/[\s.\-]/g, '');
  if (compact === 'ANY' || compact === 'ANYFINISH') return 'ANY';
  if (compact === 'ALU' || compact === 'ALUM' || compact.includes('ALUMIN')) return 'ALU';

  // Explicit RAL or GL/XXXX or GLPXXXX supports ANY 4-digit RAL code
  const explicitRal = orig.match(/\b(?:RAL|GL\s*\/|GLP)\s*(\d{4})\b/);
  if (explicitRal) return 'GL/' + explicitRal[1];

  const isHdg = compact.includes('HDG') || compact.includes('HOTDIP') || compact.includes('GALVANIZEDAFTER');
  if ((isHdg && compact.includes('70')) || compact === '70M' || compact.startsWith('70MIC')) return 'HDG70';
  if ((isHdg && compact.includes('85')) || compact === '85M' || compact.startsWith('85MIC')) return 'HDG85';
  if ((isHdg && compact.includes('50')) || compact === '50M' || compact.startsWith('50MIC')) return 'HDG50';
  if (isHdg) return 'HDG50';

  // Bare 4-digit RAL match only on word boundaries & known RAL codes
  const bareMatches = orig.match(/\b\d{4}\b/g) || [];
  for (const tok of bareMatches) {
    if (KNOWN_RAL_CODES.has(tok)) return 'GL/' + tok;
  }

  if (compact === 'GL' || compact === 'GLV' || compact === 'PG' || compact === 'GI' || compact.includes('PREGALV')) {
    return 'GL';
  }
  return compact;
}

export function formatFinishDisplay(code) {
  if (code === 'HDG50') return 'H.D.G 50 Micron';
  if (code === 'HDG70') return 'H.D.G 70 Micron';
  if (code === 'HDG85') return 'H.D.G 85 Micron';
  if (code === 'GL') return 'GL (Pre-Galv)';
  if (code === 'ALU') return 'Aluminum';
  if (code === 'ANY') return 'Any Finish';
  return code || 'H.D.G 50 Micron';
}

export function getMatchingCoverKind(k) {
  return COVER_MAP[String(k || '').toUpperCase()] || '';
}

export function isW2KindFn(k) {
  return W2_KINDS.has(String(k || '').toUpperCase());
}

export function cleanSapCodeCell(raw) {
  if (raw === null || raw === undefined) return '';
  let s = normalizeDigits(raw).trim();
  if (/[eE]/.test(s) || /^\d+\.0+$/.test(s)) {
    const dv = parseFloat(s);
    if (Number.isFinite(dv) && dv >= 10000 && dv < 1e13) s = String(Math.round(dv));
  }
  return /^\d{5,12}$/.test(s) ? s : '';
}

export function inferKindFromSapDesc(descU) {
  let isTrunk = false;
  let isCover = false;
  let ang = 90;
  if (!descU) return { kind: 'OTHER', isTrunk, isCover, ang };
  descU = descU.replace(/\b(IN|OUT)[\s\-]+SIDE\b/g, '$1SIDE').replace(/HORIZONTAL\s+(?:(?:UN[\s\-]*)?EQUAL\s+)?(ELBOW|TEE)/g, 'H.$1')
    .replace(/VERTICAL\s+ELBOW\s+(IN|OUT)SIDE/g, 'V.$1');
  if (/\b(LADDER|SL|LHE|LHT|LHC|LCR|LRR|LLR)\b/.test(descU)) return { kind: 'LADDER', isTrunk, isCover, ang };
  if (/\bC[\s\-\.]*CHAN|\bUNISTRUT\b/.test(descU)) return { kind: 'CCHAN', isTrunk, isCover, ang };

  const hasWithCov = /(\+\s*W\.?C|\+\s*C\d|WITH\s*COV|W\.?\s*COVER)/.test(descU);
  if (!hasWithCov && /(\bCOV\b|\bCOVER\b|\bSC\b)/.test(descU)) isCover = true;

  const ma = descU.match(/(?:HET|HED|VOET|VOED|VIET|VIED|HE|VOE|\bVIE(?!W)|ELBOW)\s*(30|45|60|90)\b/);
  if (ma) ang = parseFloat(ma[1]);
  if (/\b(SD|HED\d*|VOED\d*|VIED\d*|HTD|HCD|CRD|RRD|LRD|TRUNK|TRUNKING|DUCT)\b/.test(descU)) isTrunk = true;

  let b = '';
  if (/\b(VOET|VOED|VOE)\d*\b|V\.?\s*OUT/.test(descU)) b = 'VOE';
  else if (/\b(VIET|VIED|VIE)\d*\b|V\.?\s*IN/.test(descU)) b = 'VIE';
  else if (/\b(HET|HED|HE)\d*\b|H\.?\s*ELBOW/.test(descU)) b = 'HE';
  else if (/\b(HTT|HTD|HT)\b|H\.?\s*TEE/.test(descU)) b = 'HT';
  else if (/\b(VTT|VTD|VT)\b|V\.?\s*TEE/.test(descU)) b = 'VT';
  else if (/\b(HCT|HCD|HC)\b|CROSS/.test(descU)) b = 'HC';
  else if (/\b(CRT|CRD|CR)\b|C\.?\s*RED/.test(descU)) b = 'CR';
  else if (/\b(RRT|RRD|RR)\b|RIGHT\s*RED/.test(descU)) b = 'RR';
  else if (/\b(LRT|LRD|LR)\b|LEFT\s*RED/.test(descU)) b = 'LR';
  else if (/\bSC\b/.test(descU)) return { kind: 'SC_COV', isTrunk, isCover: true, ang };
  else if (/\bSD\b|TRUNK/.test(descU)) return { kind: isCover ? 'SC_COV' : 'SD', isTrunk: true, isCover, ang };
  else if (/\bST\b|TRAY/.test(descU)) return { kind: isCover ? 'SC_COV' : 'ST', isTrunk, isCover, ang };

  if (!b) return { kind: isCover ? 'SC_COV' : (isTrunk ? 'SD' : 'OTHER'), isTrunk, isCover, ang };
  return { kind: isCover ? (b + '_COV') : b, isTrunk, isCover, ang };
}

// ---------------- Helpers for Audit & Index ----------------
export function addFlag(arr, f) {
  if (f && !arr.some(x => x.toLowerCase() === f.toLowerCase())) arr.push(f);
}

export function splitFlags(s) {
  return s ? String(s).split(/[|;]/).map(x => x.trim()).filter(Boolean) : [];
}

export function buildDbSearchHay(d) {
  const dw2 = d.W2 > 0 ? d.W2 : (isW2KindFn(d.Kind) ? d.W1 : 0);
  return `${d.SapCode} ${d.Description} ${d.Family || ''} ${d.TypeCol || ''} ${d.FittingType || ''} ${d.Kind} ${d.Finish} ${d.FinishRaw} ${d.RungSpacing || ''} ${d.RungSize || ''} ${d.W1} ${dw2} ${d.H} ${d.TH} ${d.L} ${d.R} ${d.Angle}`.toLowerCase();
}

// ---------------- Excel-Parity 14-Criteria Faceted Database Search ----------------
export const DB_FACET_KEYS = Object.freeze([
  'Family', 'Type', 'FittingType', 'WithCover', 'CoverTH', 'Finish',
  'RungSpacing', 'RungSize', 'L', 'W1', 'W2', 'H', 'TH', 'R'
]);

const DB_NUMERIC_FACETS = new Set(['CoverTH', 'RungSpacing', 'L', 'W1', 'W2', 'H', 'TH', 'R']);

export function kindAngleToFittingType(kind, ang = 90) {
  const base = String(kind || '').toUpperCase().replace(/_COV$/, '');
  const a = Number(ang) > 0 ? Math.round(Number(ang)) : 90;
  switch (base) {
    case 'HE': return `H.Elbow ${a}`;
    case 'VOE': return `V.OUT Elbow ${a}`;
    case 'VIE': return `V.IN Elbow ${a}`;
    case 'HT': return 'H.TEE';
    case 'VT': return 'V.TEE';
    case 'HC': return 'H.Cross';
    case 'CR': return 'C.Reducer';
    case 'LR': return 'Left Reducer';
    case 'RR': return 'Right Reducer';
    default: return '';
  }
}

export function enrichDbItem(d) {
  if (!d) return d;
  const k = String(d.Kind || '').toUpperCase();
  const isStraightKind = ['ST', 'SD', 'SC_COV', 'CCHAN'].includes(k) || (k === 'LADDER' && Number(d.L) > 0 && !d.FittingType);

  let family = String(d.Family || '').trim();
  if (!family) family = isStraightKind ? 'Straight' : 'Fitting';

  let type = String(d.TypeCol || '').trim();
  if (!type) {
    if (d.IsCover || k.endsWith('_COV')) type = 'Cover';
    else if (k === 'CCHAN') type = 'C-Channel';
    else if (k === 'LADDER') type = 'Ladder';
    else if (d.IsTrunk || k === 'SD') type = 'Trunk';
    else type = 'Tray';
  }

  let fitType = String(d.FittingType || '').trim();
  if (!fitType && family === 'Fitting') {
    fitType = kindAngleToFittingType(k, d.Angle || 90);
  }
  if (family === 'Straight') fitType = '';

  let withCov = '';
  if (d.WithCoverRaw !== undefined && d.WithCoverRaw !== null && String(d.WithCoverRaw).trim() !== '') {
    const rawWc = String(d.WithCoverRaw).trim();
    if (/^yes$/i.test(rawWc)) withCov = 'Yes';
    else if (/^no$/i.test(rawWc)) withCov = 'No';
  } else if (type !== 'Cover' && type !== 'C-Channel') {
    withCov = d.WithCover ? 'Yes' : 'No';
  }

  const covTh = (withCov === 'Yes' && Number(d.CoverTH) > 0) ? fmtNum(d.CoverTH) : '';
  const fin = String(d.FinishRaw || formatFinishDisplay(d.Finish || '') || d.Finish || '').trim();
  const rungSp = Number(d.RungSpacing) > 0 ? fmtNum(d.RungSpacing) : '';
  const rungSz = String(d.RungSize || '').trim();
  const len = Number(d.L) > 0 ? fmtNum(d.L) : '';
  const w1 = Number(d.W1) > 0 ? fmtNum(d.W1) : '';
  const w2 = Number(d.W2) > 0 ? fmtNum(d.W2) : '';
  const h = Number(d.H) > 0 ? fmtNum(d.H) : '';
  const th = Number(d.TH) > 0 ? fmtNum(d.TH) : '';
  const rad = Number(d.R) > 0 ? fmtNum(d.R) : '';

  d._f = {
    Family: family,
    Type: type,
    FittingType: fitType,
    WithCover: withCov,
    CoverTH: covTh,
    Finish: fin,
    RungSpacing: rungSp,
    RungSize: rungSz,
    L: len,
    W1: w1,
    W2: w2,
    H: h,
    TH: th,
    R: rad
  };
  if (!d._hay) d._hay = buildDbSearchHay(d);
  return d;
}

function sortFacetValues(key, values) {
  if (DB_NUMERIC_FACETS.has(key)) {
    return values.sort((a, b) => parseNum(a) - parseNum(b));
  }
  if (key === 'Family') {
    const ord = { Straight: 0, Fitting: 1 };
    return values.sort((a, b) => (ord[a] ?? 9) - (ord[b] ?? 9) || a.localeCompare(b));
  }
  if (key === 'WithCover') {
    const ord = { No: 0, Yes: 1 };
    return values.sort((a, b) => (ord[a] ?? 9) - (ord[b] ?? 9));
  }
  return values.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function matchesItemFacets(d, filters, skipKey, swapW) {
  const f = d._f || enrichDbItem(d)._f;
  const fW1 = skipKey === 'W1' ? '' : (filters.W1 || '');
  const fW2 = skipKey === 'W2' ? '' : (filters.W2 || '');

  for (const key of DB_FACET_KEYS) {
    if (key === skipKey) continue;
    const target = filters[key];
    if (!target) continue;
    if ((key === 'W1' || key === 'W2') && swapW && fW1 && fW2) continue;
    if (f[key] !== target) return false;
  }

  if (swapW && fW1 && fW2) {
    const direct = f.W1 === fW1 && f.W2 === fW2;
    const swapped = f.W1 === fW2 && f.W2 === fW1;
    if (!direct && !swapped) return false;
  }
  return true;
}

/**
 * Bidirectional 14-criteria faceted search matching Data Base 2.xlsx (Search + Data OM + Lists).
 * - Auto-clears any previously active filter that becomes impossible when `changedKey` changes.
 * - Computes exact unique valid options per criterion among items matching all OTHER filters.
 * - Marks criteria with 0 valid options as `locked[key] = true` (e.g. FittingType/W2/R on Straight).
 */
export function computeDbFacetState(dbItems, rawFilters, queryText = '', swapW = false, changedKey = null) {
  const filters = {};
  for (const k of DB_FACET_KEYS) filters[k] = String((rawFilters && rawFilters[k]) || '').trim();

  const qRaw = String(queryText || '').trim().toLowerCase();
  const qToks = qRaw ? qRaw.split(/\s+/).filter(Boolean) : [];

  const baseItems = [];
  for (const d of dbItems || []) {
    if (!d._f) enrichDbItem(d);
    if (qToks.length > 0) {
      const hay = d._hay || buildDbSearchHay(d);
      if (!qToks.every(t => hay.includes(t))) continue;
    }
    baseItems.push(d);
  }

  const autoCleared = [];

  if (changedKey && filters[changedKey]) {
    const anchorSet = baseItems.filter(d => d._f[changedKey] === filters[changedKey]);
    if (anchorSet.length > 0) {
      for (const k of DB_FACET_KEYS) {
        if (k === changedKey || !filters[k]) continue;
        const stillPossible = anchorSet.some(d => d._f[k] === filters[k]);
        if (!stillPossible) {
          filters[k] = '';
          autoCleared.push(k);
        }
      }
      // Second pass: if combined active filters yield 0 hits, clear any secondary filter
      // that has 0 possible values under the remaining filters (preserving changedKey).
      let curHits = baseItems.filter(d => matchesItemFacets(d, filters, null, swapW));
      if (curHits.length === 0) {
        for (const k of DB_FACET_KEYS) {
          if (k === changedKey || !filters[k]) continue;
          const testFilters = { ...filters, [k]: '' };
          const hasAnyValForK = baseItems.some(d => matchesItemFacets(d, testFilters, k, swapW) && d._f[k] !== '');
          if (!hasAnyValForK) {
            filters[k] = '';
            autoCleared.push(k);
          }
        }
      }
    }
  }

  const options = {};
  const locked = {};
  for (const key of DB_FACET_KEYS) {
    const set = new Set();
    for (const d of baseItems) {
      if (!matchesItemFacets(d, filters, key, swapW)) continue;
      const v = d._f[key];
      if (v) set.add(v);
    }
    const vals = sortFacetValues(key, [...set]);
    options[key] = vals;
    locked[key] = vals.length === 0 && !filters[key];
  }

  const hits = baseItems.filter(d => matchesItemFacets(d, filters, null, swapW));
  return { filters, options, locked, hits, autoCleared };
}

export function formatDbScope(d) {
  if (!d) return '';
  if (d.IsCover) return 'COVER ONLY';
  if (d.Kind === 'CCHAN') return 'C-CHAN';
  if (d.Kind === 'LADDER') return 'LADDER';
  if (d.WithCover) return '1 CODE (+C' + (d.CoverTH > 0 ? fmtNum(d.CoverTH) : '?') + ')';
  return 'BODY ONLY';
}

export function buildDbIndex(dbItems) {
  const byKindWidth = new Map();
  const byKind = new Map();
  for (const d of dbItems || []) {
    const k = String(d.Kind || '').toUpperCase();
    const wKey = `${k}|${Math.round(d.W1 || 0)}`;
    if (!byKindWidth.has(wKey)) byKindWidth.set(wKey, []);
    byKindWidth.get(wKey).push(d);
    if (!byKind.has(k)) byKind.set(k, []);
    byKind.get(k).push(d);
  }
  return { byKindWidth, byKind, total: (dbItems || []).length };
}

function parseBoolYes(raw) {
  const s = normalizeDigits(raw).trim().toLowerCase();
  return ['yes', 'y', 'true', '1', '+wc', 'w.c', 'with cover', 'نعم', 'مع غطاء', 'بغطاء'].includes(s);
}

// ---------------- Merged Cell Expander (Excel) ----------------
export function expandSheetMerges(ws, aoa) {
  const merges = ws && Array.isArray(ws['!merges']) ? ws['!merges'] : [];
  if (!merges.length || !Array.isArray(aoa)) return aoa;
  const out = aoa.map(r => (Array.isArray(r) ? [...r] : []));
  for (const mg of merges) {
    const r0 = mg.s.r;
    const c0 = mg.s.c;
    const val = out[r0] && out[r0][c0] !== undefined ? out[r0][c0] : '';
    if (val === '' || val === null || val === undefined) continue;
    // Only fill horizontal header merges or short vertical group merges (avoid exploding giant banners)
    const rowSpan = mg.e.r - mg.s.r;
    const colSpan = mg.e.c - mg.s.c;
    if (rowSpan > 6 || colSpan > 8) continue;
    for (let r = mg.s.r; r <= mg.e.r; r++) {
      if (!out[r]) out[r] = [];
      // Only propagate vertical merges for non-description narrow columns; horizontal merges always safe for headers
      for (let c = mg.s.c; c <= mg.e.c; c++) {
        if (r === r0 && c === c0) continue;
        if (rowSpan > 0 && colSpan === 0 && r < 25) {
          if (out[r][c] === '' || out[r][c] === undefined) out[r][c] = val;
        } else if (rowSpan === 0 && r < 10) {
          if (out[r][c] === '' || out[r][c] === undefined) out[r][c] = val;
        }
      }
    }
  }
  return out;
}

// ---------------- Database XLSX Loader ----------------
export function parseDatabaseWorkbookWithStats(wb, xlsxUtils) {
  const items = [];
  const seen = new Set();
  const stats = {
    sheetsRead: 0,
    totalRows: 0,
    imported: 0,
    duplicates: 0,
    skippedNoSap: 0,
    skippedNoDesc: 0,
    skippedOtherKind: 0,
    skippedNoWidth: 0
  };

  const names = [...(wb.SheetNames || [])].sort((a, b) =>
    a.toLowerCase() === 'data' ? -1 : b.toLowerCase() === 'data' ? 1 : 0
  );

  for (const shName of names) {
    const ws = wb.Sheets[shName];
    if (!ws) continue;
    // raw: true preserves exact numbers without locale formatting distortion
    const rawAoa = xlsxUtils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
    if (!rawAoa || rawAoa.length === 0) continue;
    const aoa = expandSheetMerges(ws, rawAoa);
    stats.sheetsRead++;

    const isDataSheet = shName.toLowerCase() === 'data';
    let cSap = -1, cDesc = -1, cFam = -1, cTyp = -1, cFt = -1, cWc = -1, cCovTh = -1;
    let cFin = -1, cRungSp = -1, cRungSz = -1, cL = -1, cW1 = -1, cW2 = -1, cH = -1, cTH = -1, cR = -1;
    let startRow = 0;
    let detectedHeader = false;

    for (let hi = 0; hi < Math.min(8, aoa.length); hi++) {
      const row = aoa[hi] || [];
      let hits = 0;
      for (let c = 0; c < Math.min(40, row.length); c++) {
        const l = String(row[c] ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (!l) continue;
        if (l.includes('sap') || l === 'code' || l === 'item code' || l === 'material' || l === 'material code') {
          if (cSap < 0 || l.includes('sap')) cSap = c;
          hits++;
        } else if (l.includes('description') || l.includes('material desc') || l === 'desc') {
          if (cDesc < 0) cDesc = c;
          hits++;
        } else if (l === 'family' || l.includes('family')) {
          cFam = c;
          hits++;
        } else if (l === 'type' || l === 'product type' || l === 'line') {
          if (cTyp < 0) cTyp = c;
          hits++;
        } else if (l.includes('fitting')) {
          cFt = c;
          hits++;
        } else if (l.includes('with cover') || l === 'cover?' || l === 'w.c' || l === 'wc') {
          cWc = c;
          hits++;
        } else if (l.includes('cover th') || l.includes('cov th') || l.includes('cover thick')) {
          cCovTh = c;
          hits++;
        } else if (l.includes('finish') || l.includes('coating') || l.includes('surface')) {
          cFin = c;
          hits++;
        } else if (l.includes('rung spac')) {
          cRungSp = c;
          hits++;
        } else if (l.includes('rung size')) {
          cRungSz = c;
          hits++;
        } else if (l === 'l' || l === 'length' || l.startsWith('length ')) {
          if (cL < 0) cL = c;
          hits++;
        } else if (l === 'w1' || l === 'w' || l === 'width' || l === 'width 1' || l === 'width1') {
          if (cW1 < 0) cW1 = c;
          hits++;
        } else if (l === 'w2' || l === 'width 2' || l === 'width2') {
          if (cW2 < 0) cW2 = c;
          hits++;
        } else if (l === 'h' || l === 'height' || l.startsWith('height ')) {
          if (cH < 0) cH = c;
          hits++;
        } else if (l === 'th' || l === 't' || l === 'thickness' || l.startsWith('thick')) {
          if (cTH < 0) cTH = c;
          hits++;
        } else if (l === 'r' || l === 'radius' || l.startsWith('radius ')) {
          if (cR < 0) cR = c;
          hits++;
        }
      }
      if (hits >= 2) {
        startRow = hi + 1;
        detectedHeader = true;
        break;
      }
    }

    if (isDataSheet) {
      if (cSap < 0) cSap = 16;
      if (cDesc < 0) cDesc = 1;
      if (cFam < 0) cFam = 2;
      if (cTyp < 0) cTyp = 3;
      if (cFt < 0) cFt = 4;
      if (cWc < 0) cWc = 5;
      if (cCovTh < 0) cCovTh = 6;
      if (cFin < 0) cFin = 7;
      if (cRungSp < 0) cRungSp = 8;
      if (cRungSz < 0) cRungSz = 9;
      if (cL < 0) cL = 10;
      if (cW1 < 0) cW1 = 11;
      if (cW2 < 0) cW2 = 12;
      if (cH < 0) cH = 13;
      if (cTH < 0) cTH = 14;
      if (cR < 0) cR = 15;
    } else if (!detectedHeader) {
      // Skip unrelated non-table sheets (e.g. cover pages / notes) instead of blindly reading r[16] or r[0]
      continue;
    }

    for (let i = startRow; i < aoa.length; i++) {
      const r = aoa[i] || [];
      if (!r.some(cell => cell !== '' && cell !== null && cell !== undefined)) continue;
      stats.totalRows++;

      let sap = cSap >= 0 ? cleanSapCodeCell(r[cSap]) : '';
      // Legacy fallback columns ONLY on the dedicated "data" sheet
      if (!sap && isDataSheet) sap = cleanSapCodeCell(r[16]);
      if (!sap && isDataSheet) sap = cleanSapCodeCell(r[0]);
      if (!sap) { stats.skippedNoSap++; continue; }
      if (seen.has(sap)) { stats.duplicates++; continue; }

      let desc = cDesc >= 0 ? String(r[cDesc] ?? '').trim() : '';
      if (!desc && isDataSheet) desc = String(r[1] ?? '').trim();
      if (!desc) { stats.skippedNoDesc++; continue; }

      const fam = cFam >= 0 ? String(r[cFam] ?? '').trim() : '';
      const typ = cTyp >= 0 ? String(r[cTyp] ?? '').trim() : '';
      const ft = cFt >= 0 ? String(r[cFt] ?? '').trim() : '';
      const wcS = cWc >= 0 ? String(r[cWc] ?? '').trim() : '';
      const ctS = cCovTh >= 0 ? String(r[cCovTh] ?? '').trim() : '';
      const finRaw = cFin >= 0 ? String(r[cFin] ?? '').trim() : '';
      const typU = typ.toUpperCase();
      const famU = fam.toUpperCase();
      const ftu = ft.toUpperCase();
      const descU = normalizeDigits(desc).toUpperCase();

      const ftNonFit = !ftu || ftu === '-' || ftu === 'N/A' || ftu === 'NONE' ||
        ftu.includes('STRAIGHT') || ftu.includes('SNAP') || ftu === 'SD' || ftu === 'ST' ||
        ftu.includes('PLAIN') || ftu.includes('PERFORAT');
      let dbIsTrunk = typU.includes('TRUNK') || typU.includes('DUCT') || typU === 'SD';
      let dbIsCover = typU.includes('COVER') || typU === 'COV';
      let kind = '';
      let ang = 90;

      if (typU.includes('LADDER')) kind = 'LADDER';
      else if (typU.includes('CHAN')) kind = 'CCHAN';
      else if (famU.includes('STRAIGHT') || (!famU.includes('FITTING') && typ && ftNonFit)) {
        if (dbIsCover) kind = 'SC_COV';
        else if (dbIsTrunk || /\bSD\b|TRUNK/.test(descU)) { kind = 'SD'; dbIsTrunk = true; }
        else kind = 'ST';
      } else if (!ftNonFit) {
        const ma = ftu.match(/(30|45|60|90)/);
        if (ma) ang = parseFloat(ma[1]);
        let b = 'OTHER';
        if (ftu.includes('H.ELBOW') || ftu.includes('HORIZONTAL ELBOW')) b = 'HE';
        else if (ftu.includes('V.OUT') || ftu.includes('OUTSIDE')) b = 'VOE';
        else if (ftu.includes('V.IN') || ftu.includes('INSIDE')) b = 'VIE';
        else if (ftu.includes('H.TEE') || ftu.includes('HORIZONTAL TEE')) b = 'HT';
        else if (ftu.includes('V.TEE') || ftu.includes('VERTICAL TEE')) b = 'VT';
        else if (ftu.includes('CROSS')) b = 'HC';
        else if (ftu.includes('C.RED') || ftu.includes('CENTER RED')) b = 'CR';
        else if (ftu.includes('RIGHT')) b = 'RR';
        else if (ftu.includes('LEFT')) b = 'LR';
        kind = dbIsCover ? (b + '_COV') : b;
      }

      if (!kind || kind === 'OTHER' || kind === 'OTHER_COV') {
        const inf = inferKindFromSapDesc(descU);
        if (inf.kind !== 'OTHER') {
          kind = inf.kind;
          dbIsTrunk = inf.isTrunk;
          dbIsCover = inf.isCover;
          ang = inf.ang;
        }
      }
      if (!kind || kind === 'OTHER' || kind === 'OTHER_COV') {
        stats.skippedOtherKind++;
        continue;
      }

      let dbWithCov = parseBoolYes(wcS);
      if (!wcS && !dbIsCover && /(\+\s*W\.?C|\+\s*C\d|WITH\s*COV|W\.?\s*COVER)/.test(descU)) {
        dbWithCov = true;
      }
      let dbCovTh = parseNum(ctS);
      if (dbWithCov && dbCovTh <= 0) {
        const mct = descU.match(/(?:\+\s*C|COV(?:ER)?)\s*(\d+(?:\.\d+)?)\b/);
        if (mct) {
          const cv = parseNum(mct[1]);
          if (cv >= 0.8 && cv <= 3.0) dbCovTh = cv;
        }
      }

      const found = /HDG|H\.D\.G|GALV|\bRAL\b|\bGLP?\b|\bGLV\b|ALUM|\bALU\b|\b(?:50|70|85)\s*M/.test(descU) ? normalizeFinish(descU) : '';
      const fin = normalizeFinish(finRaw) || (/^\s*PRE\b|PRE[\s\-]*GALV/.test(descU) ? 'GL' : found);
      let dbL = cL >= 0 ? parseNum(r[cL]) : 0;
      let dbW1 = cW1 >= 0 ? parseNum(r[cW1]) : 0;
      let dbW2 = cW2 >= 0 ? parseNum(r[cW2]) : 0;
      let dbH = cH >= 0 ? parseNum(r[cH]) : 0;
      let dbTH = cTH >= 0 ? parseNum(r[cTH]) : 0;
      let dbR = cR >= 0 ? parseNum(r[cR]) : 0;

      if (dbL > 0 && dbL <= 10) dbL = Math.round(dbL * 1000);
      if (dbW1 <= 0 || (isW2KindFn(kind) && dbW2 <= 0)) {
        const mw2 = descU.match(/\bW\s*=?\s*(\d+(?:\.\d+)?)\s*[-/]\s*(\d+(?:\.\d+)?)/);
        if (mw2) {
          if (dbW1 <= 0) dbW1 = parseNum(mw2[1]);
          if (dbW2 <= 0) dbW2 = parseNum(mw2[2]);
        } else if (dbW1 <= 0) {
          const mw = descU.match(/\bW\s*=?\s*(\d+(?:\.\d+)?)/);
          if (mw) dbW1 = parseNum(mw[1]);
        }
      }
      if (dbH <= 0 && !dbIsCover) {
        const mh = descU.match(/\bH\s*=?\s*(\d+(?:\.\d+)?)/);
        if (mh) dbH = parseNum(mh[1]);
      }
      if (dbTH <= 0) {
        const mt = descU.match(/\bTH\s*=?\s*(\d+(?:\.\d+)?)/);
        if (mt) dbTH = parseNum(mt[1]);
      }
      if (dbR <= 0) {
        const mr = descU.match(/\bR\s*=?\s*(\d{2,4})\b/);
        if (mr) {
          const rv = parseNum(mr[1]);
          if (rv >= 30 && rv <= 3000) dbR = rv;
        }
      }
      if (dbL <= 0 && ['ST', 'SD', 'SC_COV', 'CCHAN', 'LADDER'].includes(kind)) {
        const ml = descU.match(/\bL\s*=?\s*(\d{4})\b/);
        if (ml) dbL = parseNum(ml[1]);
        const mLen = !ml && descU.match(/\bLENGTH\s*[:=]?\s*(\d{4})/);
        if (mLen) dbL = parseNum(mLen[1]);
      }
      if (dbW1 <= 0) { stats.skippedNoWidth++; continue; }

      const rungSpVal = cRungSp >= 0 ? parseNum(r[cRungSp]) : 0;
      const rungSzVal = cRungSz >= 0 ? String(r[cRungSz] ?? '').trim() : '';
      const item = {
        SapCode: sap,
        Description: desc,
        Family: fam,
        TypeCol: typ,
        FittingType: ft,
        Kind: kind,
        IsTrunk: dbIsTrunk,
        IsCover: dbIsCover,
        WithCover: dbWithCov,
        WithCoverRaw: wcS,
        CoverTH: dbCovTh,
        FinishRaw: finRaw || formatFinishDisplay(fin),
        Finish: fin,
        RungSpacing: rungSpVal,
        RungSize: rungSzVal,
        L: dbL,
        W1: dbW1,
        W2: dbW2,
        H: dbH,
        TH: dbTH,
        R: dbR,
        Angle: ang
      };
      enrichDbItem(item);
      items.push(item);
      seen.add(sap);
      stats.imported++;
    }
  }
  return { items, stats };
}

export function parseDatabaseWorkbook(wb, xlsxUtils) {
  return parseDatabaseWorkbookWithStats(wb, xlsxUtils).items;
}

// ---------------- Order Header & Line Parsing ----------------
export function cleanHeaderToken(raw) {
  return normalizeDigits(raw).toLowerCase().replace(/[\r\n()[\]:.]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function tryDetectOrderHeader(cols) {
  if (!cols || cols.length < 3) return null;
  const map = {
    ColSn: -1, ColSap: -1, ColDesc: -1, ColW: -1, ColW2: -1, ColH: -1,
    ColT: -1, ColL: -1, ColR: -1, ColAng: -1, ColFin: -1, ColUnit: -1,
    ColQty: -1, ColCadType: -1, ColLineType: -1, ColCov: -1, ColCovTh: -1, Hits: 0
  };
  let hits = 0;
  for (let c = 0; c < cols.length; c++) {
    const l = cleanHeaderToken(cols[c]);
    if (!l) continue;
    if (/unit price|total price|egp|usd|vat|discount|amount|grand total|sub ?total|سعر|اجمالي|إجمالي|الاجمالى|ضريبة/.test(l)) continue;
    if (l.includes('price') && !l.includes('desc')) continue;
    const lNo = l.replace(/\s+(?:mm|cm|m)$/, '').trim();
    if (map.ColDesc < 0 && (lNo.includes('description') || lNo === 'desc' || lNo === 'item desc' || lNo === 'product' || lNo.includes('توصيف') || lNo.includes('المواصفات') || lNo === 'الوصف' || lNo === 'البيان')) { map.ColDesc = c; hits++; }
    else if (map.ColSn < 0 && ['sn', '#', 'no', 'sr', 's/n', 'item no', 'item #', 'م', 'مسلسل', 'line'].includes(l)) { map.ColSn = c; hits++; }
    else if (map.ColSap < 0 && ['sap', 'sap code', 'item code', 'material code', 'code', 'part no', 'كود', 'الكود', 'كود الصنف'].includes(l)) { map.ColSap = c; hits++; }
    else if (map.ColW2 < 0 && ['w2', 'width 2', 'width2', 'branch', 'branch width', 'width branch', 'w 2'].includes(lNo)) { map.ColW2 = c; hits++; }
    else if (map.ColW < 0 && ['width', 'w', 'w1', 'width 1', 'width1', 'w 1', 'عرض', 'العرض'].includes(lNo)) { map.ColW = c; hits++; }
    else if (map.ColH < 0 && ['height', 'h', 'ارتفاع', 'الارتفاع'].includes(lNo)) { map.ColH = c; hits++; }
    else if (map.ColCovTh < 0 && ['cov th', 'cover th', 'cover thickness', 'cov thickness'].includes(lNo)) { map.ColCovTh = c; hits++; }
    else if (map.ColT < 0 && ['thickness', 'th', 'thk', 't', 'thick', 'سمك', 'السمك'].includes(lNo)) { map.ColT = c; hits++; }
    else if (map.ColL < 0 && ['length', 'len', 'l', 'طول', 'الطول'].includes(lNo)) { map.ColL = c; hits++; }
    else if (map.ColR < 0 && ['radius', 'r', 'bend radius'].includes(lNo)) { map.ColR = c; hits++; }
    else if (map.ColAng < 0 && ['angle', 'ang', 'deg', 'الزاوية'].includes(lNo)) { map.ColAng = c; hits++; }
    else if (map.ColFin < 0 && ['finish', 'coating', 'surface', 'paint', 'ral', 'التشطيب', 'الدهان'].includes(l)) { map.ColFin = c; hits++; }
    else if (map.ColCadType < 0 && ['cad type', 'cad', 'fitting type', 'item type', 'type'].includes(l)) { map.ColCadType = c; hits++; }
    else if (map.ColLineType < 0 && ['line type', 'product line'].includes(l)) { map.ColLineType = c; hits++; }
    else if (map.ColCov < 0 && ['+cov', 'cover', 'with cover', 'w c', 'w/c'].includes(l)) { map.ColCov = c; hits++; }
    else if (map.ColQty < 0 && ['qty', 'quantity', 'qnty', 'الكمية'].includes(l)) { map.ColQty = c; hits++; }
    else if (map.ColUnit < 0 && ['unit', 'uom', 'الوحدة'].includes(l)) { map.ColUnit = c; hits++; }
  }
  map.Hits = hits;
  return (map.ColDesc >= 0 && hits >= 3) ? map : null;
}

export function isUnitSubHeader(cols) {
  let ne = 0;
  let uh = 0;
  for (const c of cols || []) {
    const t = String(c ?? '').trim().toLowerCase();
    if (!t) continue;
    ne++;
    if (['mm', 'cm', 'm', 'egp', 'usd', 'egp / unit', 'egp/unit', 'price', 'unit'].includes(t)) uh++;
  }
  return ne > 0 && uh === ne;
}

export function isHeaderNoise(s) {
  const l = String(s ?? '').trim().toLowerCase();
  if (l.length < 4) return true;
  const exact = [
    'item code', 'item description', 'description', 'width', 'height', 'thickness', 'unit', 'qty', 'quantity',
    'total price', 'unit price', 'subtotal', 'grand total', 'terms & condition', 'terms & conditions',
    'cable tray & accessories', 'cable trays & accessories', 'cable tray and accessories',
    'cable trunk & accessories', 'cable ladder & accessories', 'tray & accessories', 'trays & accessories',
    'الكود', 'الكمية', 'الوحدة', 'توصيف المواد', 'كود الصنف', 'سعر الوحدة', 'المواصفات', 'الاجمالى'
  ];
  if (exact.includes(l)) return true;
  const pref = [
    'terms &', 'terms and', 'this offer', 'all the above', 'all tray material', 'all cable tray',
    'all trunk', 'all material', 'ex-works', 'payment terms', 'inspection and', 'prepared by',
    'delivery &', 'delivery time', 'banks accounts', 'bank account', 'total price', 'grand total',
    'sub total', 'subtotal', 'vat ', 'vat(', 'note:', 'notes:', 'validity:', 'warranty:', 'client:',
    'attention:', 'vendor:', 'mobile:', 'email:', 'quotation', 'date:', 'page '
  ];
  if (pref.some(p => l.startsWith(p))) return true;
  const cont = [
    'will be manufactured', 'manufactured from', 'manufactured according', 'high conductivity steel',
    'iso 1461', 'nema ve', 'excluded vat', 'excluding vat', 'including vat', 'downpayment',
    'down payment', 'against delivery', 'valid for ', 'industrial area', 'kamamanufacturing',
    'sales tax', 'dollar rate', 'central bank', 'prices are', 'prior dispatch', 'prepared by',
    'sales support', 'electromechanical sector'
  ];
  if (cont.some(p => l.includes(p))) return true;
  if (/^[·•\-*]?\s*material\s*:/i.test(l) && !/\d/.test(l)) return true;
  return false;
}

export function isFooterBoundary(s) {
  const l = String(s ?? '').trim().toLowerCase();
  return /^(total price|grand total|vat\s*\(|vat |terms &|terms and condition|payment terms|delivery & receiving|banks accounts)/.test(l) ||
    /ضريبة\s*القيمة|شامل\s*ضريبة/.test(l);
}

// FIXED: Only convert cm -> mm when isCm is explicitly true (never corrupt 40mm/60mm/20mm!)
export function toMmVal(val, isCm) {
  if (!Number.isFinite(val) || val <= 0) return 0;
  if (isCm && val <= 100) return Math.round(val * 10 * 1000) / 1000;
  return val;
}

export function parseSingleOrderLine(lineNo, rawDesc, qtyText, opts, defs) {
  const {
    colW = 0, colW2 = 0, colH = 0, colTH = 0, colL = 0, colR = 0, colAng = 0,
    colFin = '', colCadType = '', colLineType = '', colHasCov = false, colCovTh = 0
  } = opts || {};
  const audit = [];
  const raw = normalizeDigits(rawDesc || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  const s = raw
    .replace(/(\d)\s*\.\s*(\d)/g, '$1.$2')
    .replace(/\b(IN|OUT)[\s\-]+SIDE\b/ig, '$1SIDE')
    .replace(/\b5\s+0\s*([*xX×])/g, '50$1')
    .replace(/\b10\s+00/g, '1000')
    .replace(/W\s*ITH\s*COV\s*ER/ig, 'WITHCOVER')
    .replace(/W\s*\.\s*C\b/ig, 'WITHCOVER');
  const u = s.toUpperCase();

  const row = {
    LineNo: lineNo, Selected: false, Status: '', ClientDesc: String(rawDesc || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim(),
    QtyText: qtyText || '',
    CadType: '', LineType: '', W1: 0, W2: 0, W3: 0, H: 0, TH: 0, R: 0, Angle: 90, L: 0,
    WithCover: false, CoverTH: 0, Finish: defs.Fin, SapMain: '', SapCover: '', SapScope: '',
    MatchNote: '', GenOutput: '', GenAction: 'NONE', OrigWithCover: false, OrigCoverTH: 0,
    OrigTH: 0, MissingW2: false, PoSn: '', PoSap: '', BaseAuditFlags: '', AuditFlags: '', HasHardBlock: false,
    // Internal explicit-value flags (stripped on Desktop JSON export)
    _hasExpFin: false, _hasExpR: false, _hasExpL: false, _suggestedSap: ''
  };

  const explicitCad = Boolean(colCadType && colCadType.trim());
  const isHardware = !explicitCad &&
    /(THREADED\s*ROD|ACMON|ACORN\s*NUT|BOLT|WASHER|ANCHOR|NUT\b|FASTENER|CLAMP|BRACKET|SUPPORT|HANGER|CANTILEVER|COUPLER|SPLICE\s*PLATE|HOLD\s*DOWN|TRAPEZE|EARTH(?:ING)?\s*(?:CABLE|STRAP|LINK)|GROUNDING|DIVIDER|SEPARATOR|END\s*CAP|BLIND\s*END|DROP\s*OUT|WATERFALL|تيش|مسمار|صامولة|وردة|كابولي|قفيز|تأريض)/.test(u) &&
    !/(TRAY|TARY|TRUNK|TRANK|COVER|ELBOW|TEE\b|CROSS|REDUC|CHANNEL|C[\s\-]*CHAN|مخرم|حامل|ترنك)/.test(u);
  if (isHardware) {
    row.CadType = 'HARDWARE';
    row.LineType = 'Hardware';
    return row;
  }

  let kind = explicitCad ? colCadType.trim().toUpperCase() : '';
  if (!kind) {
    if (/(C[\s\-]*CHAN|C\.CHAN|CHANNEL|كمر\s*حرف\s*C)/.test(u)) kind = 'CCHAN';
    else if (/(LADDER|LADDAR|سلم)/.test(u)) kind = 'LADDER';
  }
  const withCov = colHasCov || /(\+\s*W\.?C|WITH\s*COV|W\.?\s*COVER|\+\s*C\d|BY\s*COVE|بغطاء|بالغطاء)/.test(u);
  let isCovOnly = false;
  if (kind) isCovOnly = kind.endsWith('_COV');
  else if (!withCov && /(\bCOV\b|\bCOVER\b|COVER\d|غطاء|غطا)/.test(u)) isCovOnly = true;

  let isTrunk = false;
  let isTray = false;
  if (colLineType && colLineType.trim()) {
    const ltu = colLineType.trim().toUpperCase();
    isTrunk = ltu.includes('TRUNK') || ltu.includes('DUCT');
    isTray = ltu.includes('TRAY');
  } else {
    isTrunk = /(TRUNK|TRANK|TRUNCK|TMNK|TRNK|\bDUCT\b|CABLE\s*DUCT|ترنك|ترانك|\bSD\b|\bHED|\bVOED|\bVIED|\bHTD|\bHCD|\bCRD|\bRRD|\bLRD)/.test(u);
    isTray = /(TRAY|TARY|C\.T\.|مخرم|تراي|تراى|حامل|\bST\b|\bHET|\bVOET|\bVIET|\bHTT|\bHCT|\bCRT|\bRRT|\bLRT)/.test(u);
  }
  if (!isTrunk && !isTray) isTray = true;

  let fin = colFin ? normalizeFinish(colFin) : '';
  if (!fin) {
    const explicitRal = u.match(/\b(?:RAL|GL\s*\/|GLP)\s*(\d{4})\b/);
    if (explicitRal) {
      fin = 'GL/' + explicitRal[1];
    } else {
      const bareTokens = u.match(/\b\d{4}\b/g) || [];
      for (const tok of bareTokens) {
        if (KNOWN_RAL_CODES.has(tok)) { fin = 'GL/' + tok; break; }
      }
    }
    if (!fin) {
      if (/(ELECTROSTATIC|POWDER\s*COAT|PAINTED|\bPNT\b|\bGLP\b|دهان|الكتروستاتيك)/.test(u)) {
        if (/\bRED\b|أحمر|احمر/.test(u)) { fin = 'GL/3000'; addFlag(audit, 'COLOR->RAL?'); }
        else if (/\bBLUE\b|أزرق|ازرق/.test(u)) { fin = 'GL/5017'; addFlag(audit, 'COLOR->RAL?'); }
        else if (/\bYELLOW\b|أصفر|اصفر/.test(u)) { fin = 'GL/1023'; addFlag(audit, 'COLOR->RAL?'); }
        else if (/\bGREEN\b|أخضر|اخضر/.test(u)) { fin = 'GL/6005'; addFlag(audit, 'COLOR->RAL?'); }
        else if (/\bORANGE\b|برتقالي/.test(u)) { fin = 'GL/2004'; addFlag(audit, 'COLOR->RAL?'); }
        else if (/\bWHITE\b|أبيض|ابيض/.test(u)) { fin = 'GL/9010'; addFlag(audit, 'COLOR->RAL?'); }
        else if (/\bBLACK\b|أسود|اسود/.test(u)) { fin = 'GL/9005'; addFlag(audit, 'COLOR->RAL?'); }
        else if (/\bGR[EA]Y\b|رمادي/.test(u)) { fin = 'GL/7035'; addFlag(audit, 'COLOR->RAL?'); }
        else { fin = defs.Fin.startsWith('GL/') ? defs.Fin : 'GL/5017'; addFlag(audit, 'DEF:RAL'); }
      } else if (/(70\s*M|70\s*MIC)/.test(u)) fin = 'HDG70';
      else if (/(85\s*M|85\s*MIC)/.test(u)) fin = 'HDG85';
      else if (/(50\s*M|50\s*MIC)/.test(u)) fin = 'HDG50';
      else if (/(HDG|H\.D\.G|HDGAF|مجلفن\s*على\s*الساخن|مجلفن\s*ساخن|جلفن)/.test(u)) fin = defs.Fin.startsWith('HDG') ? defs.Fin : 'HDG50';
      else if (/(\bGLV\b|\bGL\b|PRE[\s\-]*GALV|^\s*PRE\b|قبل\s*التصنيع)/.test(u)) fin = 'GL';
      else if (/(\bALUM(?:INUM)?\b|\bALU\b|ألومنيوم|الومنيوم)/.test(u)) fin = 'ALU';
    }
  }
  const hasExplicitFin = Boolean(fin);
  if (!fin) { fin = defs.Fin; addFlag(audit, 'DEF:FIN'); }

  let ang = colAng > 0 ? colAng : 90;
  if (colAng <= 0) {
    const ma = u.match(/(?:ELBOW|OUT|IN|INSIDE|OUTSIDE|HET|HED|VOET|VOED|VIET|VIED)\s*(30|45|60|90)(?:\b|[°º])/);
    if (ma) ang = parseFloat(ma[1]);
    else {
      const ma2 = u.match(/\b(30|45|60|90)\s*[°º]/);
      if (ma2) ang = parseFloat(ma2[1]);
    }
  }

  if (!kind) {
    let b = 'ST';
    if (/(OUTSIDE|V\.?\s*ELBOW\s*(?:\d+\s*[°º]?)?\s*OUT|ELBOW\s*(?:\d+\s*[°º]?)?\s*OUT|VOE|\(V\)\s*ELBOW\s*OUT)/.test(u)) b = 'VOE';
    else if (/(INSIDE|V\.?\s*ELBOW\s*(?:\d+\s*[°º]?)?\s*IN\b|ELBOW\s*(?:\d+\s*[°º]?)?\s*IN\b|VIE|\(V\)\s*ELBOW\s*IN)/.test(u)) b = 'VIE';
    else if (/\bVERTICAL\b.*\bELBOW\b|\bV\.?\s*ELBOW\b/.test(u) && !/(INSIDE|OUTSIDE|\bIN\b|\bOUT\b)/.test(u)) b = 'VE';
    else if (/(ELBOW|كوع|\bHE[TD]\d|\bHE(?:30|45|60|90)?\s+W\d)/.test(u)) b = 'HE';
    else if (/(CROSS|صليب|\bHC[TD]\b|\bHC\s+W\d)/.test(u)) b = 'HC';
    else if (/(\bTEE\b|EQUALTEE\b|EQ\.?\s*T\b|\(T\)|\(H\)\s*T\b|T\s*CONNECTION|T10X|\bHT[TD]\b|\bHT\s+W\d|حرف\s*تي)/.test(u)) b = 'HT';
    else if (/(REDUC|REDU\.|مسلوب|\b[CRL]R[TD]\b|\b[CRL]R\s+W\d)/.test(u)) {
      if (/(LEFT|\bLR[TD]\b|\bLR\s+W|شمال|يسار)/.test(u)) b = 'LR';
      else if (/(RIGHT|\bRR[TD]\b|\bRR\s+W|يمين)/.test(u)) b = 'RR';
      else b = 'CR';
    }
    if (isCovOnly) kind = (b === 'ST') ? 'SC_COV' : (b + '_COV');
    else kind = (b === 'ST' && isTrunk) ? 'SD' : b;
  }

  let th = colTH;
  if (th <= 0) {
    const mth = u.match(/(?:\bTHICK(?:NESS)?|\bTH|سمك)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(?:MM|مم)?/);
    if (mth) {
      const v = parseNum(mth[1]);
      if (v >= 0.5 && v <= 6.0) th = v;
    }
  }
  if (th <= 0) {
    const mth2 = u.match(/\b(\d+(?:\.\d+)?)\s*MM\s*THICK(?:NESS)?\b/);
    if (mth2) {
      const v = parseNum(mth2[1]);
      if (v >= 0.5 && v <= 6.0) th = v;
    }
  }
  const explicitThFound = th;

  // FIXED: Support 2-to-4 digit radius (e.g. R50, R100, R200, R300, R1000)
  let rad = colR;
  if (rad <= 0) {
    const mr = u.match(/\bR\s*[=:]?\s*(\d{2,4})\b/);
    if (mr) {
      const rv = parseNum(mr[1]);
      if (rv >= 30 && rv <= 1500) rad = rv;
    }
  }
  const hasExplicitR = rad > 0;

  let len = colL;
  if (len > 0 && len <= 10) len = Math.round(len * 1000);
  if (len <= 0) {
    const ml = u.match(/(?:LENGTH|\bL)\s*[=:]?\s*(\d{4})\s*(?:MM)?/);
    if (ml) len = parseNum(ml[1]);
    else {
      const mlM = u.match(/(?:LENGTH|\bL)\s*[=:]?\s*(\d+(?:\.\d+)?)\s*M\b/);
      if (mlM) {
        const lv = parseNum(mlM[1]);
        if (lv >= 1 && lv <= 6) len = Math.round(lv * 1000);
      }
    }
  }
  if (len <= 0) {
    const mlAr = s.match(/(?:طول|بطول)\s*(?:العود\s*)?(\d+(?:\.\d+)?)\s*م(?=$|[\s.,)/]|تر)/);
    if (mlAr) len = Math.round(parseNum(mlAr[1]) * 1000);
  }
  const hasExplicitL = len > 0;

  let covTh = colCovTh;
  if (covTh <= 0) {
    const mct = u.match(/(?:\+\s*C|COVER)\s*(\d+(?:\.\d+)?)\b/);
    if (mct) {
      const v = parseNum(mct[1]);
      if (v >= 0.8 && v <= 3.0) covTh = v;
    }
  }
  const explicitCovThFound = covTh;

  // CRITICAL: Use Arabic letter boundaries so "سم" does NOT match inside "سمك" (thickness)!
  const hasExplicitMm = /\bMM\b|(?<![\u0600-\u06FF])مم(?![\u0600-\u06FF])/.test(u);
  let isCm = /\bCM\b|(?<![\u0600-\u06FF])سم(?![\u0600-\u06FF])/.test(u);

  // Extract explicit HEIGHT / H BEFORE stripping it from clean so H75 / Height 50mm is never lost!
  let explicitH = colH;
  if (explicitH <= 0 && !isCovOnly) {
    const mhExp = u.match(/(?:\bHEIGHT|\bH(?=[\s:=]?\d)|ارتفاع|الارتفاع)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(MM|CM|مم|(?<![\u0600-\u06FF])سم(?![\u0600-\u06FF]))?(?=$|[\s.,)/xX×*\-])/);
    if (mhExp) {
      const hv = parseNum(mhExp[1]);
      const hUnit = (mhExp[2] || '').toUpperCase();
      if (hUnit === 'CM' || hUnit === 'سم') {
        if (hv >= 2 && hv <= 40) explicitH = Math.round(hv * 10 * 1000) / 1000;
      } else if (hv >= 15 && hv <= 400) {
        explicitH = hv;
      }
    }
  }

  const clean = u
    .replace(/\bRAL\s*\d{4}\b/g, ' ')
    .replace(/\b(?:GL\s*\/|GLP)\s*\d{4}\b/g, ' ')
    .replace(/(?:\bTHICK(?:NESS)?|\bTH|سمك)\s*[:=]?\s*\d+(?:\.\d+)?\s*(?:MM|مم)?/g, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*MM\s*THICK(?:NESS)?\b/g, ' ')
    .replace(/(?:LENGTH|\bL)\s*[=:]?\s*\d{4}\s*(?:MM)?/g, ' ')
    .replace(/(?:LENGTH|\bL)\s*[=:]?\s*\d+(?:\.\d+)?\s*M\b/g, ' ')
    .replace(/(?:\bHEIGHT|\bH(?=[\s:=]?\d)|ارتفاع|الارتفاع)\s*[:=]?\s*\d+(?:\.\d+)?\s*(?:MM|CM|مم|(?<![\u0600-\u06FF])سم(?![\u0600-\u06FF]))?(?=$|[\s.,)/xX×*\-])/g, ' ')
    .replace(/(?:طول|بطول)\s*(?:العود\s*)?\d+(?:\.\d+)?\s*م(?:تر)?/g, ' ')
    .replace(/\bR\s*[=:]?\s*\d{2,4}\b/g, ' ')
    .replace(/(?:ELBOW|OUT|IN|INSIDE|OUTSIDE|HET|HED|VOET|VOED|VIET|VIED)\s*(?:30|45|60|90)\s*[°º]?/g, ' ')
    .replace(/(?:30|45|60|90)\s*[°º]/g, ' ')
    .replace(/\+\s*C\d+(?:\.\d+)?/g, ' ')
    .replace(/\b\d+\s*MIC(?:RON)?\b/g, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*(?:PCS?|EA|NOS?|SET|M|MT)(?=\b|\s|$)/g, ' ')
    .replace(/\d+(?:\.\d+)?\s*م\.ط(?=$|[\s.,)/])/g, ' ')
    .replace(/\b\d{6,11}\b/g, ' ')
    .replace(/^\s*\d{1,2}[\.)]\s+/, ' ');

  const dims = [];
  for (const nm of clean.matchAll(/\d+(?:,\d{3})*(?:\.\d+)?/g)) {
    const n = parseNum(nm[0]);
    if (n === 2000 || n === 2500 || n === 3000) {
      if (len <= 0) len = n;
    } else if (n >= 0.5 && n <= 4.0 && kind !== 'CCHAN') {
      // Only treat unlabelled small decimal/number as thickness if not already set
      if (th <= 0 && (String(nm[0]).includes('.') || [1, 1.25, 1.5, 2, 2.5, 3].includes(n))) {
        th = n;
      }
    } else if (n > 0) {
      dims.push(n);
    }
  }

  // Only infer cm when "mm" is NOT explicitly written and second dim looks like classic Egyptian cm height (5, 7.5, 10)
  if (!isCm && !hasExplicitMm && kind !== 'CCHAN' && dims.length >= 2 && [10, 5, 7.5].includes(dims[1]) && dims[0] <= 100 && dims[0] >= 5) {
    isCm = true;
  }

  const isW2Kind = isW2KindFn(kind);
  const isExplicitUnequal = /(UN[\s\-]*EQUAL|NON[\s\-]*EQUAL|غير\s*متساوي)/.test(u);
  let w1 = colW;
  let w2 = isW2Kind ? colW2 : 0;
  let w3 = 0;
  let h = explicitH;
  let explicitW2Found = isW2Kind && colW2 > 0;

  if (w1 <= 0 && dims.length > 0) {
    const dmm = dims.map(d => toMmVal(d, isCm));
    if (kind === 'CCHAN') {
      if (dims.length >= 2) {
        const a = isCm ? dims[0] * 10 : dims[0];
        const b = isCm ? dims[1] * 10 : dims[1];
        w1 = Math.max(a, b);
        h = Math.min(a, b);
      } else {
        w1 = dims[0];
      }
      if (th <= 0) th = 2.0;
    } else if (['CR', 'RR', 'LR', 'CR_COV', 'RR_COV', 'LR_COV'].includes(kind)) {
      if (dmm.length >= 2) {
        w1 = Math.max(dmm[0], dmm[1]);
        w2 = Math.min(dmm[0], dmm[1]);
        explicitW2Found = true;
        if (dmm.length >= 3 && h <= 0) h = dmm[2];
      } else {
        w1 = dmm[0];
      }
    } else if (kind === 'HT' || kind === 'HT_COV') {
      if (dmm.length >= 4) {
        w1 = dmm[0]; w2 = dmm[1]; w3 = dmm[2]; h = dmm[3];
        explicitW2Found = true;
      } else if (dmm.length === 3) {
        if (u.includes('EQ') && !isExplicitUnequal) {
          w1 = w2 = w3 = dmm[0]; h = dmm[2]; explicitW2Found = true;
        } else if (dmm[0] === dmm[2]) {
          w1 = dmm[0]; w2 = dmm[1]; w3 = dmm[2]; explicitW2Found = true;
        } else if (dmm[0] === dmm[1]) {
          w1 = dmm[0]; w2 = dmm[2]; w3 = dmm[0]; explicitW2Found = true;
        } else if (dmm[1] === dmm[2]) {
          w1 = dmm[1]; w2 = dmm[0]; w3 = dmm[2]; explicitW2Found = true;
        } else {
          w1 = dmm[0]; w2 = dmm[1]; w3 = dmm[2]; explicitW2Found = true;
        }
      } else if (dmm.length === 2) {
        if (dmm[0] === dmm[1]) {
          w1 = w2 = w3 = dmm[0]; explicitW2Found = true;
        } else if (h > 0 || isExplicitUnequal || u.includes('BRANCH') || dmm[1] >= 200) {
          w1 = dmm[0]; w2 = dmm[1]; w3 = dmm[0]; explicitW2Found = true;
        } else {
          w1 = w2 = w3 = dmm[0]; h = dmm[1];
        }
      } else {
        w1 = dmm[0];
        if (!isExplicitUnequal) { w2 = w3 = dmm[0]; }
      }
    } else if (kind === 'SC_COV') {
      w1 = dmm[0];
    } else {
      if (dmm.length >= 2 && h <= 0 && kind !== 'HC_COV') {
        const a = dmm[0];
        const b = dmm[1];
        // Only swap H x W when b >= 200 so genuine W=100, H=150 stays W=100, H=150
        if ((a === 50 || a === 75 || a === 100) && b >= 200) {
          w1 = b; h = a;
        } else {
          w1 = a; h = b;
        }
        if (kind === 'HC' || kind === 'HC_COV') w2 = w1;
      } else if (dmm.length >= 2 && (kind === 'HC' || kind === 'HC_COV')) {
        w1 = dmm[0];
        w2 = dmm[1];
        explicitW2Found = true;
      } else {
        w1 = dmm[0];
        if (kind === 'HC' || kind === 'HC_COV') w2 = w1;
      }
    }
  } else if (w1 > 0 && isW2Kind) {
    let expW1 = 0, expW2 = 0, expW3 = 0;
    const mTriple = u.match(/(?:WIDTH\s*[:=]?\s*)?\b(\d{2,4})\s*(?:MM)?\s*(?:X|×|\*|-)\s*(\d{2,4})\s*(?:MM)?\s*(?:X|×|\*|-)\s*(\d{2,4})\s*(?:MM)?\b/);
    if (mTriple) {
      const t1 = parseNum(mTriple[1]), t2 = parseNum(mTriple[2]), t3 = parseNum(mTriple[3]);
      if (t1 >= 50 && t1 <= 1200 && t2 >= 50 && t2 <= 1200 && t3 >= 50 && t3 <= 1200) {
        if (t1 === t2) { expW1 = t1; expW2 = t3; expW3 = t1; }
        else if (t1 === t3) { expW1 = t1; expW2 = t2; expW3 = t1; }
        else if (t2 === t3) { expW1 = t2; expW2 = t1; expW3 = t2; }
        else { expW1 = t1; expW2 = t2; expW3 = t3; }
      }
    }
    if (expW1 <= 0) {
      let mPair = u.match(/(?:WIDTH\s*[:=]?\s*)?\b(\d{2,4})\s*(?:MM)?\s*(?:X|×|\*|TO|\/)\s*(\d{2,4})\s*(?:MM)?(?:\s*BRANCH)?\b/);
      if (!mPair) mPair = u.match(/(?:WIDTH\s*[:=]?\s*|\bW\s*=?\s*)\b(\d{2,4})\s*-\s*(\d{2,4})\b/);
      if (mPair) {
        const p1 = parseNum(mPair[1]), p2 = parseNum(mPair[2]);
        if (p1 >= 50 && p1 <= 1200 && p2 >= 50 && p2 <= 1200) {
          expW1 = p1; expW2 = p2; expW3 = p1;
        }
      }
    }
    const dmm = dims.map(d => toMmVal(d, isCm));
    if (['CR', 'RR', 'LR', 'CR_COV', 'RR_COV', 'LR_COV'].includes(kind)) {
      if (expW1 > 0 && expW2 > 0) { w1 = Math.max(expW1, expW2); w2 = Math.min(expW1, expW2); explicitW2Found = true; }
      else if (colW2 > 0) { const a = Math.max(w1, colW2); const b = Math.min(w1, colW2); w1 = a; w2 = b; explicitW2Found = true; }
      else if (dmm.length >= 2) { w1 = Math.max(dmm[0], dmm[1]); w2 = Math.min(dmm[0], dmm[1]); explicitW2Found = true; }
    } else if (kind === 'HT' || kind === 'HT_COV') {
      if (expW1 > 0 && expW2 > 0) { w1 = expW1; w2 = expW2; w3 = expW3 || expW1; explicitW2Found = true; }
      else if (colW2 > 0) { w2 = colW2; w3 = w1; explicitW2Found = true; }
      else if (dmm.length >= 3) {
        if (dmm[0] === dmm[1]) { w1 = dmm[0]; w2 = dmm[2]; w3 = dmm[0]; }
        else if (dmm[0] === dmm[2]) { w1 = dmm[0]; w2 = dmm[1]; w3 = dmm[0]; }
        else if (dmm[1] === dmm[2]) { w1 = dmm[1]; w2 = dmm[0]; w3 = dmm[1]; }
        else { w1 = dmm[0]; w2 = dmm[1]; w3 = dmm[2]; }
        explicitW2Found = true;
      } else if (dmm.length === 2) {
        w1 = dmm[0]; w2 = dmm[1]; w3 = dmm[0]; explicitW2Found = true;
      } else if (!isExplicitUnequal) {
        w2 = w1; w3 = w1;
      }
    } else if (kind === 'HC' || kind === 'HC_COV') {
      if (expW1 > 0 && expW2 > 0) { w1 = expW1; w2 = expW2; explicitW2Found = true; }
      else if (colW2 > 0) { w2 = colW2; explicitW2Found = true; }
      else if (dmm.length >= 2) { w1 = dmm[0]; w2 = dmm[1]; explicitW2Found = true; }
      else if (!isExplicitUnequal) { w2 = w1; }
    }
  }

  if (h <= 0 && !isCovOnly && kind !== 'CCHAN') { h = 100; addFlag(audit, 'DEF:H'); }
  if (rad <= 0 && RADIUS_KINDS.has(kind)) { rad = defs.R; addFlag(audit, 'DEF:R'); }
  if (len <= 0 && LENGTH_KINDS.has(kind)) { len = defs.L; addFlag(audit, 'DEF:L'); }
  if (th <= 0) {
    th = isCovOnly ? (defs.CovTH > 0 ? defs.CovTH : (w1 <= 300 ? 1.25 : 1.5)) : (w1 >= 400 ? 2.0 : 1.5);
    addFlag(audit, 'DEF:TH');
  }
  if (withCov && covTh <= 0) {
    covTh = defs.CovTH > 0 ? defs.CovTH : (w1 <= 300 ? 1.25 : 1.5);
    addFlag(audit, 'DEF:COVTH');
  }

  let missingW2 = false;
  if (!isW2Kind) {
    w2 = 0; w3 = 0;
  } else if (['CR', 'RR', 'LR', 'CR_COV', 'RR_COV', 'LR_COV'].includes(kind)) {
    if (w2 <= 0 || Math.abs(w1 - w2) < 1) missingW2 = true;
  } else if (kind === 'HT' || kind === 'HT_COV' || kind === 'HC' || kind === 'HC_COV') {
    if (isExplicitUnequal && !explicitW2Found && w2 <= 0) missingW2 = true;
    else {
      if (w2 <= 0) w2 = w1;
      if ((kind === 'HT' || kind === 'HT_COV') && w3 <= 0) w3 = w1;
      if (isExplicitUnequal && w1 > 0 && Math.abs(w1 - w2) < 1) addFlag(audit, 'CHECK: UNEQUAL W1=W2');
    }
  }

  row.CadType = kind;
  row.LineType = isCovOnly ? 'Cover' : (kind === 'LADDER' ? 'Ladder' : (kind === 'CCHAN' ? 'C-Chan' : (isTrunk ? 'Trunk' : 'Tray')));
  row.W1 = w1;
  row.W2 = w2;
  row.W3 = w3;
  row.H = isCovOnly ? 0 : h;
  row.TH = th;
  row.R = rad;
  row.Angle = ANGLE_KINDS.has(kind) ? ang : 90;
  row.L = len;
  row.WithCover = withCov;
  row.CoverTH = covTh;
  row.OrigWithCover = withCov;
  row.OrigCoverTH = explicitCovThFound;
  row.OrigTH = explicitThFound;
  row.MissingW2 = missingW2;
  row.Finish = fin;
  row.BaseAuditFlags = audit.join(' | ');
  row.AuditFlags = row.BaseAuditFlags;
  row._hasExpFin = hasExplicitFin;
  row._hasExpR = hasExplicitR;
  row._hasExpL = hasExplicitL;
  return row;
}

// ---------------- Bucketed O(1) SAP DB Matcher ----------------
export function findBestInDb(dbOrIndex, kind, isTrunk, wc, w1, w2, h, th, r, ang, len, fin, covTh, checkFin, strictCovTh) {
  const kUpper = String(kind || '').toUpperCase();
  let candidates;
  if (dbOrIndex && dbOrIndex.byKindWidth instanceof Map) {
    const wInt = Math.round(w1 || 0);
    candidates = [];
    for (let dw = -1; dw <= 1; dw++) {
      const bucket = dbOrIndex.byKindWidth.get(`${kUpper}|${wInt + dw}`);
      if (bucket) candidates.push(...bucket);
    }
  } else {
    candidates = dbOrIndex || [];
  }

  let best = null;
  let bestScore = -999;
  const fUpper = String(fin || '').toUpperCase();

  for (const d of candidates) {
    if (d.Kind.toUpperCase() !== kUpper) continue;
    if (!d.IsCover && !['ST', 'SD', 'LADDER', 'CCHAN'].includes(kUpper) && d.IsTrunk !== isTrunk) continue;
    if (!d.IsCover && !['LADDER', 'CCHAN'].includes(kUpper) && d.WithCover !== wc) continue;
    if (wc && strictCovTh && covTh > 0 && d.CoverTH > 0 && Math.abs(d.CoverTH - covTh) > 0.05) continue;
    if (checkFin && fUpper && fUpper !== 'ANY' && d.Finish.toUpperCase() !== fUpper) continue;
    if (Math.abs(d.W1 - w1) > 1.0) continue;
    if (isW2KindFn(kUpper)) {
      const cw2 = w2 > 0 ? w2 : w1;
      const dw2 = d.W2 > 0 ? d.W2 : d.W1;
      if (Math.abs(dw2 - cw2) > 1.0) continue;
    }
    if (!d.IsCover && kUpper !== 'LADDER' && h > 0 && d.H > 0 && Math.abs(d.H - h) > 1.0) continue;
    if (th > 0 && d.TH > 0 && Math.abs(d.TH - th) > 0.05) continue;
    if (RADIUS_KINDS.has(kUpper) && r > 0 && d.R > 0 && Math.abs(d.R - r) > 5.0) continue;
    if (['HE', 'VOE', 'VIE', 'HE_COV', 'VOE_COV', 'VIE_COV'].includes(kUpper) && Math.abs(d.Angle - ang) > 1.0) continue;
    if (['ST', 'SD', 'SC_COV', 'CCHAN', 'LADDER'].includes(kUpper) && len > 0 && d.L > 0 && Math.abs(d.L - len) > 10.0) continue;

    let sc = 0;
    if (wc && covTh > 0 && d.CoverTH > 0 && Math.abs(d.CoverTH - covTh) < 0.05) sc += 20;
    if (fUpper && d.Finish.toUpperCase() === fUpper) sc += 10;
    if (sc > bestScore) {
      bestScore = sc;
      best = d;
    }
  }
  return best;
}

export function matchRowAgainstDb(row, dbOrIndex, coverMode, defCovTh) {
  row.SapMain = '';
  row.SapCover = '';
  row.SapScope = '';
  row.MatchNote = '';
  row.GenAction = 'NONE';
  row.Selected = false;
  row.HasHardBlock = false;
  row._suggestedSap = '';
  row._suggestedType = '';

  let rFlags = splitFlags(row.BaseAuditFlags).filter(f =>
    !['CHECK: V-ELBOW DIR', 'CHECK: MISSING W2', 'CHECK: MISSING W1'].includes(f) &&
    !f.startsWith('DUP SN') && !f.startsWith('PO SAP MISMATCH')
  );
  const finishAudit = () => {
    if (row.Status !== 'CHECK DIMS') {
      rFlags = rFlags.filter(f => !['CHECK: V-ELBOW DIR', 'CHECK: MISSING W2', 'CHECK: MISSING W1'].includes(f));
    }
    if (row.PoSap && row.SapMain && row.PoSap !== row.SapMain) {
      row.MatchNote = `[PO SAP MISMATCH: PO=${row.PoSap} vs DB=${row.SapMain}] ` + row.MatchNote;
      addFlag(rFlags, 'PO SAP MISMATCH');
    }
    row.AuditFlags = rFlags.join(' | ');
  };

  const cm = String(coverMode || 'AUTO').toUpperCase();
  const k = String(row.CadType || '').trim().toUpperCase();
  if (!k || k === 'HARDWARE') {
    row.Status = 'NON-CAD';
    row.MatchNote = 'Hardware / Fastener (No CAD Model)';
    finishAudit();
    return;
  }
  if (k === 'VE' || k === 'VE_COV') {
    row.Status = 'CHECK DIMS';
    row.MatchNote = 'Vertical Elbow direction not specified - choose VOE (Outside) or VIE (Inside)';
    row.HasHardBlock = true;
    addFlag(rFlags, 'CHECK: V-ELBOW DIR');
    finishAudit();
    return;
  }

  const isW2 = isW2KindFn(k);
  if (!isW2) {
    row.W2 = 0; row.W3 = 0; row.MissingW2 = false;
  } else if (['CR', 'RR', 'LR', 'CR_COV', 'RR_COV', 'LR_COV'].includes(k) && (row.W2 <= 0 || Math.abs(row.W1 - row.W2) < 1)) {
    row.Status = 'CHECK DIMS';
    row.MatchNote = 'Missing W2 for Reducer - edit W2 before generating CAD!';
    row.HasHardBlock = true;
    row.MissingW2 = true;
    addFlag(rFlags, 'CHECK: MISSING W2');
    finishAudit();
    return;
  } else if (['HT', 'HT_COV', 'HC', 'HC_COV'].includes(k) && row.MissingW2 && row.W2 <= 0) {
    row.Status = 'CHECK DIMS';
    row.MatchNote = 'Missing W2 (branch width) for Unequal Tee/Cross - edit W2!';
    row.HasHardBlock = true;
    addFlag(rFlags, 'CHECK: MISSING W2');
    finishAudit();
    return;
  } else if (['HT', 'HT_COV', 'HC', 'HC_COV'].includes(k) && row.W2 > 0) {
    row.MissingW2 = false;
    if (Math.abs(row.W1 - row.W2) < 1 && /(UN[\s\-]*EQUAL|NON[\s\-]*EQUAL|غير\s*متساوي)/.test(String(row.ClientDesc || '').toUpperCase())) {
      addFlag(rFlags, 'CHECK: UNEQUAL W1=W2');
    }
  }

  let isTrunk = String(row.LineType || '').toLowerCase() === 'trunk';
  if (k === 'SD') isTrunk = true;
  else if (k === 'ST') isTrunk = false;
  const isBodyItem = !k.endsWith('_COV') && !['LADDER', 'CCHAN', 'VT', 'OTHER'].includes(k);

  if (isBodyItem) {
    if (cm === 'NO_COV') row.WithCover = false;
    else if (cm === 'COMBINED_ONLY') {
      row.WithCover = true;
      if (defCovTh > 0) row.CoverTH = defCovTh;
      else if (row.CoverTH <= 0) row.CoverTH = row.W1 <= 300 ? 1.25 : 1.5;
    } else if (row.WithCover && defCovTh > 0) {
      row.CoverTH = defCovTh;
    }
  }

  if (row.W1 <= 0) {
    row.Status = 'CHECK DIMS';
    row.MatchNote = 'Could not detect Width - edit row';
    row.HasHardBlock = true;
    addFlag(rFlags, 'CHECK: MISSING W1');
    finishAudit();
    return;
  }

  const dbLen = dbOrIndex && dbOrIndex.byKindWidth ? dbOrIndex.total : (Array.isArray(dbOrIndex) ? dbOrIndex.length : 0);
  if (dbLen === 0) {
    row.Status = ['LADDER', 'CCHAN'].includes(k) ? 'NON-CAD' : (row.WithCover ? 'GEN BOTH' : 'GEN CAD');
    row.GenAction = row.Status === 'NON-CAD' ? 'NONE' : (row.WithCover ? 'BOTH' : 'BODY');
    row.Selected = row.GenAction !== 'NONE';
    row.MatchNote = 'No DB loaded (upload Data Base.xlsx in Database tab)';
    finishAudit();
    return;
  }

  const explicitCovTh = defCovTh > 0 || row.OrigCoverTH > 0;
  const targetCovTh = defCovTh > 0 ? defCovTh : (row.CoverTH > 0 ? row.CoverTH : (row.W1 <= 300 ? 1.25 : 1.5));

  const m1 = findBestInDb(dbOrIndex, k, isTrunk, row.WithCover, row.W1, row.W2, row.H, row.TH, row.R, row.Angle, row.L, row.Finish, targetCovTh, true, explicitCovTh);
  if (m1) {
    row.Status = 'EXACT MATCH';
    row.SapMain = m1.SapCode;
    row.SapScope = formatDbScope(m1);
    row.MatchNote = m1.Description;
    finishAudit();
    return;
  }

  if (row.WithCover && isBodyItem && explicitCovTh) {
    const mDc = findBestInDb(dbOrIndex, k, isTrunk, true, row.W1, row.W2, row.H, row.TH, row.R, row.Angle, row.L, row.Finish, targetCovTh, true, false);
    if (mDc) {
      row.Status = 'DIFF COV TH';
      row.SapScope = formatDbScope(mDc);
      row.MatchNote = `1-Code exists with +C${fmtNum(mDc.CoverTH)}: ${mDc.SapCode}`;
      row.GenAction = 'BOTH';
      row._suggestedSap = mDc.SapCode;
      row._suggestedType = 'COVTH';
      row._suggestedCovTh = mDc.CoverTH;
      finishAudit();
      return;
    }
  }

  if (cm === 'AUTO' && row.WithCover && isBodyItem) {
    const mBody = findBestInDb(dbOrIndex, k, isTrunk, false, row.W1, row.W2, row.H, row.TH, row.R, row.Angle, row.L, row.Finish, 0, true, false);
    const ck = getMatchingCoverKind(k);
    let mCov = null;
    if (ck) {
      mCov = findBestInDb(dbOrIndex, ck, false, false, row.W1, row.W2, 0, targetCovTh, row.R, row.Angle, row.L, row.Finish, 0, true, false) ||
        findBestInDb(dbOrIndex, ck, false, false, row.W1, row.W2, 0, row.TH, row.R, row.Angle, row.L, row.Finish, 0, true, false) ||
        findBestInDb(dbOrIndex, ck, false, false, row.W1, row.W2, 0, 0, row.R, row.Angle, row.L, row.Finish, 0, true, false);
    }
    if (mBody && mCov) {
      row.Status = 'BODY+COV MATCH';
      row.SapMain = mBody.SapCode;
      row.SapCover = mCov.SapCode;
      row.SapScope = '2 CODES (B+C)';
      row.MatchNote = `Body: ${mBody.SapCode} | Cov: ${mCov.SapCode}`;
      finishAudit();
      return;
    }
    if (mBody && !mCov) {
      row.Status = 'GEN COVER';
      row.SapMain = mBody.SapCode;
      row.SapScope = 'BODY ONLY';
      row.MatchNote = `Body OK (${mBody.SapCode}) | Cover MISSING -> Gen ${ck}`;
      row.GenAction = 'COVER';
      row.Selected = Boolean(ck);
      finishAudit();
      return;
    }
    if (!mBody && mCov) {
      row.Status = 'GEN BODY';
      row.SapCover = mCov.SapCode;
      row.SapScope = 'COVER ONLY';
      row.MatchNote = `Body MISSING -> Gen ${k} | Cover OK (${mCov.SapCode})`;
      row.GenAction = 'BODY';
      row.Selected = !['LADDER', 'CCHAN'].includes(k);
      finishAudit();
      return;
    }
  }

  const mDiff = findBestInDb(dbOrIndex, k, isTrunk, row.WithCover, row.W1, row.W2, row.H, row.TH, row.R, row.Angle, row.L, row.Finish, targetCovTh, false, false);
  if (mDiff) {
    row.Status = 'DIFF FINISH';
    row.SapScope = formatDbScope(mDiff);
    row.MatchNote = `Exists in ${mDiff.FinishRaw}: ${mDiff.SapCode} (${mDiff.Description})`;
    row.GenAction = ['LADDER', 'CCHAN'].includes(k) ? 'NONE' : (row.WithCover ? 'BOTH' : 'BODY');
    row._suggestedSap = mDiff.SapCode;
    row._suggestedType = 'FINISH';
    row._suggestedFin = mDiff.Finish;
    finishAudit();
    return;
  }

  if (['LADDER', 'CCHAN', 'VT', 'VT_COV', 'OTHER'].includes(k)) {
    row.Status = 'NON-CAD';
    row.MatchNote = `Not in DB (${k})`;
    finishAudit();
    return;
  }
  if (row.WithCover && isBodyItem) {
    row.Status = 'GEN BOTH';
    row.GenAction = 'BOTH';
    row.Selected = true;
    row.MatchNote = `Not in DB -> Gen Body (${k}) + Cover (${getMatchingCoverKind(k)})`;
  } else {
    row.Status = 'GEN CAD';
    row.GenAction = k.endsWith('_COV') ? 'COVER' : 'BODY';
    row.Selected = true;
    row.MatchNote = `Not in DB (${k})`;
  }
  finishAudit();
}

export function getNextPoSn(rows) {
  let maxSn = 0;
  for (const r of rows || []) {
    const m = normalizeDigits(r.PoSn || '').trim().match(/^\d+/);
    if (m) {
      const n = parseInt(m[0], 10);
      if (n > maxSn && n < 100000) maxSn = n;
    }
  }
  return String(maxSn + 1);
}

export function runOrderAudit(rows) {
  if (!rows || rows.length === 0) return { text: '', blocked: 0, warn: 0, dup: [], gap: [] };
  const snCounts = {};
  const snSeq = [];
  for (const r of rows) {
    const m = normalizeDigits(r.PoSn || '').trim().match(/^\d+(?![\d.]*\d)/);
    if (m) {
      const n = parseInt(m[0], 10);
      if (n > 0 && n < 10000) { snSeq.push(n); snCounts[n] = (snCounts[n] || 0) + 1; }
    }
  }
  const dup = Object.keys(snCounts).filter(k => snCounts[k] > 1).map(Number).sort((a, b) => a - b);
  const gap = [];
  if (snSeq.length >= 2) {
    const mx = Math.max(...snSeq);
    for (let k = 1; k <= Math.min(mx, 200); k++) {
      if (!snCounts[k]) gap.push(k);
    }
  }
  let blocked = 0;
  let warn = 0;
  let defsCnt = 0;
  for (const r of rows) {
    const af = splitFlags(r.AuditFlags).filter(f => !f.startsWith('DUP SN'));
    const m = normalizeDigits(r.PoSn || '').trim().match(/^\d+(?![\d.]*\d)/);
    if (m) {
      const n = parseInt(m[0], 10);
      if (snCounts[n] > 1) addFlag(af, 'DUP SN:' + n);
    }
    r.AuditFlags = af.join(' | ');
    if (r.HasHardBlock || r.Status === 'CHECK DIMS') blocked++;
    if (af.some(f => f.startsWith('CHECK:') || f.startsWith('PO SAP MISMATCH') || f.startsWith('COLOR->RAL?') || f.startsWith('DUP SN'))) warn++;
    if (af.some(f => f.startsWith('DEF:'))) defsCnt++;
  }
  const parts = [`${rows.length} items`];
  if (dup.length) parts.push(`Duplicate SN: ${dup.join(',')}`);
  if (gap.length && gap.length <= 8) parts.push(`Missing SN: ${gap.join(',')}`);
  else if (gap.length > 8) parts.push(`Missing SN: ${gap.length}`);
  if (blocked) parts.push(`Blocked: ${blocked}`);
  if (warn) parts.push(`Audit Warnings: ${warn}`);
  if (defsCnt) parts.push(`Defaults Applied: ${defsCnt}`);
  if (!dup.length && !gap.length && !blocked && !warn) parts.push('Order Audit OK ✓');
  return { text: parts.join('  |  '), blocked, warn, dup, gap };
}

// ---------------- Order Table / Paste Parsers ----------------
export function buildRowFromMappedCols(lineNo, cols, map, defs, dbIndex) {
  const g = ci => (ci >= 0 && ci < cols.length && cols[ci] !== undefined && cols[ci] !== null) ? String(cols[ci]).trim() : '';
  let snTxt = g(map.ColSn);
  const sapTxt = g(map.ColSap);
  const desc = g(map.ColDesc);
  if (!desc || isHeaderNoise(desc)) return null;
  if (snTxt && !/^\d/.test(normalizeDigits(snTxt)) && isHeaderNoise((snTxt + ' ' + desc).trim())) return null;

  const cw = parseNum(g(map.ColW));
  const cw2 = parseNum(g(map.ColW2));
  const ch = parseNum(g(map.ColH));
  const ct = parseNum(g(map.ColT));
  const cl = parseNum(g(map.ColL));
  const cr = parseNum(g(map.ColR));
  const ca = parseNum(g(map.ColAng));
  const qTxt = g(map.ColQty);
  const uTxt = g(map.ColUnit);

  if (cw <= 0 && !qTxt && !uTxt && !/^\d+$/.test(normalizeDigits(snTxt))) return null;
  if (cw <= 0 && !qTxt && !/(tray|tary|trunk|trank|cover|cov|elbow|\btee\b|equaltee|cross|reduc|ladder|chan|threaded|acmon|كابل|ترنك|غطا|كوع|حامل|مسلوب|صليب)/i.test(desc)) return null;

  const hasCov = parseBoolYes(g(map.ColCov));
  const qtyFull = (qTxt + ' ' + uTxt).trim();
  if (!snTxt) {
    const m = normalizeDigits(desc).match(/^(\d{1,3})[\.)]\s+/);
    if (m) snTxt = m[1];
  }
  let poSap = '';
  if (sapTxt) {
    const m = normalizeDigits(sapTxt).match(/\b(\d{6,10})\b/);
    if (m) poSap = m[1];
  }
  if (!poSap) {
    const m = normalizeDigits(desc).match(/^(\d{7,10})(?:\s|$)/);
    if (m) poSap = m[1];
  }

  const prow = parseSingleOrderLine(lineNo, desc, qtyFull, {
    colW: cw, colW2: cw2, colH: ch, colTH: ct, colL: cl, colR: cr, colAng: ca,
    colFin: g(map.ColFin), colCadType: g(map.ColCadType), colLineType: g(map.ColLineType),
    colHasCov: hasCov, colCovTh: parseNum(g(map.ColCovTh))
  }, defs);
  prow.PoSn = normalizeDigits(snTxt);
  prow.PoSap = poSap;
  matchRowAgainstDb(prow, dbIndex, defs.CovMode, defs.CovTH);
  return prow;
}

export function unwrapQuotedMultiline(text) {
  if (!text || !text.includes('"')) return text;
  let out = '';
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (!inQ) {
      if (c === '"' && (i === 0 || '\t\n\r'.includes(text[i - 1]))) { inQ = true; continue; }
      out += c;
    } else {
      if (c === '"') {
        if (text[i + 1] === '"') { out += '"'; i++; continue; }
        if (i + 1 >= text.length || '\t\r\n'.includes(text[i + 1])) { inQ = false; continue; }
        out += c;
      } else if (c === '\r') {
        if (text[i + 1] === '\n') i++;
        out += ' ';
      } else if (c === '\n') {
        out += ' ';
      } else {
        out += c;
      }
    }
  }
  return out;
}

export function tryExtractUnifiedDims(line) {
  if (!line) return null;
  const normLine = normalizeDigits(line);
  if (normLine.includes('\t')) {
    const cols = normLine.split('\t');
    for (let c = 0; c + 2 < cols.length; c++) {
      const s0 = cols[c].trim(), s1 = cols[c + 1].trim(), s2 = cols[c + 2].trim();
      if (!/^\d+(?:,\d{3})*(?:\.\d+)?$/.test(s0) || !/^\d+(?:,\d{3})*(?:\.\d+)?$/.test(s1) || !/^\d+(?:\.\d+)?$/.test(s2)) continue;
      const n0 = parseNum(s0), n1 = parseNum(s1), n2 = parseNum(s2);
      if (n0 >= 30 && n0 <= 1200 && n1 >= 15 && n1 <= 300 && n2 >= 0.5 && n2 <= 4.0) {
        const uCell = (cols[c + 3] || '').trim();
        const uMatch = /^(M|MT|EA|PC|PCS|SET|NO|NOS|1\/M|1\/EA|م\.ط)$/i.test(uCell);
        let unitTok = '', qty = '';
        if (uMatch) {
          unitTok = uCell.toUpperCase();
          const qCell = (cols[c + 4] || '').trim();
          qty = /^\d+(?:,\d+)?(?:\.\d+)?$/.test(qCell) ? (qCell + ' ' + unitTok) : unitTok;
        }
        const dp = [];
        for (let k = 0; k < c; k++) {
          const v = cols[k].trim();
          if (!v) continue;
          if (dp.length === 0 && (/^\d{1,3}[\.)]?$/.test(v) || /^\d{5,11}$/.test(v))) continue;
          dp.push(v);
        }
        return { cw: n0, ch: n1, ct: n2, unitTok, qty, desc: dp.join(' ').trim() };
      }
    }
  }
  const flat = normLine.replace(/[\t\s]+/g, ' ').trim();
  const km = flat.match(/(?:^|\s)(\d{1,3}(?:,\d{3})+|\d{2,4})\s+(\d{2,3})\s+(\d(?:\.\d{1,2})?)\s+(M|MT|EA|PC|PCS|SET|NO|NOS|1\/M|1\/EA|م\.ط)(?:\s+(\d+(?:,\d+)?(?:\.\d+)?))?\b/i);
  if (km) {
    const n0 = parseNum(km[1]), n1 = parseNum(km[2]), n2 = parseNum(km[3]);
    if (n0 >= 30 && n0 <= 1200 && n1 >= 15 && n1 <= 300 && n2 >= 0.5 && n2 <= 4.0) {
      const unitTok = km[4].toUpperCase();
      const qty = km[5] ? (km[5] + ' ' + unitTok) : unitTok;
      const desc = flat.slice(0, km.index).trim().replace(/^(?:\d{5,11}\s+)?(?:\d{1,3}[\.)]?\s+)?/, '').trim();
      return { cw: n0, ch: n1, ct: n2, unitTok, qty, desc };
    }
  }
  const km2 = flat.match(/(?:^|\s)(\d{1,3}(?:,\d{3})+|\d{2,4})\s+(\d{2,3})\s+(\d(?:\.\d{1,2})?)\s+(\d+(?:,\d+)?(?:\.\d+)?)\s+(M|MT|EA|PC|PCS|SET|NO|NOS)\b/i);
  if (km2) {
    const n0 = parseNum(km2[1]), n1 = parseNum(km2[2]), n2 = parseNum(km2[3]);
    if (n0 >= 30 && n0 <= 1200 && n1 >= 15 && n1 <= 300 && n2 >= 0.5 && n2 <= 4.0) {
      const unitTok = km2[5].toUpperCase();
      const desc = flat.slice(0, km2.index).trim().replace(/^(?:\d{5,11}\s+)?(?:\d{1,3}[\.)]?\s+)?/, '').trim();
      return { cw: n0, ch: n1, ct: n2, unitTok, qty: km2[4] + ' ' + unitTok, desc };
    }
  }
  return null;
}

export function parseTableRows(aoa, defs, dbIndex) {
  const result = [];
  let activeMap = null;
  let hdrIdx = -1;
  for (let i = 0; i < Math.min(25, (aoa || []).length); i++) {
    const cand = tryDetectOrderHeader(aoa[i]);
    if (cand) { activeMap = cand; hdrIdx = i; break; }
  }
  if (activeMap) {
    let lineNo = 0;
    let sawRow = false;
    for (let i = hdrIdx + 1; i < aoa.length; i++) {
      const cols = aoa[i] || [];
      if (!cols.some(c => String(c ?? '').trim())) continue;
      const rep = tryDetectOrderHeader(cols);
      if (rep) { if (rep.ColW >= 0 || activeMap.ColW < 0) activeMap = rep; continue; }
      if (isUnitSubHeader(cols)) continue;
      const firstNe = cols.find(c => String(c ?? '').trim()) || '';
      if (sawRow && isFooterBoundary(firstNe)) break;
      lineNo++;
      const prow = buildRowFromMappedCols(lineNo, cols, activeMap, defs, dbIndex);
      if (!prow) { lineNo--; continue; }
      sawRow = true;
      result.push(prow);
    }
    if (result.length > 0) return result;
  }
  const text = (aoa || []).map(r => (r || []).map(c => String(c ?? '').trim()).join('\t')).join('\n');
  return parsePastedOrderText(text, defs, dbIndex);
}

function isVerticalCatalogDesc(txt) {
  return /\b(?:cable\s*tray|tray|trunk|duct|cover|elbow|tee|cross|reducer|c-?channel|channel|threaded\s*rod|acmon|ladder)\b/i.test(txt);
}

function tryParseVerticalPastedTable(rawLines, defs, dbIndex) {
  if (!rawLines || rawLines.length < 4) return [];
  if (rawLines.some(l => l.includes('\t'))) return [];
  const isHdrToken = t => /^(?:sn|s\/n|item\s*description|description|width|height|thickness|unit|qty|quantity|unit\s*price|total\s*price|mm|cm|egp|egp\s*\/\s*unit)$/i.test(t);
  const hdrCount = rawLines.filter(isHdrToken).length;
  if (hdrCount < 3) return [];

  const isUnitTok = s => /^(?:pcs?|ea|nos?|set|m|mt|m\.t|kg|roll|box)$/i.test(s);
  const isDescLine = s => /[A-Za-z\u0600-\u06FF]{3,}/.test(s) && !isUnitTok(s) && !isHdrToken(s);

  const blocks = [];
  let cur = null;
  let i = 0;
  while (i < rawLines.length) {
    const ln = rawLines[i];
    if (isHdrToken(ln)) { i++; continue; }
    const norm = normalizeDigits(ln);
    const next1 = rawLines[i + 1] ? normalizeDigits(rawLines[i + 1]) : '';

    if (/^\d{1,3}$/.test(norm) && next1 && isDescLine(next1)) {
      if (cur) blocks.push(cur);
      cur = { sn: norm, desc: rawLines[i + 1], dims: [], unit: '', qty: '' };
      i += 2;
      continue;
    }

    if (cur) {
      if (isUnitTok(norm) && !cur.unit) {
        cur.unit = norm.toUpperCase();
      } else if (/^\d+(?:[.,]\d+)?$/.test(norm)) {
        const n = parseNum(norm);
        if (cur.unit && !cur.qty && n > 0 && n <= 100000) {
          cur.qty = norm;
        } else if (!cur.unit && cur.dims.length < 3 && n > 0 && n <= 6000) {
          cur.dims.push(n);
        } else if (!cur.qty && n > 0 && n <= 100000) {
          cur.qty = norm;
        }
      } else if (isDescLine(norm)) {
        if (cur.dims.length === 0 && !cur.unit) {
          cur.desc += ' ' + ln;
        } else {
          blocks.push(cur);
          cur = { sn: String(blocks.length + 1), desc: ln, dims: [], unit: '', qty: '' };
        }
      }
    } else if (isDescLine(norm) && isVerticalCatalogDesc(norm)) {
      cur = { sn: String(blocks.length + 1), desc: ln, dims: [], unit: '', qty: '' };
    }
    i++;
  }
  if (cur) blocks.push(cur);

  const out = [];
  let lineNo = 0;
  for (const b of blocks) {
    if (!b.desc || isHeaderNoise(b.desc)) continue;
    const cw = b.dims[0] || 0;
    const ch = b.dims[1] || 0;
    const ct = b.dims[2] || 0;
    const qtyFull = (b.qty && b.unit) ? `${b.qty} ${b.unit}` : (b.qty || b.unit || '');
    lineNo++;
    const prow = parseSingleOrderLine(lineNo, b.desc, qtyFull, { colW: cw, colH: ch, colTH: ct }, defs);
    prow.PoSn = b.sn || String(lineNo);
    matchRowAgainstDb(prow, dbIndex, defs.CovMode, defs.CovTH);
    out.push(prow);
  }
  return out;
}

export function parsePastedOrderText(pastedText, defs, dbIndex) {
  const result = [];
  if (!pastedText || !pastedText.trim()) return result;
  const unwrapped = unwrapQuotedMultiline(String(pastedText).replace(/^\uFEFF/, ''));
  const rawLines = unwrapped.split(/\r?\n/).map(l => l.replace(/\u00A0/g, ' ').trim()).filter(Boolean);

  const verticalRows = tryParseVerticalPastedTable(rawLines, defs, dbIndex);
  if (verticalRows.length > 0) return verticalRows;

  const aoa = rawLines.map(l => l.includes('\t') ? l.split('\t') : [l]);
  let activeMap = null;
  let hdrIdx = -1;
  for (let i = 0; i < aoa.length; i++) {
    if (aoa[i].length >= 3) {
      const cand = tryDetectOrderHeader(aoa[i]);
      if (cand) { activeMap = cand; hdrIdx = i; break; }
    }
  }
  if (activeMap) {
    let lineNo = 0;
    let sawRow = false;
    for (let i = hdrIdx + 1; i < aoa.length; i++) {
      const cols = aoa[i];
      if (!cols.some(c => String(c ?? '').trim())) continue;
      const rep = tryDetectOrderHeader(cols);
      if (rep) { if (rep.ColW >= 0 || activeMap.ColW < 0) activeMap = rep; continue; }
      if (isUnitSubHeader(cols)) continue;
      const firstNe = cols.find(c => String(c ?? '').trim()) || '';
      if (sawRow && isFooterBoundary(firstNe)) break;
      if (cols.length < 2) continue;
      lineNo++;
      const prow = buildRowFromMappedCols(lineNo, cols, activeMap, defs, dbIndex);
      if (!prow) { lineNo--; continue; }
      sawRow = true;
      result.push(prow);
    }
    if (result.length > 0) return result;
  }

  let lineNo = 0;
  let sawOrder = false;
  for (const rl of rawLines) {
    const ln = rl.replace(/\s*[|¦]\s*/g, '\t').trim();
    if (!ln) continue;
    const normLn = normalizeDigits(ln);
    if (sawOrder && isFooterBoundary(normLn)) break;
    if (isHeaderNoise(normLn)) continue;
    if (/^\d{1,3}[\.)]?$/.test(normLn) || /^\d{5,11}$/.test(normLn)) continue;

    const mSap = normLn.match(/^(\d{7,10})(?:\s|\t|$)/);
    // FIXED: Avoid treating bare leading dimensions like "100 50 1.5" or "300 x 100" as PoSn!
    let mSn = null;
    if (!mSap) {
      const strictSn = normLn.match(/^(\d{1,3})(?:[\.)]\s*|\t+)(?!\s*[xX×*])/);
      if (strictSn) {
        mSn = strictSn;
      } else {
        // Allow bare serial number only if followed by letters (e.g. "1 HDG Tray 300x100"), not another number!
        const wordSn = normLn.match(/^(\d{1,3})\s+(?=[A-Za-z\u0600-\u06FF])/);
        if (wordSn && Number(wordSn[1]) <= 999) mSn = wordSn;
      }
    }

    const ext = tryExtractUnifiedDims(ln);
    let desc = ln;
    let cw = 0, ch = 0, ct = 0;
    let qty = '', unitTok = '';
    if (ext) {
      desc = ext.desc; cw = ext.cw; ch = ext.ch; ct = ext.ct; qty = ext.qty; unitTok = ext.unitTok; sawOrder = true;
    }
    if (!desc || isHeaderNoise(desc)) continue;
    if (cw <= 0 && !/(tray|tary|trunk|trank|cover|cov|elbow|\btee\b|equaltee|cross|reduc|ladder|chan|threaded|acmon|كابل|ترنك|غطا|كوع|حامل|مسلوب|صليب|تراي|تراى|سلم|\bW\s*\d{2,4}|\d+\s*[*xX×]\s*\d+)/i.test(normalizeDigits(desc))) continue;

    lineNo++;
    if (!ext && mSn) desc = desc.replace(/^\s*\d{1,3}(?:[\.)]\s*|\s+)/, '');
    const prow = parseSingleOrderLine(lineNo, desc, qty, { colW: cw, colH: ch, colTH: ct }, defs);
    prow.PoSn = mSn ? mSn[1] : '';
    prow.PoSap = mSap ? mSap[1] : '';
    if (prow.CadType === 'SC_COV' && result.length > 0) {
      const prev = result[result.length - 1];
      const du = (prow.ClientDesc || '').toUpperCase();
      if (prow.W1 <= 10 && prev.W1 >= 40) prow.W1 = prev.W1;
      const isBare = !/LENGTH|3000|2500|2000|STRAIGHT/.test(du);
      const isPc = ['EA', 'PC', 'PCS'].includes(unitTok) || /\b(EA|PC|PCS)\b/i.test(prow.QtyText || '');
      if (isBare && isPc) {
        const pck = getMatchingCoverKind(prev.CadType);
        if (pck && pck !== 'SC_COV' && Math.abs(prev.W1 - prow.W1) <= 1) {
          prow.CadType = pck;
          if (isW2KindFn(pck)) { prow.W2 = prev.W2; prow.W3 = prev.W3; }
          else { prow.W2 = 0; prow.W3 = 0; }
          prow.R = prev.R; prow.Angle = prev.Angle; prow.L = 0;
        }
      }
    }
    matchRowAgainstDb(prow, dbIndex, defs.CovMode, defs.CovTH);
    result.push(prow);
  }
  return result;
}

// ---------------- Engineering Flat Pattern, Weight & SAP 40-Char Calculator ----------------
export function calculateCadItem(input) {
  const typ = String(input.typ || 'ST').toUpperCase();
  const line = String(input.line || 'TRAY').toUpperCase();
  const isCov = typ.endsWith('_COV');
  const baseTyp = isCov ? typ.replace('_COV', '') : typ;

  const warnings = [];
  const rawW1 = parseNum(input.w1);
  const w1 = rawW1 > 0 ? rawW1 : 0;
  if (w1 <= 0) warnings.push('Enter W1 greater than 0');

  const rawW2 = parseNum(input.w2);
  const w2 = isW2KindFn(typ) ? (rawW2 > 0 ? rawW2 : w1) : w1;
  const rawW3 = parseNum(input.w3);
  const w3 = baseTyp === 'HT' ? (rawW3 > 0 ? rawW3 : w1) : w1;

  const rawH = parseNum(input.h);
  const h = isCov ? 25 : (rawH > 0 ? rawH : 0);
  // Vertical elbow covers bend along the tray/trunk body height H (NOT the 25mm cover lip!)
  const bodyH = rawH > 0 ? rawH : 100;
  if (!isCov && h <= 0) warnings.push('Enter height H greater than 0');

  const th = parseNum(input.th) > 0 ? parseNum(input.th) : 1.5;
  const L = parseNum(input.L) > 0 ? parseNum(input.L) : 3000;
  const R = parseNum(input.R) > 0 ? parseNum(input.R) : 200;
  const ang = parseNum(input.ang) > 0 ? Math.min(180, parseNum(input.ang)) : 90;
  const qty = Math.max(1, Math.round(parseNum(input.qty) || 1));
  const fin = String(input.fin || 'HDG50').toUpperCase();
  const customRal = String(input.customRal || '').replace(/\D/g, '').slice(0, 4);
  const withCov = !isCov && typ !== 'CCHAN' && Boolean(input.withCov);
  const covTh = parseNum(input.covTh) > 0 ? parseNum(input.covTh) : 1.25;

  const isAlu = line === 'ALU' || fin === 'ALU';
  const density = isAlu ? 2.70 : 7.85;
  const kAdd = Math.abs(th - 1.5) < 0.05 ? 14 : (Math.abs(th - 2.0) < 0.05 ? 11 : (th <= 1.25 ? 15 : 10));
  const radAng = ang * Math.PI / 180;

  let flatW = 0;
  let effLen = L;
  let areaOne = 0;
  let covArea = 0;
  let geomNote = '';

  if (typ === 'SC_COV') {
    flatW = (w1 + 5) + 50; // 25mm lip each side + 5mm clearance
    areaOne = (flatW / 1000) * (effLen / 1000);
    geomNote = 'Straight Cover (W1 + 5 mm clearance + two 25 mm lips)';
  } else if (typ === 'ST' || typ === 'SD') {
    flatW = w1 + 2 * h + kAdd;
    areaOne = (flatW / 1000) * (effLen / 1000);
    geomNote = 'Straight = W1 + 2xH + Bend Allowance';
  } else if (typ === 'CCHAN') {
    flatW = w1 + 2 * h + 20;
    areaOne = (flatW / 1000) * (effLen / 1000);
    geomNote = 'Approx. C-Channel = W1 + 2xH + 20 mm (return lips)';
  } else if (baseTyp === 'HE') {
    // Horizontal bend in W1 plane
    const centerR = R + w1 * 0.5;
    effLen = Math.round(centerR * radAng + 200);
    flatW = isCov ? (w1 + 55) : (w1 + 2 * h + kAdd);
    areaOne = (flatW / 1000) * (effLen / 1000);
    geomNote = 'Horizontal Elbow: arc along W1 axis + two 200 mm legs';
  } else if (baseTyp === 'VOE' || baseTyp === 'VIE') {
    // Vertical elbow bends around the body HEIGHT axis (bodyH), NOT width (W1) or 25mm cover lip!
    const arcRadius = isCov
      ? (baseTyp === 'VOE' ? R + bodyH : R)
      : (R + h * 0.5);
    effLen = Math.round(arcRadius * radAng + 200);
    flatW = isCov ? (w1 + 55) : (w1 + 2 * h + kAdd);
    if (isCov) {
      areaOne = (flatW / 1000) * (effLen / 1000);
    } else {
      // Body bottom plate follows inner/outer radius while side walls follow the H-span annular sector
      const bottomLen = (baseTyp === 'VOE' ? (R + h) : R) * radAng + 200;
      const baseArea = (w1 / 1000) * (bottomLen / 1000);
      const sideArcSector = 0.5 * (Math.pow(R + h, 2) - Math.pow(R, 2)) * radAng;
      const sideWallsArea = 2 * ((sideArcSector + 200 * h) / 1e6);
      areaOne = baseArea + sideWallsArea;
    }
    geomNote = `Vertical Elbow (${baseTyp}): bend along H axis (not W1) + two 200 mm legs`;
  } else if (['CR', 'RR', 'LR'].includes(baseTyp)) {
    effLen = 350;
    const avgW = (w1 + w2) / 2;
    flatW = isCov ? (avgW + 55) : (avgW + 2 * h + kAdd);
    // Tapered wall factor for accurate slanted edge length
    const dx = baseTyp === 'CR' ? Math.abs(w1 - w2) / 2 : Math.abs(w1 - w2);
    const slantLen = Math.hypot(effLen, dx);
    if (isCov) {
      areaOne = ((avgW + 5) / 1000) * (effLen / 1000) + 2 * (0.025 * (slantLen / 1000));
    } else {
      const baseArea = (avgW / 1000) * (effLen / 1000);
      const wallsArea = (baseTyp === 'CR'
        ? 2 * slantLen * (h + kAdd / 2)
        : (effLen + slantLen) * (h + kAdd / 2)) / 1e6;
      areaOne = baseArea + wallsArea;
    }
    geomNote = 'Reducer L=350 mm (including sloped transition sides)';
  } else if (baseTyp === 'HT') {
    // FIXED: True Horizontal Tee surface geometry (main run W1/W3 + branch W2 + 2 curved throat fillets)
    const wMainAvg = (w1 + w3) / 2;
    const L_main = w2 + 2 * R + 200;
    const L_branch = R + 100;
    effLen = Math.round(L_main);
    flatW = isCov ? (wMainAvg + 55) : (wMainAvg + 2 * h + kAdd);
    const filletFactor = 1 - Math.PI / 4; // ~0.2146 per 90° quadrant
    const baseMm2 = (wMainAvg * L_main) + (w2 * L_branch) + (2 * R * R * filletFactor);
    if (isCov) {
      const covBaseMm2 = ((wMainAvg + 5) * L_main) + ((w2 + 5) * L_branch) + (2 * R * R * filletFactor);
      const straightLipMm = L_main + (2 * 100) + (2 * 100);
      const arcLipMm = Math.PI * R;
      areaOne = (covBaseMm2 + (straightLipMm + arcLipMm) * 25) / 1e6;
    } else {
      const wallStraightMm = L_main + 400; // back full wall + 4 tangent legs (100mm each)
      const wallArcMm = Math.PI * R;       // 2 quarter-circle throat walls
      const wallH = h + kAdd / 2;
      areaOne = (baseMm2 + (wallStraightMm + wallArcMm) * wallH) / 1e6;
    }
    geomNote = `H.Tee: main run (${fmtNum(wMainAvg)}x${fmtNum(L_main)}) + branch (${fmtNum(w2)}x${fmtNum(L_branch)}) + R${fmtNum(R)} radii`;
  } else {
    // HC: Horizontal Cross (main run W1 + 2 branches W2 + 4 throat fillets)
    const L_main = w2 + 2 * R + 200;
    const L_branch = R + 100;
    effLen = Math.round(L_main);
    flatW = isCov ? (w1 + 55) : (w1 + 2 * h + kAdd);
    const filletFactor = 1 - Math.PI / 4;
    const baseMm2 = (w1 * L_main) + (2 * w2 * L_branch) + (4 * R * R * filletFactor);
    if (isCov) {
      const covBaseMm2 = ((w1 + 5) * L_main) + (2 * (w2 + 5) * L_branch) + (4 * R * R * filletFactor);
      const lipMm = 800 + (2 * Math.PI * R); // 8 tangent legs (100mm) + 4 quarter arcs
      areaOne = (covBaseMm2 + lipMm * 25) / 1e6;
    } else {
      const wallMm = 800 + (2 * Math.PI * R);
      const wallH = h + kAdd / 2;
      areaOne = (baseMm2 + wallMm * wallH) / 1e6;
    }
    geomNote = `H.Cross: main run + 2 branches + 4x R${fmtNum(R)} radii`;
  }

  let wtKg = warnings.length ? 0 : areaOne * th * density;
  let areaTwo = warnings.length ? 0 : areaOne * 2;
  if (!warnings.length && withCov) {
    const covRes = calculateCadItem({
      ...input,
      typ: getMatchingCoverKind(typ) || 'SC_COV',
      th: covTh,
      withCov: false,
      qty: 1
    });
    covArea = covRes.areaOne;
    wtKg += covRes.wtKg;
    areaTwo += covArea * 2;
  }

  // SAP 40-char Name Builder (consistent Aluminum prefix whether set via Line or Finish)
  const sufLetter = isAlu ? 'A' : (line === 'TRUNK' ? 'D' : 'T');
  let codeTok = typ;
  if (typ === 'CCHAN') codeTok = 'C-CHAN';
  else if (typ === 'SC_COV') codeTok = 'SC COV';
  else if (['HE', 'VOE', 'VIE'].includes(baseTyp)) codeTok = `${baseTyp}${sufLetter}${fmtNum(ang)}${isCov ? ' COV' : ''}`;
  else if (['HT', 'HC', 'CR', 'RR', 'LR'].includes(baseTyp)) codeTok = `${baseTyp}${sufLetter}${isCov ? ' COV' : ''}`;

  let wPart = `W${fmtNum(w1)}`;
  if (baseTyp === 'HT') {
    if (w1 === w2 && w2 === w3) wPart = `W${fmtNum(w1)}-${fmtNum(w1)}`;
    else if (w1 === w3) wPart = `W${fmtNum(w1)}-${fmtNum(w2)}`;
    else if (w1 === w2) wPart = `W${fmtNum(w1)}-${fmtNum(w3)}`;
    else if (w2 === w3) wPart = `W${fmtNum(w2)}-${fmtNum(w1)}`;
    else wPart = `W${fmtNum(w1)}-${fmtNum(w2)}-${fmtNum(w3)}`;
  } else if (['HC', 'CR', 'RR', 'LR'].includes(baseTyp)) {
    wPart = `W${fmtNum(Math.max(w1, w2))}-${fmtNum(Math.min(w1, w2))}`;
  }

  let pre = 'HDG';
  let suf = '50 M';
  if (isAlu) {
    pre = 'ALU';
    suf = '';
    if (fin === 'CUSTOM_RAL' && customRal) { pre = 'ALU GLP'; suf = customRal; }
    else if (fin.startsWith('GL/')) { pre = 'ALU GLP'; suf = fin.slice(3); }
    else if (fin.startsWith('GLP')) { pre = 'ALU GLP'; suf = fin.slice(3); }
  } else {
    if (fin === 'HDG70') { pre = 'HDG'; suf = '70 M'; }
    else if (fin === 'HDG85') { pre = 'HDG'; suf = '85 M'; }
    else if (fin === 'GL' || fin === 'GLV') { pre = 'GLV'; suf = ''; }
    else if (fin === 'CUSTOM_RAL') { pre = 'GLP'; suf = customRal || '7032'; }
    else if (fin.startsWith('GL/')) { pre = 'GLP'; suf = fin.slice(3); }
    else if (fin.startsWith('GLP')) { pre = 'GLP'; suf = fin.slice(3); }
  }

  const parts = [pre, codeTok, wPart];
  if (!isCov) parts.push(`H${fmtNum(h)}`);
  parts.push(`TH${fmtNum(th)}`);
  if (withCov) parts.push(`+C${fmtNum(covTh)}`);
  if (['ST', 'SD', 'SC_COV', 'CCHAN'].includes(typ)) parts.push(`L${fmtNum(L)}`);
  if (['HE', 'VOE', 'VIE', 'HT', 'HC'].includes(baseTyp)) parts.push(`R${fmtNum(R)}`);
  if (suf) parts.push(suf);

  const sapName = parts.join(' ');
  return {
    flatW,
    effLen,
    areaOne,
    covArea,
    wtKg,
    totalWtKg: wtKg * qty,
    totalAreaM2: areaTwo * qty,
    sapName,
    sapLen: sapName.length,
    isOver40: sapName.length > 40,
    geomNote,
    warnings
  };
}

// ---------------- Order-Level Weight, Paint Area & Suggested SAP Name Estimator ----------------
const CALC_SUPPORTED_TYPES = new Set([
  'ST', 'SD', 'HE', 'VOE', 'VIE', 'HT', 'HC', 'CR', 'RR', 'LR',
  'SC_COV', 'HE_COV', 'VOE_COV', 'VIE_COV', 'HT_COV', 'HC_COV', 'CR_COV', 'RR_COV', 'LR_COV', 'CCHAN'
]);

export function parseQtyNumber(qtyText) {
  const s = normalizeDigits(String(qtyText || '')).trim();
  if (!s) return 0;
  const m = s.match(/(\d+(?:,\d{3})*(?:\.\d+)?)/);
  if (!m) return 0;
  const val = parseNum(m[1]);
  return Number.isFinite(val) && val > 0 ? val : 0;
}

export function detectQtyUnit(qtyText) {
  const s = String(qtyText || '').trim();
  if (/\b(?:M|MT|LM|MTR|METERS?|1\/M)\b|م\.ط|متر/i.test(s)) return 'M';
  return 'Pcs';
}

export function parseQtyPieces(qtyText, cadType, lengthMm = 3000) {
  const val = parseQtyNumber(qtyText);
  if (val <= 0) return 1;
  const isMeter = detectQtyUnit(qtyText) === 'M';
  const k = String(cadType || '').toUpperCase();
  if (isMeter && LENGTH_KINDS.has(k)) {
    const lenM = (Number(lengthMm) > 0 ? Number(lengthMm) : 3000) / 1000;
    return lenM > 0 ? val / lenM : val;
  }
  return val;
}

export function estimateRowMetrics(row) {
  if (!row) return null;
  const typ = String(row.CadType || '').toUpperCase();
  if (!CALC_SUPPORTED_TYPES.has(typ) || !(Number(row.W1) > 0)) return null;

  const isCov = typ.endsWith('_COV');
  const fin = String(row.Finish || 'HDG50').toUpperCase();
  const lt = String(row.LineType || '').toLowerCase();
  let line = 'TRAY';
  if (fin === 'ALU') line = 'ALU';
  else if (lt === 'trunk' || typ === 'SD') line = 'TRUNK';

  const qtyPcs = parseQtyPieces(row.QtyText, typ, row.L || 3000);
  const res = calculateCadItem({
    typ,
    line,
    w1: row.W1,
    w2: row.W2 || row.W1,
    w3: row.W3 || row.W1,
    h: row.H || 100,
    th: row.TH || 1.5,
    L: row.L || 3000,
    R: row.R || 200,
    ang: row.Angle || 90,
    qty: 1,
    fin: fin === 'ANY' ? 'HDG50' : fin,
    withCov: Boolean(row.WithCover) && !isCov && typ !== 'CCHAN',
    covTh: row.CoverTH || 1.25
  });
  if (res.warnings.length > 0) return null;
  return {
    qtyPcs,
    wtKg: res.wtKg,
    totalWtKg: res.wtKg * qtyPcs,
    totalAreaM2: res.totalAreaM2 * qtyPcs,
    sapName: res.sapName,
    sapLen: res.sapLen,
    isOver40: res.isOver40
  };
}

export function estimateOrderTotals(rows) {
  let totalWtKg = 0;
  let totalAreaM2 = 0;
  let calcCount = 0;
  let skippedCount = 0;
  for (const r of rows || []) {
    const m = estimateRowMetrics(r);
    if (m) {
      totalWtKg += m.totalWtKg;
      totalAreaM2 += m.totalAreaM2;
      calcCount++;
    } else {
      skippedCount++;
    }
  }
  return { totalWtKg, totalAreaM2, calcCount, skippedCount };
}

// ---------------- Automatic Accessories / BOM Estimator (No Pricing) ----------------
export function estimateOrderAccessories(rows) {
  let straightPcs = 0;
  let straightMeters = 0;
  let fittingPcs = 0;
  let coverPcs = 0;
  let joints = 0;
  let coverClamps = 0;

  for (const r of rows || []) {
    if (!r) continue;
    const typ = String(r.CadType || '').toUpperCase();
    if (typ === 'HARDWARE' || typ === 'OTHER') continue;
    const lenMm = Number(r.L) > 0 ? Number(r.L) : 3000;
    const pcsRaw = parseQtyPieces(r.QtyText, typ, lenMm);
    const pcs = Math.max(1, Math.ceil(pcsRaw || 1));

    if (typ === 'SC_COV') {
      coverPcs += pcs;
      coverClamps += pcs * 4;
      continue;
    }
    if (typ.endsWith('_COV')) {
      coverPcs += pcs;
      coverClamps += pcs * 2;
      continue;
    }
    if (typ === 'ST' || typ === 'SD' || typ === 'LADDER') {
      straightPcs += pcs;
      straightMeters += pcs * (lenMm / 1000);
      joints += Math.max(0, pcs - 1);
      if (r.WithCover) {
        coverPcs += pcs;
        coverClamps += pcs * 4;
      }
      continue;
    }
    if (typ === 'CCHAN') {
      straightPcs += pcs;
      straightMeters += pcs * (lenMm / 1000);
      continue;
    }
    // Fittings
    fittingPcs += pcs;
    if (typ === 'HC') joints += pcs * 4;
    else if (typ === 'HT' || typ === 'VT') joints += pcs * 3;
    else joints += pcs * 2;

    if (r.WithCover) {
      coverPcs += pcs;
      coverClamps += pcs * 2;
    }
  }

  const splicePlates = joints * 2; // left + right side per joint
  const boltsSets = splicePlates * 4; // approx. 4 M8/M10 carriage bolt/nut/washer sets per plate
  const supportBrackets = straightMeters > 0 ? Math.ceil(straightMeters / 1.5) : 0; // approx. every 1.5m
  const hasItems = straightPcs > 0 || fittingPcs > 0 || coverPcs > 0;
  return {
    hasItems,
    straightPcs,
    straightMeters: Number(straightMeters.toFixed(1)),
    fittingPcs,
    coverPcs,
    splicePlates,
    boltsSets,
    supportBrackets,
    coverClamps
  };
}

// ---------------- Packing / Loading Weight Summary (No Pricing) ----------------
export function estimateOrderPacking(rows) {
  let bodyWtKg = 0;
  let coverWtKg = 0;
  let straightPcs = 0;
  let straightMeters = 0;
  let fittingPcs = 0;
  let coverPcs = 0;
  let nonCadPcs = 0;
  let calcCount = 0;
  let skippedCount = 0;

  for (const r of rows || []) {
    if (!r) continue;
    const typ = String(r.CadType || '').toUpperCase();
    if (typ === 'HARDWARE' || typ === 'OTHER') {
      nonCadPcs += Math.max(1, Math.ceil(parseQtyPieces(r.QtyText, typ, 3000) || 1));
      skippedCount++;
      continue;
    }
    const lenMm = Number(r.L) > 0 ? Number(r.L) : 3000;
    const pcs = Math.max(1, Math.ceil(parseQtyPieces(r.QtyText, typ, lenMm) || 1));
    const m = estimateRowMetrics(r);
    if (m) {
      calcCount++;
      if (typ.endsWith('_COV')) {
        coverWtKg += m.totalWtKg;
      } else {
        bodyWtKg += m.totalWtKg;
        // Rough attached-cover weight estimate when WithCover is requested on a body line
        if (r.WithCover) {
          const covTh = Number(r.CoverTH) > 0 ? Number(r.CoverTH) : (Number(r.W1) >= 400 ? 1.5 : 1.25);
          const covTyp = typ === 'ST' || typ === 'SD' || typ === 'LADDER' ? 'SC_COV' : (typ + '_COV');
          const covCalc = calculateCadItem({
            typ: covTyp,
            line: r.LineType || 'TRAY',
            w1: Number(r.W1) || 0,
            w2: Number(r.W2) || 0,
            w3: Number(r.W3) || 0,
            h: Number(r.H) || 0,
            th: covTh,
            L: lenMm,
            R: Number(r.R) || 200,
            ang: Number(r.Angle) || 90,
            fin: r.Finish || 'HDG50',
            qty: pcs
          });
          if (covCalc && covCalc.totalWtKg > 0) coverWtKg += covCalc.totalWtKg;
        }
      }
    } else {
      skippedCount++;
    }

    if (typ.endsWith('_COV')) {
      coverPcs += pcs;
    } else if (typ === 'ST' || typ === 'SD' || typ === 'LADDER' || typ === 'CCHAN') {
      straightPcs += pcs;
      straightMeters += pcs * (lenMm / 1000);
      if (r.WithCover) coverPcs += pcs;
    } else {
      fittingPcs += pcs;
      if (r.WithCover) coverPcs += pcs;
    }
  }

  const totalWtKg = Number((bodyWtKg + coverWtKg).toFixed(1));
  const totalTons = Number((totalWtKg / 1000).toFixed(2));
  const straightBundles = straightPcs > 0 ? Math.ceil(straightPcs / 10) : 0; // ~10 lengths / bundle
  const fittingBoxes = fittingPcs > 0 ? Math.ceil(fittingPcs / 8) : 0; // ~8 fittings / crate or box
  const estPallets = totalWtKg > 0 ? Math.max(1, Math.ceil(totalWtKg / 500)) : 0; // ~500 kg / pallet estimate
  const estStraps = (straightBundles * 2) + (fittingBoxes * 2);

  return {
    hasItems: (rows || []).length > 0,
    bodyWtKg: Number(bodyWtKg.toFixed(1)),
    coverWtKg: Number(coverWtKg.toFixed(1)),
    totalWtKg,
    totalTons,
    straightPcs,
    straightMeters: Number(straightMeters.toFixed(1)),
    fittingPcs,
    coverPcs,
    nonCadPcs,
    totalPcs: straightPcs + fittingPcs + coverPcs + nonCadPcs,
    straightBundles,
    fittingBoxes,
    estPallets,
    estStraps,
    calcCount,
    skippedCount
  };
}

export function buildPackingSummaryText(rows, sourceName) {
  const p = estimateOrderPacking(rows);
  if (!p.hasItems) return '';
  return [
    `*Packing & Weight Summary — ${sourceName || 'Order'}*`,
    `Body Weight: ${p.bodyWtKg.toFixed(1)} kg`,
    `Cover Weight (est.): ${p.coverWtKg.toFixed(1)} kg`,
    `Total Weight: *${p.totalWtKg.toFixed(1)} kg (${p.totalTons.toFixed(2)} ton)*`,
    `Pieces: Straight ${p.straightPcs} (${p.straightMeters} m) | Fittings ${p.fittingPcs} | Covers ${p.coverPcs}${p.nonCadPcs ? ' | Hardware ' + p.nonCadPcs : ''}`,
    `Est. Loading: ${p.straightBundles} bundle(s) | ${p.fittingBoxes} box(es) | ${p.estPallets} pallet(s) | ${p.estStraps} strap(s)`,
    `(Warehouse loading estimate — verify actual scale weight before dispatch)`
  ].join('\n');
}

// ---------------- Privacy-Safe Local Order Usage Insights (No Pricing) ----------------
export function computeUsageStats(currentRows, historyList = [], templatesList = []) {
  const pool = [];
  if (Array.isArray(currentRows) && currentRows.length) pool.push(...currentRows);
  for (const h of historyList || []) {
    if (h && Array.isArray(h.rows)) pool.push(...h.rows);
  }
  const matched = pool.filter(r => r && (r.Status === 'EXACT MATCH' || r.Status === 'BODY+COV MATCH')).length;
  const missing = pool.filter(r => r && String(r.Status || '').startsWith('GEN')).length;
  const review = pool.filter(r => r && ['CHECK DIMS', 'DIFF FINISH', 'DIFF COV TH'].includes(r.Status)).length;
  const nonCad = pool.filter(r => r && r.Status === 'NON-CAD').length;
  const totalItems = pool.length;
  const cadTotal = totalItems - nonCad;
  const matchRatePct = cadTotal > 0 ? Math.round((matched / cadTotal) * 100) : 0;

  const topOf = keyFn => {
    const map = new Map();
    for (const r of pool) {
      if (!r) continue;
      const k = String(keyFn(r) || '').trim();
      if (!k || k === '0') continue;
      map.set(k, (map.get(k) || 0) + 1);
    }
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, count]) => ({ label, count }));
  };

  return {
    savedOrders: (historyList || []).length,
    templatesCount: (templatesList || []).length,
    totalItems,
    matched,
    missing,
    review,
    nonCad,
    matchRatePct,
    topTypes: topOf(r => r.CadType),
    topFinishes: topOf(r => r.Finish),
    topWidths: topOf(r => Number(r.W1) > 0 ? `W${fmtNum(r.W1)}` : '')
  };
}

// ---------------- WhatsApp Summary & Missing SAP Request (No Pricing) ----------------
export function buildWhatsAppSummary(rows, sourceName) {
  const safeRows = rows || [];
  const matched = safeRows.filter(r => r.Status === 'EXACT MATCH' || r.Status === 'BODY+COV MATCH');
  const missing = safeRows.filter(r => String(r.Status || '').startsWith('GEN'));
  const review = safeRows.filter(r => ['CHECK DIMS', 'DIFF FINISH', 'DIFF COV TH'].includes(r.Status));
  const nonCad = safeRows.filter(r => r.Status === 'NON-CAD');

  let txt = `*kama Mobile APP (Construction Sector) — ${sourceName || 'Order'}*\n`;
  txt += `Total: ${safeRows.length} | Matched: ${matched.length} | No SAP Code: ${missing.length} | Review: ${review.length} | Non-CAD: ${nonCad.length}\n\n`;

  if (matched.length) {
    txt += `*✅ SAP Codes Ready:*\n`;
    matched.slice(0, 35).forEach(r => {
      const covTxt = r.SapCover ? ` + Cov:${r.SapCover}` : '';
      txt += `- #${r.PoSn || r.LineNo}: ${r.CadType} W${fmtNum(r.W1)}${r.W2 > 0 ? '-' + fmtNum(r.W2) : ''} TH${fmtNum(r.TH)} (${r.Finish}) => *${r.SapMain}*${covTxt}${r.QtyText ? ' [' + r.QtyText + ']' : ''}\n`;
    });
    if (matched.length > 35) txt += `... and ${matched.length - 35} more matched item(s) (see Excel report).\n`;
  }
  if (missing.length) {
    txt += `\n*🛠️ Items Without SAP Code:*\n`;
    missing.slice(0, 30).forEach(r => {
      const extra = r.SapMain ? ` [Body OK: ${r.SapMain}]` : (r.SapCover ? ` [Cov OK: ${r.SapCover}]` : '');
      txt += `- #${r.PoSn || r.LineNo}: ${statusLabel(r.Status)} ${r.CadType} W${fmtNum(r.W1)}${r.W2 > 0 ? '-' + fmtNum(r.W2) : ''} H${fmtNum(r.H)} TH${fmtNum(r.TH)} (${r.Finish})${extra}\n`;
    });
    if (missing.length > 30) txt += `... and ${missing.length - 30} more missing item(s) (see Excel report).\n`;
  }
  if (review.length) {
    txt += `\n*⚠️ Needs Review:*\n`;
    review.slice(0, 30).forEach(r => {
      txt += `- #${r.PoSn || r.LineNo}: ${statusLabel(r.Status)} (${r.AuditFlags || r.MatchNote})\n`;
    });
    if (review.length > 30) txt += `... and ${review.length - 30} more item(s) requiring review.\n`;
  }
  return txt;
}

export function buildMissingSapSummary(rows, sourceName) {
  const missing = (rows || []).filter(r => String(r.Status || '').startsWith('GEN'));
  if (missing.length === 0) return '';
  let txt = `*SAP Master Data Request — ${sourceName || 'Order'}*\n`;
  txt += `Items needing new SAP code: *${missing.length}*\n\n`;
  missing.slice(0, 45).forEach(r => {
    const est = estimateRowMetrics(r);
    const sug = est ? `\n  Suggested (${est.sapLen}/40): \`${est.sapName}\`${est.isOver40 ? ' ⚠️>40' : ''}` : '';
    const w2Part = r.W2 > 0 ? `-${fmtNum(r.W2)}` : '';
    const hPart = r.H > 0 ? ` H${fmtNum(r.H)}` : '';
    const rPart = r.R > 0 ? ` R${fmtNum(r.R)}` : '';
    const lPart = r.L > 0 ? ` L${fmtNum(r.L)}` : '';
    const covPart = r.WithCover ? ` +Cov${r.CoverTH > 0 ? '(' + fmtNum(r.CoverTH) + ')' : ''}` : '';
    txt += `- #${r.PoSn || r.LineNo}: ${r.CadType} (${r.LineType}) W${fmtNum(r.W1)}${w2Part}${hPart} TH${fmtNum(r.TH)}${rPart}${lPart}${covPart} [${r.Finish}]${r.QtyText ? ' — ' + r.QtyText : ''}${sug}\n`;
  });
  if (missing.length > 45) txt += `\n... and ${missing.length - 45} more item(s) (see Excel sheet).`;
  return txt;
}

// ---------------- Desktop JSON Export & Strict Import Validation ----------------
const DESKTOP_BOOL_FIELDS = new Set(['Selected', 'WithCover', 'OrigWithCover', 'MissingW2', 'HasHardBlock']);
const DESKTOP_NUM_FIELDS = new Set(['LineNo', 'W1', 'W2', 'W3', 'H', 'TH', 'R', 'Angle', 'L', 'CoverTH', 'OrigCoverTH', 'OrigTH']);

export function stripForDesktopJson(rows) {
  return (rows || []).map(r => {
    const clean = {};
    for (const key of DESKTOP_JSON_FIELDS) {
      if (r[key] !== undefined && r[key] !== null) {
        clean[key] = r[key];
      } else if (DESKTOP_BOOL_FIELDS.has(key)) {
        clean[key] = false;
      } else if (DESKTOP_NUM_FIELDS.has(key)) {
        clean[key] = 0;
      } else {
        clean[key] = '';
      }
    }
    return clean;
  });
}

export function validateAndNormalizePoJson(arr) {
  if (!Array.isArray(arr)) throw new Error('Invalid JSON file: expected an array of order rows.');
  const rows = [];
  let skipped = 0;
  for (let i = 0; i < arr.length; i++) {
    const raw = arr[i];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { skipped++; continue; }
    const cad = String(raw.CadType || 'ST').toUpperCase().trim().slice(0, 20);
    const fin = normalizeFinish(raw.Finish || '') || 'HDG50';
    const row = {
      LineNo: Number.isFinite(Number(raw.LineNo)) && Number(raw.LineNo) > 0 ? Math.round(Number(raw.LineNo)) : (rows.length + 1),
      Selected: Boolean(raw.Selected),
      Status: String(raw.Status || '').slice(0, 32),
      ClientDesc: String(raw.ClientDesc || '').slice(0, 600),
      QtyText: String(raw.QtyText || '').slice(0, 60),
      CadType: cad,
      LineType: String(raw.LineType || 'Tray').slice(0, 24),
      W1: Math.max(0, parseNum(raw.W1)),
      W2: Math.max(0, parseNum(raw.W2)),
      W3: Math.max(0, parseNum(raw.W3)),
      H: Math.max(0, parseNum(raw.H)),
      TH: Math.max(0, parseNum(raw.TH)),
      R: Math.max(0, parseNum(raw.R)),
      Angle: parseNum(raw.Angle) > 0 ? parseNum(raw.Angle) : 90,
      L: Math.max(0, parseNum(raw.L)),
      WithCover: Boolean(raw.WithCover),
      CoverTH: Math.max(0, parseNum(raw.CoverTH)),
      Finish: fin,
      SapMain: cleanSapCodeCell(raw.SapMain) || String(raw.SapMain || '').replace(/[^\w\-]/g, '').slice(0, 20),
      SapCover: cleanSapCodeCell(raw.SapCover) || String(raw.SapCover || '').replace(/[^\w\-]/g, '').slice(0, 20),
      SapScope: String(raw.SapScope || '').slice(0, 40),
      MatchNote: String(raw.MatchNote || '').slice(0, 400),
      GenOutput: String(raw.GenOutput || '').slice(0, 200),
      GenAction: String(raw.GenAction || 'NONE').slice(0, 16),
      OrigWithCover: Boolean(raw.OrigWithCover ?? raw.WithCover),
      OrigCoverTH: Math.max(0, parseNum(raw.OrigCoverTH ?? raw.CoverTH)),
      OrigTH: Math.max(0, parseNum(raw.OrigTH ?? raw.TH)),
      MissingW2: Boolean(raw.MissingW2),
      PoSn: String(raw.PoSn || '').slice(0, 24),
      PoSap: cleanSapCodeCell(raw.PoSap) || String(raw.PoSap || '').replace(/[^\d]/g, '').slice(0, 16),
      BaseAuditFlags: String(raw.BaseAuditFlags || '').slice(0, 240),
      AuditFlags: String(raw.AuditFlags || '').slice(0, 320),
      HasHardBlock: Boolean(raw.HasHardBlock),
      _hasExpFin: true,
      _hasExpR: parseNum(raw.R) > 0,
      _hasExpL: parseNum(raw.L) > 0
    };
    rows.push(row);
  }
  return { rows, skipped };
}

// ---------------- GitHub Gist Access Helpers ----------------
export function generateSecurePassword(length = 10) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$';
  const maxValid = 256 - (256 % chars.length);
  const cryptoObj = globalThis.crypto;
  let out = '';
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    while (out.length < length) {
      const buf = new Uint8Array(length * 2);
      cryptoObj.getRandomValues(buf);
      for (const byte of buf) {
        if (byte < maxValid && out.length < length) out += chars[byte % chars.length];
      }
    }
    return 'Km-' + out;
  }
  throw new Error('Secure random generator unavailable');
}

export function parseGistText(txt) {
  const devices = [];
  let killAll = false;
  for (const raw of String(txt || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^(KILL_ALL|DISABLE_ALL|REVOKE_ALL)$/i.test(line)) { killAll = true; continue; }
    let blocked = false;
    let body = line;
    if (body.startsWith('#')) {
      const un = body.replace(/^#+\s*/, '').trim();
      if (/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}/i.test(un)) { blocked = true; body = un; }
      else continue;
    }
    if (!body.includes('|') && !/^[A-Z0-9]{4}-[A-Z0-9]{4}/i.test(body)) continue;
    if (body.includes('|')) {
      const segs = body.split('|').map(s => s.trim());
      const id = segs[0] || '';
      const pass = segs[1] || '';
      let name = '';
      let role = 'ADMIN';
      if (segs.length >= 4) { name = segs[2]; role = segs[3].toUpperCase() === 'USER' ? 'USER' : 'ADMIN'; }
      else if (segs.length === 3) {
        if (/^(USER|ADMIN)$/i.test(segs[2])) role = segs[2].toUpperCase();
        else name = segs[2];
      }
      if (id) devices.push({ id, pass, name, role, blocked });
    } else {
      const toks = body.split(/\s+/);
      devices.push({ id: toks[0], pass: '', name: toks.slice(1).join(' '), role: 'ADMIN', blocked });
    }
  }
  return { devices, killAll };
}

export function buildGistText(devices, killAll) {
  const lines = [
    `# KAMA CAD & ERP Suite (${APP_VERSION}) - Remote Access, Per-Device Password & Role List`,
    '# Format: DEVICE-ID | PASSWORD | Name | ROLE (ADMIN or USER)'
  ];
  if (killAll) lines.push('KILL_ALL');
  for (const d of devices || []) {
    const prefix = d.blocked ? '# ' : '';
    if (d.pass || d.role === 'USER') lines.push(`${prefix}${d.id} | ${d.pass || ''} | ${d.name || 'PC'} | ${d.role || 'ADMIN'}`);
    else lines.push(`${prefix}${d.id} ${d.name || ''}`.trim());
  }
  return lines.join('\n') + '\n';
}

// ---------------- CSV Export Helper (Formula-injection safe) ----------------
export function escapeCsvCell(v) {
  let s = String(v ?? '');
  // Guard against Excel CSV formula injection when exporting untrusted ClientDesc
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

// Phone wording for the internal GEN * states (no drawing generation on mobile)
export function statusLabel(s) {
  const map = { 'GEN CAD': 'NO CODE', 'GEN BOTH': 'NO CODE (BODY+COV)', 'GEN BODY': 'NO BODY CODE', 'GEN COVER': 'NO COVER CODE' };
  return map[s] || s || '';
}
