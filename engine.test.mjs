import test from 'node:test';
import assert from 'node:assert/strict';

import {
  escHtml,
  parseNum,
  normalizeFinish,
  toMmVal,
  parseDatabaseWorkbookWithStats,
  parseSingleOrderLine,
  parsePastedOrderText,
  buildDbIndex,
  enrichDbItem,
  computeDbFacetState,
  findBestInDb,
  matchRowAgainstDb,
  getNextPoSn,
  runOrderAudit,
  calculateCadItem,
  parseQtyPieces,
  estimateRowMetrics,
  estimateOrderTotals,
  estimateOrderAccessories,
  estimateOrderPacking,
  buildPackingSummaryText,
  computeUsageStats,
  buildWhatsAppSummary,
  buildMissingSapSummary,
  stripForDesktopJson,
  validateAndNormalizePoJson,
  generateSecurePassword,
  parseGistText,
  buildGistText,
  escapeCsvCell
} from './engine.js';
import { APP_VERSION, DEFAULT_GIST_CONFIG, DESKTOP_JSON_FIELDS, CAD_TYPES } from './catalog.js';
import { buildCadSvg } from './cad-svg.js';
import { compareOrderRevisions, buildRevisionDiffSummaryText, buildRevisionDiffAoa } from './order-diff.js';

const DEFS = { Fin: 'HDG50', R: 200, L: 3000, CovTH: 0, CovMode: 'AUTO' };

test('escHtml escapes all XSS-sensitive chars including single quote', () => {
  assert.equal(
    escHtml(`<img src='x' onerror="alert(1)">&`),
    '&lt;img src=&#39;x&#39; onerror=&quot;alert(1)&quot;&gt;&amp;'
  );
});

test('parseNum handles Arabic-Indic digits, Eastern digits, commas, and decimals', () => {
  assert.equal(parseNum('٣٠٠'), 300);
  assert.equal(parseNum('١٫٥ مم'), 1.5);
  assert.equal(parseNum('۱,۲۰۰'), 1200);
  assert.equal(parseNum('1.25'), 1.25);
  assert.equal(parseNum(''), 0);
  assert.equal(parseNum(null), 0);
});

test('toMmVal only converts cm when isCm is explicitly true (fixes 40mm/60mm bug)', () => {
  assert.equal(toMmVal(40, false), 40);
  assert.equal(toMmVal(60, false), 60);
  assert.equal(toMmVal(20, false), 20);
  assert.equal(toMmVal(40, true), 400);
  assert.equal(toMmVal(7.5, true), 75);
});

test('normalizeFinish supports any explicit 4-digit RAL, HDG grades, GL, and ALU', () => {
  assert.equal(normalizeFinish('RAL 7032'), 'GL/7032');
  assert.equal(normalizeFinish('GLP5005'), 'GL/5005');
  assert.equal(normalizeFinish('GL/9016'), 'GL/9016');
  assert.equal(normalizeFinish('Hot Dip Galvanized 70 micron'), 'HDG70');
  assert.equal(normalizeFinish('Pre-Galv'), 'GL');
  assert.equal(normalizeFinish('Aluminum'), 'ALU');
  assert.equal(normalizeFinish('ANY'), 'ANY');
});

test('parseSingleOrderLine fixes W=100 x H=150 swap, R50/R1000, Arabic digits, and explicit flags', () => {
  const r1 = parseSingleOrderLine(1, 'HDG Tray 100x150 TH1.5 mm', '10 M', {}, DEFS);
  assert.equal(r1.CadType, 'ST');
  assert.equal(r1.W1, 100);
  assert.equal(r1.H, 150);
  assert.equal(r1.TH, 1.5);
  assert.equal(r1._hasExpFin, true);

  const r2 = parseSingleOrderLine(2, 'Cable Tray H.Elbow 90 300x100 R1000 45°', '2 Pcs', {}, DEFS);
  assert.equal(r2.CadType, 'HE');
  assert.equal(r2.R, 1000);
  assert.equal(r2._hasExpR, true);
  assert.equal(r2._hasExpFin, false);

  const r3 = parseSingleOrderLine(3, 'حامل كابل مخرم ٣٠٠x١٠٠ سمك ١٫٥ RAL 7032', '5 M', {}, DEFS);
  assert.equal(r3.W1, 300);
  assert.equal(r3.H, 100);
  assert.equal(r3.TH, 1.5);
  assert.equal(r3.Finish, 'GL/7032');

  const r4 = parseSingleOrderLine(4, 'Reducer 600 to 300 H100 TH2.0', '1 Pcs', { colW: 300, colW2: 600 }, DEFS);
  assert.equal(r4.W1, 600);
  assert.equal(r4.W2, 300);
  assert.equal(r4.MissingW2, false);

  const r5 = parseSingleOrderLine(5, 'C-Chan 40x20 mm', '10 M', {}, DEFS);
  assert.equal(r5.CadType, 'CCHAN');
  assert.equal(r5.W1, 40);
  assert.equal(r5.H, 20);
});

test('parsePastedOrderText avoids misreading bare dimension as PoSn', () => {
  const rows = parsePastedOrderText('100 50 1.5 M 10\n2. HDG Tray 300x100 TH1.5 L3000 5 M', DEFS, buildDbIndex([]));
  assert.equal(rows.length, 1); // first line has no product desc keyword
  assert.equal(rows[0].PoSn, '2');
  assert.equal(rows[0].W1, 300);

  const rows2 = parsePastedOrderText('1 HDG Tray 300x100 TH1.5 10 M', DEFS, buildDbIndex([]));
  assert.equal(rows2.length, 1);
  assert.equal(rows2[0].PoSn, '1');
});

test('parseDatabaseWorkbookWithStats handles non-data cover sheets, bool variants, and tracks duplicates', () => {
  const mockWb = {
    SheetNames: ['Notes', 'Data'],
    Sheets: { Notes: { fake: true }, Data: { fake: true } }
  };
  const mockUtils = {
    sheet_to_json: ws => {
      if (ws === mockWb.Sheets.Notes) {
        return [['Welcome'], ['Call 123456 for info'], ['Random text', '99999']];
      }
      return [
        ['#', 'Description', 'Family', 'Type', 'Fitting Type', 'With Cover', 'Cover TH', 'Finish', '', '', 'L', 'W1', 'W2', 'H', 'TH', 'R', 'SAP Code'],
        [1, 'HDG ST W300 H100 TH1.5 L3000 50 M', 'Straight', 'Tray', '-', 'Y', 1.25, 'HDG50', '', '', 3000, 300, 0, 100, 1.5, 0, 1040001],
        [2, 'Duplicate', 'Straight', 'Tray', '-', 'Yes', 1.25, 'HDG50', '', '', 3000, 300, 0, 100, 1.5, 0, 1040001],
        [3, 'HDG HT W600-300 H100 TH2 R200 50 M', 'Fitting', 'Tray', 'H.Tee', 'نعم', 1.5, 'HDG50', '', '', 0, 600, 300, 100, 2.0, 200, '1040002'],
        [4, 'GL ST W300 H100 TH1.5 L3000', 'Straight', 'Tray', '-', 'No', 0, 'GL', '', '', 3000, 300, 0, 100, 1.5, 0, 1040003],
        [5, 'Missing width item', 'Straight', 'Tray', '-', 'No', 0, 'GL', '', '', 3000, 0, 0, 100, 1.5, 0, 1040004]
      ];
    }
  };
  const { items, stats } = parseDatabaseWorkbookWithStats(mockWb, mockUtils);
  assert.equal(items.length, 3);
  assert.equal(stats.duplicates, 1);
  assert.equal(stats.skippedNoWidth, 1);
  assert.equal(items[0].WithCover, true);
  assert.equal(items[1].WithCover, true);
  assert.equal(items[1].Kind, 'HT');
  assert.ok(items[0]._hay.includes('1040001'));
});

test('DbIndex bucketed findBestInDb matches exact, DIFF COV TH, DIFF FINISH, and GEN COVER cleanly', () => {
  const db = [
    { SapCode: '100001', Description: 'HDG ST W300 H100 TH1.5 L3000 50 M', Kind: 'ST', IsTrunk: false, IsCover: false, WithCover: false, CoverTH: 0, Finish: 'HDG50', FinishRaw: 'HDG50', L: 3000, W1: 300, W2: 0, H: 100, TH: 1.5, R: 0, Angle: 90 },
    { SapCode: '100002', Description: 'HDG ST W300 H100 TH1.5 +C1.5 L3000 50 M', Kind: 'ST', IsTrunk: false, IsCover: false, WithCover: true, CoverTH: 1.5, Finish: 'HDG50', FinishRaw: 'HDG50', L: 3000, W1: 300, W2: 0, H: 100, TH: 1.5, R: 0, Angle: 90 },
    { SapCode: '100003', Description: 'GL ST W400 H100 TH1.5 L3000', Kind: 'ST', IsTrunk: false, IsCover: false, WithCover: false, CoverTH: 0, Finish: 'GL', FinishRaw: 'GL', L: 3000, W1: 400, W2: 0, H: 100, TH: 1.5, R: 0, Angle: 90 }
  ];
  const idx = buildDbIndex(db);
  assert.equal(findBestInDb(idx, 'ST', false, false, 300, 0, 100, 1.5, 0, 90, 3000, 'HDG50', 0, true, false)?.SapCode, '100001');

  // DIFF COV TH keeps SapMain empty & sets _suggestedSap
  const rowCovDiff = parseSingleOrderLine(1, 'HDG Tray 300x100 TH1.5 L3000 +C1.25', '1 Pcs', {}, DEFS);
  matchRowAgainstDb(rowCovDiff, idx, 'AUTO', 0);
  assert.equal(rowCovDiff.Status, 'DIFF COV TH');
  assert.equal(rowCovDiff.SapMain, '');
  assert.equal(rowCovDiff._suggestedSap, '100002');

  // DIFF FINISH keeps SapMain empty & suggests GL alternative
  const rowFinDiff = parseSingleOrderLine(2, 'HDG Tray 400x100 TH1.5 L3000', '1 Pcs', {}, DEFS);
  matchRowAgainstDb(rowFinDiff, idx, 'AUTO', 0);
  assert.equal(rowFinDiff.Status, 'DIFF FINISH');
  assert.equal(rowFinDiff._suggestedSap, '100003');
  assert.equal(rowFinDiff._suggestedFin, 'GL');

  // GEN COVER sets SapMain to body code — verify WhatsApp summary does NOT double-count it!
  const rowGenCov = parseSingleOrderLine(3, 'HDG Tray 300x100 TH1.5 L3000 WITH COVER', '1 Pcs', { colHasCov: true }, DEFS);
  // Remove combined code so AUTO mode checks body+cover separately
  const idxNoComb = buildDbIndex([db[0]]);
  matchRowAgainstDb(rowGenCov, idxNoComb, 'AUTO', 0);
  assert.equal(rowGenCov.Status, 'GEN COVER');
  assert.equal(rowGenCov.SapMain, '100001');

  const wa = buildWhatsAppSummary([rowGenCov, rowCovDiff, rowFinDiff], 'TestPO');
  assert.match(wa, /Total: 3 \| Matched: 0 \| No SAP Code: 1 \| Review: 2 \| Non-CAD: 0/);
});

test('getNextPoSn prevents duplicate SN after deletion', () => {
  const rows = [{ PoSn: '1' }, { PoSn: '5' }, { PoSn: '3' }];
  assert.equal(getNextPoSn(rows), '6');
  assert.equal(getNextPoSn([]), '1');
});

test('runOrderAudit flags duplicates and missing SNs accurately', () => {
  const rows = [
    { PoSn: '1', Status: 'EXACT MATCH', AuditFlags: '', HasHardBlock: false },
    { PoSn: '1', Status: 'CHECK DIMS', AuditFlags: 'CHECK: MISSING W2', HasHardBlock: true },
    { PoSn: '4', Status: 'GEN CAD', AuditFlags: '', HasHardBlock: false }
  ];
  const aud = runOrderAudit(rows);
  assert.deepEqual(aud.dup, [1]);
  assert.deepEqual(aud.gap, [2, 3]);
  assert.equal(aud.blocked, 1);
});

test('calculateCadItem fixes VOE/VIE H-axis bend, HT/HC geometry, and ALU SAP prefix', () => {
  // Exact parity for Straight Tray 300x100 TH1.5 L3000
  const st = calculateCadItem({ typ: 'ST', line: 'TRAY', w1: 300, h: 100, th: 1.5, L: 3000, fin: 'HDG50', qty: 1 });
  assert.equal(st.flatW, 514);
  assert.ok(Math.abs(st.wtKg - 18.16) < 0.05);
  assert.equal(st.sapName, 'HDG ST W300 H100 TH1.5 L3000 50 M');

  // VOE bends on H axis (NOT W1!): changing W1 from 300 to 600 must NOT change VOE effLen!
  const voe300 = calculateCadItem({ typ: 'VOE', line: 'TRAY', w1: 300, h: 100, th: 1.5, R: 200, ang: 90, fin: 'HDG50' });
  const voe600 = calculateCadItem({ typ: 'VOE', line: 'TRAY', w1: 600, h: 100, th: 1.5, R: 200, ang: 90, fin: 'HDG50' });
  assert.equal(voe300.effLen, voe600.effLen);
  assert.ok(voe300.effLen < 650); // (200 + 50)*pi/2 + 200 ≈ 593mm

  // HT weight increases properly when branch width W2 increases
  const htSmall = calculateCadItem({ typ: 'HT', line: 'TRAY', w1: 300, w2: 100, w3: 300, h: 100, th: 1.5, R: 200, fin: 'HDG50' });
  const htLarge = calculateCadItem({ typ: 'HT', line: 'TRAY', w1: 300, w2: 600, w3: 300, h: 100, th: 1.5, R: 200, fin: 'HDG50' });
  assert.ok(htLarge.wtKg > htSmall.wtKg * 1.3);

  // ALU line uses ALU prefix (NOT HDG ... 50 M!)
  const alu = calculateCadItem({ typ: 'ST', line: 'ALU', w1: 300, h: 100, th: 1.5, L: 3000, fin: 'HDG50' });
  assert.equal(alu.sapName, 'ALU ST W300 H100 TH1.5 L3000');
  assert.ok(alu.wtKg < st.wtKg * 0.4);

  // Invalid zero width returns warning instead of silently using 200
  const bad = calculateCadItem({ typ: 'ST', line: 'TRAY', w1: 0, h: 100, th: 1.5, L: 3000, fin: 'HDG50' });
  assert.ok(bad.warnings.length > 0);
  assert.equal(bad.wtKg, 0);
});

test('stripForDesktopJson keeps exact 33 Desktop fields & validateAndNormalizePoJson filters bad rows', () => {
  const row = parseSingleOrderLine(1, 'HDG Tray 300x100 TH1.5 L3000', '5 M', {}, DEFS);
  const stripped = stripForDesktopJson([row]);
  assert.deepEqual(Object.keys(stripped[0]), [...DESKTOP_JSON_FIELDS]);
  assert.equal('_hasExpFin' in stripped[0], false);

  const { rows, skipped } = validateAndNormalizePoJson([
    stripped[0],
    null,
    'not-an-object',
    { CadType: 'ST', W1: '٤٠٠', H: 100, TH: '1.5', Finish: 'RAL 7032', SapMain: "1040'001" }
  ]);
  assert.equal(rows.length, 2);
  assert.equal(skipped, 2);
  assert.equal(rows[1].W1, 400);
  assert.equal(rows[1].Finish, 'GL/7032');
  assert.equal(rows[1].SapMain, '1040001');
});

test('Gist text roundtrip, secure password generator, and CSV injection guard', () => {
  const p1 = generateSecurePassword(12);
  const p2 = generateSecurePassword(12);
  assert.ok(p1.startsWith('Km-') && p1.length === 15);
  assert.notEqual(p1, p2);

  const raw = buildGistText([
    { id: 'AAAA-BBBB-CCCC-DDDD', pass: p1, name: 'Ahmed', role: 'ADMIN', blocked: false },
    { id: '1111-2222-3333-4444', pass: 'Pass99', name: 'Eng', role: 'USER', blocked: true }
  ], true);
  const parsed = parseGistText(raw);
  assert.equal(parsed.killAll, true);
  assert.equal(parsed.devices.length, 2);
  assert.equal(parsed.devices[1].blocked, true);
  assert.equal(parsed.devices[1].role, 'USER');

  assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(escapeCsvCell('Tray, "300"'), '"Tray, ""300"""');
});

test('Arabic cm unit سم converts properly without false-matching سمك (thickness)', () => {
  const cmRow = parseSingleOrderLine(1, 'حامل كابل ٣٠x١٠ سم سمك ١٫٥', '10 م.ط', {}, DEFS);
  assert.equal(cmRow.W1, 300);
  assert.equal(cmRow.H, 100);
  assert.equal(cmRow.TH, 1.5);

  const mmRow = parseSingleOrderLine(2, 'حامل كابل 300x100 سمك 1.5 مم', '5 م.ط', {}, DEFS);
  assert.equal(mmRow.W1, 300);
  assert.equal(mmRow.H, 100);
  assert.equal(mmRow.TH, 1.5);
});

test('Single-source catalog counts match UI expectations (20 calc types)', () => {
  assert.equal(CAD_TYPES.filter(t => t.inCalc).length, 20);
  assert.ok(CAD_TYPES.filter(t => t.inDb).length >= 22);
  assert.ok(CAD_TYPES.filter(t => t.inEdit).length >= 24);
});


test('v1.0.0: explicit HEIGHT / H is extracted before cleanup and preserved on ST, HT, and HC', () => {
  const stH = parseSingleOrderLine(1, 'Cable Tray Width 300mm Height 75mm TH1.5', '10 M', {}, DEFS);
  assert.equal(stH.W1, 300);
  assert.equal(stH.H, 75);
  assert.equal(stH.TH, 1.5);

  const htSap = parseSingleOrderLine(2, 'HDG HT W600-300 H50 TH2 R200', '2 Pcs', {}, DEFS);
  assert.equal(htSap.CadType, 'HT');
  assert.equal(htSap.W1, 600);
  assert.equal(htSap.W2, 300);
  assert.equal(htSap.W3, 600);
  assert.equal(htSap.H, 50);

  const hcSap = parseSingleOrderLine(3, 'HDG HC W600-300 H50 TH2 R200', '1 Pcs', {}, DEFS);
  assert.equal(hcSap.CadType, 'HC');
  assert.equal(hcSap.W1, 600);
  assert.equal(hcSap.W2, 300);
  assert.equal(hcSap.H, 50);
});

test('v1.0.0: unspecified cover thickness matches DB 1-code instead of false DIFF COV TH', () => {
  const db = [
    { SapCode: '100002', Description: 'HDG ST W300 H100 TH1.5 +C1.5 L3000 50 M', Kind: 'ST', IsTrunk: false, IsCover: false, WithCover: true, CoverTH: 1.5, Finish: 'HDG50', FinishRaw: 'HDG50', L: 3000, W1: 300, W2: 0, H: 100, TH: 1.5, R: 0, Angle: 90 }
  ];
  const idx = buildDbIndex(db);
  // PO does NOT specify cover thickness -> OrigCoverTH is 0 -> should EXACT MATCH +C1.5 in DB!
  const rowNoCovTh = parseSingleOrderLine(1, 'HDG Tray 300x100 TH1.5 L3000 WITH COVER', '5 M', {}, DEFS);
  assert.equal(rowNoCovTh.OrigCoverTH, 0);
  matchRowAgainstDb(rowNoCovTh, idx, 'AUTO', 0);
  assert.equal(rowNoCovTh.Status, 'EXACT MATCH');
  assert.equal(rowNoCovTh.SapMain, '100002');
});

test('v1.0.0: VOE_COV uses body height H for arc radius and ALU finish sets density & SAP name', () => {
  const cov50 = calculateCadItem({ typ: 'VOE_COV', line: 'TRAY', w1: 300, h: 50, th: 1.25, R: 200, ang: 90, fin: 'HDG50' });
  const cov150 = calculateCadItem({ typ: 'VOE_COV', line: 'TRAY', w1: 300, h: 150, th: 1.25, R: 200, ang: 90, fin: 'HDG50' });
  assert.ok(cov150.effLen > cov50.effLen + 100);

  // Choosing fin='ALU' even if line='TRAY' must use Aluminum density (2.70) and ALU SAP prefix
  const aluByFin = calculateCadItem({ typ: 'ST', line: 'TRAY', w1: 300, h: 100, th: 1.5, L: 3000, fin: 'ALU' });
  const steel = calculateCadItem({ typ: 'ST', line: 'TRAY', w1: 300, h: 100, th: 1.5, L: 3000, fin: 'HDG50' });
  assert.equal(aluByFin.sapName, 'ALU ST W300 H100 TH1.5 L3000');
  assert.ok(aluByFin.wtKg < steel.wtKg * 0.4);
});

test('v1.0.0: stripForDesktopJson sets typed defaults & version/Gist config are clean', () => {
  const stripped = stripForDesktopJson([{ LineNo: 1, CadType: 'ST' }]);
  assert.strictEqual(stripped[0].Selected, false);
  assert.strictEqual(stripped[0].WithCover, false);
  assert.strictEqual(stripped[0].HasHardBlock, false);
  assert.strictEqual(stripped[0].W1, 0);
  assert.strictEqual(stripped[0].SapMain, '');
  assert.equal(APP_VERSION, '1.2.0');
  assert.equal(DEFAULT_GIST_CONFIG.user, '');
  assert.equal(DEFAULT_GIST_CONFIG.id, '');
});


test('v1.0.2: 14-criteria Excel-parity faceted search locks inapplicable fields & auto-clears conflicts', () => {
  const sampleDb = [
    enrichDbItem({ SapCode: '1001', Description: 'HDG ST W300 H100 TH1.5 L3000 50 M', Family: 'Straight', TypeCol: 'Tray', FittingType: '', Kind: 'ST', IsTrunk: false, IsCover: false, WithCover: false, WithCoverRaw: 'No', CoverTH: 0, FinishRaw: 'H.D.G 50 Micron', Finish: 'HDG50', RungSpacing: 0, RungSize: '', L: 3000, W1: 300, W2: 0, H: 100, TH: 1.5, R: 0, Angle: 90 }),
    enrichDbItem({ SapCode: '1002', Description: 'HDG HTT W600-300 H100 TH2 R200 50 M', Family: 'Fitting', TypeCol: 'Tray', FittingType: 'H.TEE', Kind: 'HT', IsTrunk: false, IsCover: false, WithCover: true, WithCoverRaw: 'Yes', CoverTH: 1.5, FinishRaw: 'H.D.G 50 Micron', Finish: 'HDG50', RungSpacing: 0, RungSize: '', L: 0, W1: 600, W2: 300, H: 100, TH: 2, R: 200, Angle: 90 }),
    enrichDbItem({ SapCode: '1003', Description: 'HDG SL W400 H100 TH2 L3000 50 M', Family: 'Straight', TypeCol: 'Ladder', FittingType: '', Kind: 'LADDER', IsTrunk: false, IsCover: false, WithCover: false, WithCoverRaw: 'No', CoverTH: 0, FinishRaw: 'H.D.G 50 Micron', Finish: 'HDG50', RungSpacing: 250, RungSize: '40X20', L: 3000, W1: 400, W2: 0, H: 100, TH: 2, R: 0, Angle: 90 }),
    enrichDbItem({ SapCode: '1004', Description: 'GLV ST COV W300 TH1.25 L3000', Family: 'Straight', TypeCol: 'Cover', FittingType: '', Kind: 'SC_COV', IsTrunk: false, IsCover: true, WithCover: false, WithCoverRaw: '', CoverTH: 0, FinishRaw: 'GL', Finish: 'GL', RungSpacing: 0, RungSize: '', L: 3000, W1: 300, W2: 0, H: 27, TH: 1.25, R: 0, Angle: 90 })
  ];

  // Selecting Family=Straight locks FittingType, W2, R and keeps L open
  const s1 = computeDbFacetState(sampleDb, { Family: 'Straight' }, '', false, 'Family');
  assert.equal(s1.locked.FittingType, true);
  assert.equal(s1.locked.W2, true);
  assert.equal(s1.locked.R, true);
  assert.equal(s1.locked.L, false);
  assert.equal(s1.hits.length, 3);

  // Selecting Family=Straight + Type=Tray also locks RungSpacing, RungSize, CoverTH
  const s2 = computeDbFacetState(sampleDb, { Family: 'Straight', Type: 'Tray' }, '', false, 'Type');
  assert.equal(s2.locked.RungSpacing, true);
  assert.equal(s2.locked.RungSize, true);
  assert.equal(s2.locked.CoverTH, true);
  assert.equal(s2.hits.length, 1);
  assert.equal(s2.hits[0].SapCode, '1001');

  // Switching Family from Fitting (with R=200 & W2=300 active) -> Straight auto-clears R & W2!
  const s3 = computeDbFacetState(sampleDb, { Family: 'Straight', FittingType: 'H.TEE', W2: '300', R: '200' }, '', false, 'Family');
  assert.equal(s3.filters.FittingType, '');
  assert.equal(s3.filters.W2, '');
  assert.equal(s3.filters.R, '');
  assert.equal(s3.locked.FittingType, true);
  assert.equal(s3.hits.length, 3);

  // Selecting Type=Cover locks WithCover & CoverTH and narrows H to ['27']
  const s4 = computeDbFacetState(sampleDb, { Type: 'Cover' }, '', false, 'Type');
  assert.equal(s4.locked.WithCover, true);
  assert.equal(s4.locked.CoverTH, true);
  assert.deepEqual(s4.options.H, ['27']);
});


test('v1.0.3: parseQtyPieces converts meters to pieces on straight lengths & estimateOrderTotals sums weights', () => {
  assert.equal(parseQtyPieces('30 M', 'ST', 3000), 10);
  assert.equal(parseQtyPieces('15 MT', 'SD', 3000), 5);
  assert.equal(parseQtyPieces('12 Pcs', 'HE', 0), 12);
  assert.equal(parseQtyPieces('', 'ST', 3000), 1);

  const r1 = parseSingleOrderLine(1, 'HDG Tray 300x100 TH1.5 L3000', '30 M', {}, DEFS);
  const r2 = parseSingleOrderLine(2, 'HDG Horizontal Elbow 300x100 TH1.5 R200', '4 Pcs', {}, DEFS);
  const r3 = parseSingleOrderLine(3, 'M10 Threaded Rod 3m', '20 Pcs', {}, DEFS);

  const m1 = estimateRowMetrics(r1);
  assert.ok(m1 && m1.qtyPcs === 10 && m1.totalWtKg > 150);
  assert.equal(m1.sapName, 'HDG ST W300 H100 TH1.5 L3000 50 M');
  assert.equal(estimateRowMetrics(r3), null);

  const tot = estimateOrderTotals([r1, r2, r3]);
  assert.equal(tot.calcCount, 2);
  assert.equal(tot.skippedCount, 1);
  assert.ok(tot.totalWtKg > m1.totalWtKg);
  assert.ok(tot.totalAreaM2 > m1.totalAreaM2);
});

test('v1.0.12: SAP short names keep their fitting type', () => {
  for (const [code, type] of [['HE', 'HE'], ['HT', 'HT'], ['HC', 'HC'], ['CR', 'CR'], ['LR', 'LR']]) {
    assert.equal(parseSingleOrderLine(1, `HDG ${code} W600-300 H50 TH2 R200`, '1 Pcs', {}, DEFS).CadType, type);
  }
  assert.equal(parseSingleOrderLine(1, 'Cable Tray W300 HT 50 TH1.5', '1 M', {}, DEFS).CadType, 'ST');
});

test('v1.0.12: pasted SAP names are not dropped and the serial is not read as a size', () => {
  const opt = { ...DEFS, CovMode: 'AUTO' };
  const one = s => parsePastedOrderText(s, opt, buildDbIndex([]))[0];
  assert.equal(one('1 HDG HTT W600-300 H75 TH2 R300 2 Pcs').CadType, 'HT');
  assert.equal(one('1 HDG C-CHAN W600 H75 TH2 L3000 2 Pcs').H, 75);
  assert.equal(one('1 HDG HCT COV W600-300 TH2 R300 2 Pcs').W2, 300);
});

test('v1.0.12: STEEL is not read as TEE, and database style descriptions keep their type', () => {
  assert.equal(parseSingleOrderLine(1, 'Threaded Rod M12 Material: Galvanized steel', '10 Pcs', {}, DEFS).CadType, 'HARDWARE');
  assert.equal(parseSingleOrderLine(1, 'PRE Vertical Elbow in-side Cable Tray,90', '1 ea', {}, DEFS).CadType, 'VIE');
});

test('v4.1.0: estimateOrderAccessories computes splice plates, bolts, supports, and cover clamps with zero pricing', () => {
  const rows = [
    { CadType: 'ST', LineType: 'TRAY', W1: 300, H: 100, TH: 1.5, L: 3000, QtyText: '12 M', WithCover: true },
    { CadType: 'HE', LineType: 'TRAY', W1: 300, H: 100, TH: 1.5, R: 200, QtyText: '2 Pcs', WithCover: true },
    { CadType: 'HT', LineType: 'TRAY', W1: 300, W2: 300, H: 100, TH: 1.5, R: 200, QtyText: '1 Pcs', WithCover: false },
    { CadType: 'HC', LineType: 'TRAY', W1: 300, W2: 300, H: 100, TH: 1.5, R: 200, QtyText: '1 Pcs', WithCover: false },
    { CadType: 'HARDWARE', LineType: 'TRAY', W1: 0, H: 0, TH: 0, QtyText: '10 Pcs', WithCover: false }
  ];
  const bom = estimateOrderAccessories(rows);
  // ST: 4 pcs (12m -> 3 joints, 16 cover clamps)
  // HE: 2 pcs (4 joints, 4 cover clamps)
  // HT: 1 pc (3 joints)
  // HC: 1 pc (4 joints) => total joints = 14 -> splicePlates = 28, boltsSets = 112
  assert.equal(bom.hasItems, true);
  assert.equal(bom.straightPcs, 4);
  assert.equal(bom.straightMeters, 12);
  assert.equal(bom.fittingPcs, 4);
  assert.equal(bom.coverPcs, 6);
  assert.equal(bom.splicePlates, 28);
  assert.equal(bom.boltsSets, 112);
  assert.equal(bom.supportBrackets, 8);
  assert.equal(bom.coverClamps, 20);
  // Ensure zero price-related keys
  for (const k of Object.keys(bom)) {
    assert.ok(!/price|cost|egp|vat|total/i.test(k), `Unexpected pricing key: ${k}`);
  }
});

test('v4.1.0: buildMissingSapSummary includes only GEN* rows with suggested SAP names and zero pricing', () => {
  const rows = [
    { PoSn: '1', LineNo: 1, Status: 'EXACT MATCH', CadType: 'ST', LineType: 'TRAY', W1: 300, H: 100, TH: 1.5, L: 3000, Finish: 'HDG50', QtyText: '3 M', SapMain: '100001' },
    { PoSn: '2', LineNo: 2, Status: 'GEN CAD', CadType: 'ST', LineType: 'TRAY', W1: 300, H: 100, TH: 1.5, L: 3000, Finish: 'HDG50', QtyText: '6 M', SapMain: '' },
    { PoSn: '3', LineNo: 3, Status: 'GEN COVER', CadType: 'HE', LineType: 'TRAY', W1: 300, H: 100, TH: 1.5, R: 200, WithCover: true, CoverTH: 1.25, Finish: 'HDG50', QtyText: '2 Pcs', SapMain: '100002' },
    { PoSn: '4', LineNo: 4, Status: 'DIFF FINISH', CadType: 'ST', LineType: 'TRAY', W1: 400, H: 100, TH: 1.5, L: 3000, Finish: 'HDG50', QtyText: '3 M', SapMain: '' }
  ];
  const txt = buildMissingSapSummary(rows, 'PO-99');
  assert.match(txt, /Items needing new SAP code: \*2\*/);
  assert.match(txt, /#2: ST/);
  assert.match(txt, /HDG ST W300 H100 TH1\.5 L3000 50 M/);
  assert.match(txt, /#3: HE/);
  assert.doesNotMatch(txt, /#1:/);
  assert.doesNotMatch(txt, /#4:/);
  assert.doesNotMatch(txt, /EGP|VAT|Pricing/i);

  assert.equal(buildMissingSapSummary([rows[0]], 'PO-99'), '');
});

test('v4.1.0: buildWhatsAppSummary contains zero pricing terms (no EGP, VAT, or Pricing)', () => {
  const rows = [
    { PoSn: '1', LineNo: 1, Status: 'EXACT MATCH', CadType: 'ST', LineType: 'TRAY', W1: 300, H: 100, TH: 1.5, L: 3000, Finish: 'HDG50', QtyText: '10 M', SapMain: '100001', UnitPrice: 999 },
    { PoSn: '2', LineNo: 2, Status: 'GEN CAD', CadType: 'HE', LineType: 'TRAY', W1: 300, H: 100, TH: 1.5, R: 200, Finish: 'HDG50', QtyText: '2 Pcs', SapMain: '' }
  ];
  const wa = buildWhatsAppSummary(rows, 'TestOrder');
  assert.doesNotMatch(wa, /EGP|VAT|Pricing|999/i);
  assert.match(wa, /100001/);
});


test('v5.1.0: estimateOrderPacking & buildPackingSummaryText compute weights, bundles, pallets & straps with zero pricing', () => {
  const rows = [
    { CadType: 'ST', LineType: 'TRAY', W1: 300, H: 100, TH: 1.5, L: 3000, Finish: 'HDG50', QtyText: '33 M', WithCover: true, CoverTH: 1.25 },
    { CadType: 'HE', LineType: 'TRAY', W1: 300, H: 100, TH: 1.5, R: 200, Finish: 'HDG50', QtyText: '9 Pcs', WithCover: false },
    { CadType: 'HARDWARE', LineType: 'TRAY', W1: 0, H: 0, TH: 0, QtyText: '10 Pcs' }
  ];
  const p = estimateOrderPacking(rows);
  assert.equal(p.hasItems, true);
  assert.equal(p.straightPcs, 11);
  assert.equal(p.straightBundles, 2); // ceil(11/10)
  assert.equal(p.fittingPcs, 9);
  assert.equal(p.fittingBoxes, 2); // ceil(9/8)
  assert.equal(p.coverPcs, 11);
  assert.equal(p.nonCadPcs, 10);
  assert.ok(p.bodyWtKg > 200 && p.coverWtKg > 80);
  assert.equal(p.totalWtKg, Number((p.bodyWtKg + p.coverWtKg).toFixed(1)));
  assert.ok(p.estPallets >= 1 && p.estStraps === 8);

  const txt = buildPackingSummaryText(rows, 'PO-Truck');
  assert.match(txt, /Packing & Weight Summary — PO-Truck/);
  assert.doesNotMatch(txt, /EGP|VAT|Price|Pricing/i);
});

test('v5.1.0: computeUsageStats aggregates match rate and top CAD types, finishes & widths', () => {
  const cur = [
    { Status: 'EXACT MATCH', CadType: 'ST', Finish: 'HDG50', W1: 300 },
    { Status: 'GEN CAD', CadType: 'ST', Finish: 'HDG50', W1: 300 },
    { Status: 'NON-CAD', CadType: 'HARDWARE', Finish: '', W1: 0 }
  ];
  const hist = [
    { rows: [{ Status: 'BODY+COV MATCH', CadType: 'HE', Finish: 'GL', W1: 400 }] }
  ];
  const st = computeUsageStats(cur, hist, [{ id: 't1', rows: cur }]);
  assert.equal(st.savedOrders, 1);
  assert.equal(st.templatesCount, 1);
  assert.equal(st.totalItems, 4);
  assert.equal(st.matched, 2);
  assert.equal(st.missing, 1);
  assert.equal(st.nonCad, 1);
  assert.equal(st.matchRatePct, 67); // 2 / 3 CAD items
  assert.equal(st.topTypes[0].label, 'ST');
  assert.equal(st.topFinishes[0].label, 'HDG50');
  assert.equal(st.topWidths[0].label, 'W300');
});

test('v1.2.0: buildCadSvg renders valid vector diagrams for ST, HE, HT, HC, CR, LR, VOE, VIE & CCHAN with zero pricing', () => {
  for (const typ of ['ST', 'SD', 'LADDER', 'CCHAN', 'SC_COV', 'HE', 'HT', 'HC', 'CR', 'LR', 'VOE', 'VIE', 'VT', 'VC']) {
    const svg = buildCadSvg({ typ, line: 'TRAY', w1: 300, w2: 150, h: 100, th: 1.5, R: 200, L: 3000, ang: 90, withCov: typ === 'ST' });
    assert.ok(svg.startsWith('<svg') && svg.trim().endsWith('</svg>'), `Invalid SVG for ${typ}`);
    assert.ok(svg.includes(typ), `Missing type label in SVG for ${typ}`);
    assert.doesNotMatch(svg, /\b(?:EGP|VAT|Price|Pricing)\b/i);
  }
  const voe = buildCadSvg({ typ: 'VOE', line: 'TRAY', w1: 300, h: 100, th: 1.5, R: 200, ang: 90 }, { print: true });
  assert.match(voe, /Bend axis: H = 100 mm/);
  assert.match(voe, /kgrid_VOE_p/);
});

test('v1.2.0: compareOrderRevisions accurately detects added, removed, modified & unchanged rows', () => {
  const revA = [
    { PoSn: '1', CadType: 'ST', LineType: 'TRAY', W1: 300, H: 100, TH: 1.5, L: 3000, Finish: 'HDG50', QtyText: '10 M', WithCover: false, SapMain: '1001' },
    { PoSn: '2', CadType: 'HE', LineType: 'TRAY', W1: 300, H: 100, TH: 1.5, R: 200, Finish: 'HDG50', QtyText: '2 Pcs', WithCover: false, SapMain: '1002' },
    { PoSn: '3', CadType: 'CR', LineType: 'TRAY', W1: 300, W2: 150, H: 100, TH: 1.5, Finish: 'HDG50', QtyText: '1 Pcs', WithCover: false, SapMain: '1003' }
  ];
  const revB = [
    { PoSn: '1', CadType: 'ST', LineType: 'TRAY', W1: 300, H: 100, TH: 1.5, L: 3000, Finish: 'HDG50', QtyText: '25 M', WithCover: false, SapMain: '1001' }, // modified qty
    { PoSn: '2', CadType: 'HE', LineType: 'TRAY', W1: 300, H: 100, TH: 1.5, R: 200, Finish: 'HDG50', QtyText: '2 Pcs', WithCover: false, SapMain: '1002' }, // unchanged
    { PoSn: '4', CadType: 'HT', LineType: 'TRAY', W1: 300, W2: 200, H: 100, TH: 1.5, R: 200, Finish: 'GL', QtyText: '3 Pcs', WithCover: true, SapMain: '' } // added
  ];
  const diff = compareOrderRevisions(revA, revB);
  assert.deepEqual(diff.summary, { aCount: 3, bCount: 3, addedCount: 1, removedCount: 1, modifiedCount: 1, unchangedCount: 1 });
  assert.equal(diff.modified[0].changes[0].label, 'Qty');
  assert.equal(diff.modified[0].changes[0].from, '10 M');
  assert.equal(diff.modified[0].changes[0].to, '25 M');

  const txt = buildRevisionDiffSummaryText(diff, 'Rev0', 'Rev1');
  assert.match(txt, /\+Added: 1 \| -Removed: 1 \| ~Modified: 1 \| =Same: 1/);
  assert.doesNotMatch(txt, /EGP|VAT|Price/i);

  const aoa = buildRevisionDiffAoa(diff, 'Rev0', 'Rev1');
  assert.equal(aoa.length, 6); // 2 headers + 4 items
});
