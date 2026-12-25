// ============================================================================
// KAMA CAD & ERP MOBILE PRO v1.0.0 — Single Source of Truth Catalog
// ============================================================================

export const APP_VERSION = '1.0.0';
export const CACHE_VERSION = 'kama-cad-mobile-v1-0-0-r1';

// Intentionally left blank for public-repo security; configure once from the hidden Admin tab
export const DEFAULT_GIST_CONFIG = Object.freeze({
  user: '',
  id: '',
  fileName: 'kama_access.txt'
});

export const STD_WIDTHS = Object.freeze([40, 50, 100, 150, 200, 250, 300, 400, 500, 600, 800, 1000]);
export const STD_HEIGHTS = Object.freeze([20, 25, 40, 50, 75, 100, 150]);
export const STD_THICKNESSES = Object.freeze([1.0, 1.25, 1.5, 2.0, 2.5]);

export const COVER_MAP = Object.freeze({
  ST: 'SC_COV',
  SD: 'SC_COV',
  HE: 'HE_COV',
  VOE: 'VOE_COV',
  VIE: 'VIE_COV',
  VE: 'VE_COV',
  HT: 'HT_COV',
  HC: 'HC_COV',
  CR: 'CR_COV',
  RR: 'RR_COV',
  LR: 'LR_COV',
  VT: 'VT_COV'
});

export const W2_KINDS = new Set([
  'CR', 'RR', 'LR', 'HT', 'HC',
  'CR_COV', 'RR_COV', 'LR_COV', 'HT_COV', 'HC_COV'
]);

export const ANGLE_KINDS = new Set([
  'HE', 'VOE', 'VIE', 'VE',
  'HE_COV', 'VOE_COV', 'VIE_COV', 'VE_COV'
]);

export const RADIUS_KINDS = new Set([
  'HE', 'VOE', 'VIE', 'HT', 'HC',
  'HE_COV', 'VOE_COV', 'VIE_COV', 'HT_COV', 'HC_COV'
]);

export const LENGTH_KINDS = new Set(['ST', 'SD', 'SC_COV', 'CCHAN', 'LADDER']);

export const NON_CAD_KINDS = new Set(['LADDER', 'CCHAN', 'VT', 'VT_COV', 'OTHER', 'HARDWARE']);

export const CAD_TYPES = Object.freeze([
  { code: 'ST', label: 'ST - Straight Tray', shortLabel: 'ST (Tray)', group: 'Straight', line: 'Tray', inDb: true, inCalc: true, inEdit: true },
  { code: 'SD', label: 'SD - Straight Trunk', shortLabel: 'SD (Trunk)', group: 'Straight', line: 'Trunk', inDb: true, inCalc: true, inEdit: true },
  { code: 'HE', label: 'HE - Horizontal Elbow', shortLabel: 'HE (H.Elbow)', group: 'Fittings', line: 'Tray', inDb: true, inCalc: true, inEdit: true },
  { code: 'VOE', label: 'VOE - Vertical Outside Elbow', shortLabel: 'VOE (V.Out)', group: 'Fittings', line: 'Tray', inDb: true, inCalc: true, inEdit: true },
  { code: 'VIE', label: 'VIE - Vertical Inside Elbow', shortLabel: 'VIE (V.In)', group: 'Fittings', line: 'Tray', inDb: true, inCalc: true, inEdit: true },
  { code: 'VE', label: 'VE - Vertical Elbow (Unspecified)', shortLabel: 'VE (V.Elbow?)', group: 'Fittings', line: 'Tray', inDb: false, inCalc: false, inEdit: true },
  { code: 'HT', label: 'HT - Horizontal Tee', shortLabel: 'HT (H.Tee)', group: 'Fittings', line: 'Tray', inDb: true, inCalc: true, inEdit: true },
  { code: 'HC', label: 'HC - Horizontal Cross', shortLabel: 'HC (Cross)', group: 'Fittings', line: 'Tray', inDb: true, inCalc: true, inEdit: true },
  { code: 'CR', label: 'CR - Center Reducer', shortLabel: 'CR (C.Red)', group: 'Fittings', line: 'Tray', inDb: true, inCalc: true, inEdit: true },
  { code: 'RR', label: 'RR - Right Reducer', shortLabel: 'RR (R.Red)', group: 'Fittings', line: 'Tray', inDb: true, inCalc: true, inEdit: true },
  { code: 'LR', label: 'LR - Left Reducer', shortLabel: 'LR (L.Red)', group: 'Fittings', line: 'Tray', inDb: true, inCalc: true, inEdit: true },
  { code: 'VT', label: 'VT - Vertical Tee', shortLabel: 'VT (V.Tee)', group: 'Fittings', line: 'Tray', inDb: true, inCalc: false, inEdit: true },
  { code: 'SC_COV', label: 'SC_COV - Straight Cover', shortLabel: 'SC_COV (Straight)', group: 'Covers', line: 'Cover', inDb: true, inCalc: true, inEdit: true },
  { code: 'HE_COV', label: 'HE_COV - H.Elbow Cover', shortLabel: 'HE_COV (H.Elbow)', group: 'Covers', line: 'Cover', inDb: true, inCalc: true, inEdit: true },
  { code: 'VOE_COV', label: 'VOE_COV - V.Out Cover', shortLabel: 'VOE_COV (V.Out)', group: 'Covers', line: 'Cover', inDb: true, inCalc: true, inEdit: true },
  { code: 'VIE_COV', label: 'VIE_COV - V.In Cover', shortLabel: 'VIE_COV (V.In)', group: 'Covers', line: 'Cover', inDb: true, inCalc: true, inEdit: true },
  { code: 'VE_COV', label: 'VE_COV - V.Elbow Cover (?)', shortLabel: 'VE_COV', group: 'Covers', line: 'Cover', inDb: false, inCalc: false, inEdit: true },
  { code: 'HT_COV', label: 'HT_COV - H.Tee Cover', shortLabel: 'HT_COV (H.Tee)', group: 'Covers', line: 'Cover', inDb: true, inCalc: true, inEdit: true },
  { code: 'HC_COV', label: 'HC_COV - Cross Cover', shortLabel: 'HC_COV (Cross)', group: 'Covers', line: 'Cover', inDb: true, inCalc: true, inEdit: true },
  { code: 'CR_COV', label: 'CR_COV - C.Reducer Cover', shortLabel: 'CR_COV (C.Red)', group: 'Covers', line: 'Cover', inDb: true, inCalc: true, inEdit: true },
  { code: 'RR_COV', label: 'RR_COV - R.Reducer Cover', shortLabel: 'RR_COV (R.Red)', group: 'Covers', line: 'Cover', inDb: true, inCalc: true, inEdit: true },
  { code: 'LR_COV', label: 'LR_COV - L.Reducer Cover', shortLabel: 'LR_COV (L.Red)', group: 'Covers', line: 'Cover', inDb: true, inCalc: true, inEdit: true },
  { code: 'VT_COV', label: 'VT_COV - V.Tee Cover', shortLabel: 'VT_COV (V.Tee)', group: 'Covers', line: 'Cover', inDb: true, inCalc: false, inEdit: true },
  { code: 'CCHAN', label: 'CCHAN - C-Channel', shortLabel: 'CCHAN', group: 'Other', line: 'C-Chan', inDb: true, inCalc: true, inEdit: true },
  { code: 'LADDER', label: 'LADDER - Cable Ladder', shortLabel: 'LADDER', group: 'Other', line: 'Ladder', inDb: true, inCalc: false, inEdit: true },
  { code: 'HARDWARE', label: 'HARDWARE - Accessories', shortLabel: 'HARDWARE', group: 'Other', line: 'Hardware', inDb: false, inCalc: false, inEdit: true }
]);

// Canonical finish codes shared by PO Defaults, Matcher, DB Search, and Calculator
export const FINISH_OPTIONS = Object.freeze([
  { code: 'HDG50', label: 'H.D.G 50 Micron', calcLabel: 'HDG 50 M' },
  { code: 'HDG70', label: 'H.D.G 70 Micron', calcLabel: 'HDG 70 M' },
  { code: 'HDG85', label: 'H.D.G 85 Micron', calcLabel: 'HDG 85 M' },
  { code: 'GL', label: 'GL (Pre-Galv)', calcLabel: 'GLV (Pre-Galv)' },
  { code: 'GL/9010', label: 'GL/9010 (White)', calcLabel: 'GLP 9010 (White)' },
  { code: 'GL/9016', label: 'GL/9016 (Traffic White)', calcLabel: 'GLP 9016' },
  { code: 'GL/5115', label: 'GL/5115', calcLabel: 'GLP 5115' },
  { code: 'GL/5017', label: 'GL/5017 (Blue)', calcLabel: 'GLP 5017 (Blue)' },
  { code: 'GL/5005', label: 'GL/5005 (Signal Blue)', calcLabel: 'GLP 5005 (Blue)' },
  { code: 'GL/9316', label: 'GL/9316', calcLabel: 'GLP 9316' },
  { code: 'GL/3000', label: 'GL/3000 (Red)', calcLabel: 'GLP 3000 (Red)' },
  { code: 'GL/1023', label: 'GL/1023 (Yellow)', calcLabel: 'GLP 1023 (Yellow)' },
  { code: 'GL/7035', label: 'GL/7035 (Gray)', calcLabel: 'GLP 7035 (Gray)' },
  { code: 'GL/7032', label: 'GL/7032 (Pebble Gray)', calcLabel: 'GLP 7032 (Gray)' },
  { code: 'GL/9005', label: 'GL/9005 (Black)', calcLabel: 'GLP 9005 (Black)' },
  { code: 'GL/6005', label: 'GL/6005 (Green)', calcLabel: 'GLP 6005 (Green)' }
]);

// Known bare 4-digit RAL codes (explicit "RAL XXXX" or "GL/XXXX" matches ANY 4-digit code!)
export const KNOWN_RAL_CODES = new Set([
  '1015', '1018', '1021', '1023', '2004',
  '3000', '3002', '3003', '3020',
  '5002', '5005', '5010', '5012', '5015', '5017', '5115',
  '6005', '6018',
  '7001', '7011', '7012', '7016', '7024', '7032', '7035', '7038', '7040', '7047',
  '8017', '9003', '9005', '9006', '9007', '9010', '9016', '9316'
]);

export const DEFAULT_PREFS = Object.freeze({
  defFin: 'HDG50',
  defR: 200,
  defL: 3000,
  defCovTh: 0,
  coverMode: 'AUTO',
  theme: 'auto',
  lang: 'en',
  lastTab: 'po',
  autoSyncDb: true,
  adminUnlocked: false
});

// Exact desktop Load Order JSON schema fields (BridgeCore.cs compatibility)
export const DESKTOP_JSON_FIELDS = Object.freeze([
  'LineNo', 'Selected', 'Status', 'ClientDesc', 'QtyText',
  'CadType', 'LineType', 'W1', 'W2', 'W3', 'H', 'TH', 'R', 'Angle', 'L',
  'WithCover', 'CoverTH', 'Finish', 'SapMain', 'SapCover', 'SapScope',
  'MatchNote', 'GenOutput', 'GenAction', 'OrigWithCover', 'OrigCoverTH',
  'OrigTH', 'MissingW2', 'PoSn', 'PoSap', 'BaseAuditFlags', 'AuditFlags', 'HasHardBlock'
]);
