// ============================================================================
// KAMA Mobile APP v1.2.0 — BOQ Revision Compare Engine (Zero Pricing)
// ============================================================================
// Compares two versions of an order (Rev A vs Rev B) to highlight Added,
// Removed, Modified (exact field deltas), and Unchanged items.
// ============================================================================

const TRACKED_FIELDS = [
  ['CadType', 'Type'],
  ['LineType', 'Line'],
  ['W1', 'W1'],
  ['W2', 'W2'],
  ['H', 'H'],
  ['TH', 'TH'],
  ['R', 'R'],
  ['Angle', 'Angle'],
  ['L', 'L'],
  ['Finish', 'Finish'],
  ['WithCover', 'Cover'],
  ['CoverTH', 'CovTH'],
  ['QtyText', 'Qty'],
  ['SapMain', 'SAP'],
  ['SapCover', 'SAP Cov']
];

function normStr(s) {
  return String(s ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
}

function normVal(key, val) {
  if (key === 'WithCover') return val ? 'Yes' : 'No';
  if (['W1', 'W2', 'H', 'TH', 'R', 'Angle', 'L', 'CoverTH'].includes(key)) {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? String(n) : '0';
  }
  return String(val ?? '').trim();
}

function specFingerprint(r) {
  return [
    normStr(r.CadType),
    normStr(r.LineType),
    normVal('W1', r.W1),
    normVal('W2', r.W2),
    normVal('H', r.H),
    normVal('TH', r.TH),
    normVal('R', r.R),
    normVal('Angle', r.Angle),
    normVal('L', r.L),
    normStr(r.Finish),
    normVal('WithCover', r.WithCover)
  ].join('|');
}

function shortRowLabel(r) {
  const dims = [
    Number(r.W1) > 0 ? `W${r.W1}${Number(r.W2) > 0 ? '-' + r.W2 : ''}` : '',
    Number(r.H) > 0 ? `H${r.H}` : '',
    Number(r.TH) > 0 ? `TH${r.TH}` : '',
    Number(r.R) > 0 ? `R${r.R}` : '',
    Number(r.L) > 0 ? `L${r.L}` : ''
  ].filter(Boolean).join(' ');
  const main = `${r.CadType || 'ITEM'}${dims ? ' ' + dims : ''}${r.Finish ? ' [' + r.Finish + ']' : ''}`;
  return r.PoSn ? `#${r.PoSn}: ${main}` : main;
}

function diffFields(rowA, rowB) {
  const changes = [];
  for (const [k, label] of TRACKED_FIELDS) {
    const va = normVal(k, rowA[k]);
    const vb = normVal(k, rowB[k]);
    if (va.toUpperCase() !== vb.toUpperCase()) {
      changes.push({ field: k, label, from: va || '—', to: vb || '—' });
    }
  }
  return changes;
}

export function compareOrderRevisions(rowsA = [], rowsB = []) {
  const a = Array.isArray(rowsA) ? rowsA.filter(Boolean) : [];
  const b = Array.isArray(rowsB) ? rowsB.filter(Boolean) : [];
  const matchedA = new Set();
  const matchedB = new Set();
  const modified = [];
  const unchanged = [];

  const recordPair = (ia, ib) => {
    matchedA.add(ia);
    matchedB.add(ib);
    const changes = diffFields(a[ia], b[ib]);
    const item = {
      rowA: a[ia],
      rowB: b[ib],
      label: shortRowLabel(b[ib]),
      changes
    };
    if (changes.length > 0) modified.push(item);
    else unchanged.push(item);
  };

  // Pass 1: unique PoSn match
  const snCountA = new Map();
  const snCountB = new Map();
  a.forEach(r => { const s = String(r.PoSn || '').trim(); if (s) snCountA.set(s, (snCountA.get(s) || 0) + 1); });
  b.forEach(r => { const s = String(r.PoSn || '').trim(); if (s) snCountB.set(s, (snCountB.get(s) || 0) + 1); });
  const snIdxB = new Map();
  b.forEach((r, i) => {
    const s = String(r.PoSn || '').trim();
    if (s && snCountB.get(s) === 1) snIdxB.set(s, i);
  });
  a.forEach((r, ia) => {
    const s = String(r.PoSn || '').trim();
    if (s && snCountA.get(s) === 1 && snIdxB.has(s)) {
      const ib = snIdxB.get(s);
      if (!matchedB.has(ib)) recordPair(ia, ib);
    }
  });

  // Pass 2: exact engineering spec fingerprint
  for (let ia = 0; ia < a.length; ia++) {
    if (matchedA.has(ia)) continue;
    const fp = specFingerprint(a[ia]);
    for (let ib = 0; ib < b.length; ib++) {
      if (matchedB.has(ib)) continue;
      if (specFingerprint(b[ib]) === fp) {
        recordPair(ia, ib);
        break;
      }
    }
  }

  // Pass 3: normalized ClientDesc match (for HARDWARE / OTHER)
  for (let ia = 0; ia < a.length; ia++) {
    if (matchedA.has(ia)) continue;
    const dA = normStr(a[ia].ClientDesc);
    if (!dA) continue;
    for (let ib = 0; ib < b.length; ib++) {
      if (matchedB.has(ib)) continue;
      if (normStr(b[ib].ClientDesc) === dA) {
        recordPair(ia, ib);
        break;
      }
    }
  }

  const removed = [];
  for (let ia = 0; ia < a.length; ia++) {
    if (!matchedA.has(ia)) removed.push({ rowA: a[ia], label: shortRowLabel(a[ia]) });
  }
  const added = [];
  for (let ib = 0; ib < b.length; ib++) {
    if (!matchedB.has(ib)) added.push({ rowB: b[ib], label: shortRowLabel(b[ib]) });
  }

  return {
    added,
    removed,
    modified,
    unchanged,
    summary: {
      aCount: a.length,
      bCount: b.length,
      addedCount: added.length,
      removedCount: removed.length,
      modifiedCount: modified.length,
      unchangedCount: unchanged.length
    }
  };
}

export function buildRevisionDiffSummaryText(diff, nameA = 'Rev A', nameB = 'Rev B') {
  const s = diff.summary;
  const lines = [
    `*BOQ Revision Compare: ${nameA} → ${nameB}*`,
    `Items: ${s.aCount} → ${s.bCount} | +Added: ${s.addedCount} | -Removed: ${s.removedCount} | ~Modified: ${s.modifiedCount} | =Same: ${s.unchangedCount}`
  ];
  if (diff.added.length) {
    lines.push('\n*➕ Added:*');
    diff.added.slice(0, 30).forEach(x => lines.push(`+ ${x.label}${x.rowB.QtyText ? ' [' + x.rowB.QtyText + ']' : ''}`));
  }
  if (diff.removed.length) {
    lines.push('\n*➖ Removed:*');
    diff.removed.slice(0, 30).forEach(x => lines.push(`- ${x.label}${x.rowA.QtyText ? ' [' + x.rowA.QtyText + ']' : ''}`));
  }
  if (diff.modified.length) {
    lines.push('\n*✏️ Modified:*');
    diff.modified.slice(0, 30).forEach(x => {
      const ch = x.changes.map(c => `${c.label}: ${c.from} → ${c.to}`).join(', ');
      lines.push(`~ ${x.label} (${ch})`);
    });
  }
  return lines.join('\n');
}

export function buildRevisionDiffAoa(diff, nameA = 'Rev A', nameB = 'Rev B') {
  const aoa = [
    ['BOQ Revision Compare', nameA, '→', nameB],
    ['Change', 'PO SN', 'Item / Specs', 'Qty (Old)', 'Qty (New)', 'SAP (Old)', 'SAP (New)', 'Details']
  ];
  diff.added.forEach(x => {
    aoa.push(['ADDED', x.rowB.PoSn || '', x.label, '', x.rowB.QtyText || '', '', x.rowB.SapMain || '', 'New item in ' + nameB]);
  });
  diff.removed.forEach(x => {
    aoa.push(['REMOVED', x.rowA.PoSn || '', x.label, x.rowA.QtyText || '', '', x.rowA.SapMain || '', '', 'Removed from ' + nameA]);
  });
  diff.modified.forEach(x => {
    const ch = x.changes.map(c => `${c.label}: ${c.from} → ${c.to}`).join(' | ');
    aoa.push(['MODIFIED', x.rowB.PoSn || x.rowA.PoSn || '', x.label, x.rowA.QtyText || '', x.rowB.QtyText || '', x.rowA.SapMain || '', x.rowB.SapMain || '', ch]);
  });
  diff.unchanged.forEach(x => {
    aoa.push(['UNCHANGED', x.rowB.PoSn || '', x.label, x.rowA.QtyText || '', x.rowB.QtyText || '', x.rowA.SapMain || '', x.rowB.SapMain || '', '']);
  });
  return aoa;
}
