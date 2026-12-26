// ============================================================================
// KAMA CAD & ERP MOBILE PRO (Demo) — UI Controller (Event Delegation, Zero XSS)
// ============================================================================
import {
  APP_VERSION,
  STD_WIDTHS,
  STD_HEIGHTS,
  STD_THICKNESSES,
  CAD_TYPES,
  FINISH_OPTIONS,
  RADIUS_KINDS,
  ANGLE_KINDS,
  LENGTH_KINDS
} from './catalog.js';
import {
  initFirebaseAuth,
  isRememberMeEnabled,
  signInCompanyUser,
  signUpCompanyUser,
  signInWithGoogleAdmin,
  updateMyRecoveryEmail,
  updateUserRecoveryEmail,
  changeMyPassword,
  sendCompanyPasswordReset,
  confirmPasswordResetOtp,
  submitPasswordResetRequest,
  fetchPasswordResetRequests,
  markResetRequestDone,
  deleteResetRequest,
  signOutCompanyUser,
  fetchAllRegisteredUsers,
  setUserBlockedStatus,
  setUserRoleStatus,
  deleteUserRecord,
  syncOrderToCloud,
  deleteOrderFromCloud,
  fetchCloudOrders,
  saveCloudPrefs,
  fetchCloudPrefs,
  saveCloudTemplates,
  fetchCloudTemplates,
  logAdminAction,
  fetchAdminAuditLogs,
  fetchCompanyDatabaseMeta,
  fetchCompanyRawDbMeta,
  publishCompanyDatabase,
  downloadCompanyDatabase,
  downloadCompanyRawXlsx,
  getOneDriveSyncStatus,
  saveAndSyncOneDriveUrl,
  triggerOneDriveSyncNow,
  clearOneDriveUrl,
  formatFirebaseError,
  isMainAdminEmail,
  MAIN_ADMIN_EMAIL
} from './firebase-auth.js';
import { applyLanguage, getLang, t, tStatus } from './i18n.js';
import { buildCadSvg } from './cad-svg.js';
import { compareOrderRevisions, buildRevisionDiffSummaryText, buildRevisionDiffAoa } from './order-diff.js';
import {
  escHtml,
  parseNum,
  fmtNum,
  normalizeFinish,
  formatFinishDisplay,
  isW2KindFn,
  buildDbIndex,
  buildDbSearchHay,
  formatDbScope,
  DB_FACET_KEYS,
  enrichDbItem,
  computeDbFacetState,
  kindAngleToFittingType,
  expandSheetMerges,
  parseDatabaseWorkbookWithStats,
  tryDetectOrderHeader,
  matchRowAgainstDb,
  getNextPoSn,
  runOrderAudit,
  parseTableRows,
  statusLabel,
  parsePastedOrderText,
  calculateCadItem,
  estimateRowMetrics,
  estimateOrderTotals,
  estimateOrderAccessories,
  estimateOrderPacking,
  buildPackingSummaryText,
  computeUsageStats,
  buildWhatsAppSummary,
  buildMissingSapSummary,
  generateSecurePassword,
  parseGistText,
  buildGistText,
  escapeCsvCell
} from './engine.js';
import {
  idbGet,
  idbSet,
  setActiveStorageUser,
  saveCurrentPo,
  loadCurrentPo,
  getOrderHistory,
  saveOrderToHistory,
  updateOrderHistoryMeta,
  deleteOrderFromHistory,
  replaceOrderHistory,
  getOrderTemplates,
  saveOrderTemplate,
  deleteOrderTemplate,
  replaceOrderTemplates,
  getLocalAdminLogs,
  appendLocalAdminLog,
  getGlobalLang,
  setGlobalLang,
  loadPrefs,
  savePrefs,
  loadGistCfg,
  saveGistCfg,
  clearGistToken
} from './storage.js';
import { extractPdfToTableRows, extractTextFromImageFile } from './pdf-extractor.js';
import { ensureXlsx } from './vendor-loader.js';
import { showToast, triggerToastUndo, setLoading, appAlert, appConfirm, showSheetPicker } from './ui-dialogs.js';

// ---------------- Global App State ----------------
const STATE = {
  dbItems: [],
  dbIndex: buildDbIndex([]),
  dbFileName: '',
  dbStats: null,
  dbLimit: 60,
  dbFilters: Object.fromEntries(DB_FACET_KEYS.map(k => [k, ''])),
  poRows: [],
  poSourceName: '',
  poFilter: 'ALL',
  poSort: 'LINE',
  poLimit: 60,
  coverMode: 'AUTO',
  editingRowIdx: -1,
  gistDevices: [],
  gistLastRaw: null,
  editingDevIdx: -1,
  deferredPrompt: null,
  waitingWorker: null,
  undoStack: [],
  userEmail: '',
  recoveryEmail: '',
  userIsAdmin: false,
  isMainAdmin: false,
  userHasPasswordProvider: false,
  editingRecoveryUser: null,
  activeUserUid: '',
  histFilterStatus: 'ALL',
  companyDbMeta: null,
  prefs: loadPrefs()
};

const MAX_UNDO = 10;
let _persistPoTimer = null;
let _poSearchTimer = null;
let _dbSearchTimer = null;
let _reloadingForSw = false;
let _storageWarned = false;
let _logoTapCount = 0;
let _logoTapTimer = null;
let _swRegistration = null;

const $ = id => document.getElementById(id);

const DB_FACET_DOM = Object.freeze({
  Family:      { sel: 'dbFFamily', wrap: 'dbWrapFamily',      label: 'Family',      unit: '' },
  Type:        { sel: 'dbFType',   wrap: 'dbWrapType',        label: 'Type',        unit: '' },
  FittingType: { sel: 'dbFFitType',wrap: 'dbWrapFittingType', label: 'Fitting',     unit: '' },
  WithCover:   { sel: 'dbFWithCov',wrap: 'dbWrapWithCover',   label: 'Cover',       unit: '' },
  CoverTH:     { sel: 'dbFCovTh',  wrap: 'dbWrapCoverTH',     label: 'Cov TH',      unit: ' mm' },
  Finish:      { sel: 'dbFFin',    wrap: 'dbWrapFinish',      label: 'Finish',      unit: '' },
  RungSpacing: { sel: 'dbFRungSp', wrap: 'dbWrapRungSpacing', label: 'Rung Sp',     unit: ' mm' },
  RungSize:    { sel: 'dbFRungSz', wrap: 'dbWrapRungSize',    label: 'Rung Size',   unit: '' },
  L:           { sel: 'dbFL',      wrap: 'dbWrapL',           label: 'L',           unit: ' mm' },
  W1:          { sel: 'dbFW1',     wrap: 'dbWrapW1',          label: 'W1',          unit: ' mm' },
  W2:          { sel: 'dbFW2',     wrap: 'dbWrapW2',          label: 'W2',          unit: ' mm' },
  H:           { sel: 'dbFH',      wrap: 'dbWrapH',           label: 'H',           unit: ' mm' },
  TH:          { sel: 'dbFTh',     wrap: 'dbWrapTH',          label: 'T',           unit: ' mm' },
  R:           { sel: 'dbFR',      wrap: 'dbWrapR',           label: 'R',           unit: ' mm' }
});

const DB_PRESETS = Object.freeze({
  ST_TRAY:  { Family: 'Straight', Type: 'Tray' },
  ST_TRUNK: { Family: 'Straight', Type: 'Trunk' },
  ST_COVER: { Family: 'Straight', Type: 'Cover' },
  HT:       { Family: 'Fitting',  FittingType: 'H.TEE' },
  CR:       { Family: 'Fitting',  FittingType: 'C.Reducer' },
  HE90:     { Family: 'Fitting',  FittingType: 'H.Elbow 90' },
  LADDER:   { Type: 'Ladder' }
});

function debounce(fn, ms, timerRef) {
  return (...args) => {
    clearTimeout(timerRef.id);
    timerRef.id = setTimeout(() => fn(...args), ms);
  };
}

// ---------------- Theme ----------------
function applyTheme(pref) {
  const mode = pref || 'auto';
  const isDark = mode === 'dark' || (mode === 'auto' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  $('btnTheme').textContent = isDark ? '☀️' : '🌙';
  $('btnTheme').title = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';
}

function toggleTheme() {
  const curDark = document.documentElement.getAttribute('data-theme') === 'dark';
  STATE.prefs.theme = curDark ? 'light' : 'dark';
  savePrefs(STATE.prefs);
  applyTheme(STATE.prefs.theme);
}

// ---------------- Populate Dynamic Selects from Single Catalog ----------------
function populateCatalogControls() {
  const fillList = (id, vals) => {
    $(id).innerHTML = vals.map(v => `<option value="${escHtml(v)}"></option>`).join('');
  };
  fillList('stdWidths', STD_WIDTHS);
  fillList('stdHeights', STD_HEIGHTS);
  fillList('stdTh', STD_THICKNESSES);

  // PO Default Finish
  $('defFin').innerHTML =
    FINISH_OPTIONS.map(f => `<option value="${escHtml(f.code)}">${escHtml(f.label)}</option>`).join('') +
    '<option value="ANY">Any Finish</option>';

  // Calculator Finish
  $('cFin').innerHTML =
    FINISH_OPTIONS.map(f => `<option value="${escHtml(f.code)}">${escHtml(f.calcLabel)}</option>`).join('') +
    '<option value="ALU">ALU (Raw Aluminum)</option>' +
    '<option value="CUSTOM_RAL">Custom RAL Code...</option>';

  // Group builder for CAD types
  const buildTypeGroups = (predicate, useShort) => {
    const groups = new Map();
    for (const t of CAD_TYPES) {
      if (!predicate(t)) continue;
      if (!groups.has(t.group)) groups.set(t.group, []);
      groups.get(t.group).push(t);
    }
    let html = '';
    for (const [gName, items] of groups) {
      html += `<optgroup label="${escHtml(gName)}">`;
      for (const it of items) {
        html += `<option value="${escHtml(it.code)}">${escHtml(useShort ? it.shortLabel : it.label)}</option>`;
      }
      html += '</optgroup>';
    }
    return html;
  };

  $('cType').innerHTML = buildTypeGroups(t => t.inCalc, false);
  $('erCad').innerHTML = buildTypeGroups(t => t.inEdit, true);
}

// ---------------- Persistence & Undo ----------------
function onStorageError() {
  if (!_storageWarned) {
    _storageWarned = true;
    showToast('⚠️ Auto-save failed — check device storage space');
  }
}

function haptic(ms = 10) {
  try { navigator.vibrate?.(ms); } catch {}
}

function schedulePersistPo() {
  clearTimeout(_persistPoTimer);
  _persistPoTimer = setTimeout(() => {
    saveCurrentPo(STATE.poRows, STATE.poSourceName).catch(onStorageError);
  }, 150);
}

function flushPersistPoNow() {
  clearTimeout(_persistPoTimer);
  saveCurrentPo(STATE.poRows, STATE.poSourceName).catch(onStorageError);
}

function updateDefaultsSummary() {
  const el = $('lblDefsSummary');
  if (!el) return;
  const d = getDefs();
  const modeLbl = d.CovMode === 'NO_COV' ? 'Body Only' : (d.CovMode === 'COMBINED_ONLY' ? '+W.C' : 'Auto');
  const covPart = d.CovTH > 0 ? ` • C${fmtNum(d.CovTH)}` : '';
  el.textContent = `${d.Fin} • R${d.R} • L${d.L}${covPart} • ${modeLbl}`;
}

function pushUndoSnapshot(label) {
  STATE.undoStack.push({
    label,
    sourceName: STATE.poSourceName,
    rows: structuredClone(STATE.poRows)
  });
  if (STATE.undoStack.length > MAX_UNDO) STATE.undoStack.shift();
}

function performUndo() {
  const snap = STATE.undoStack.pop();
  if (!snap) return;
  STATE.poRows = snap.rows;
  STATE.poSourceName = snap.sourceName;
  syncPoDataChanged(false);
  showToast('Undone ✓');
}

function saveCurrentPrefsFromUi() {
  STATE.prefs = {
    ...STATE.prefs,
    defFin: $('defFin').value,
    defR: parseNum($('defR').value) || 200,
    defL: parseNum($('defL').value) || 3000,
    defCovTh: parseNum($('defCovTh').value) || 0,
    coverMode: STATE.coverMode
  };
  savePrefs(STATE.prefs);
  if (STATE.activeUserUid && navigator.onLine) {
    saveCloudPrefs(STATE.prefs).catch(() => {});
  }
}

function getDefs() {
  return {
    Fin: $('defFin').value || 'HDG50',
    R: parseNum($('defR').value) || 200,
    L: parseNum($('defL').value) || 3000,
    CovTH: parseNum($('defCovTh').value) || 0,
    CovMode: STATE.coverMode
  };
}

// ---------------- Modal & Navigation Management (with Back button + Esc) ----------------
function openModal(id) {
  const el = $(id);
  if (!el || el.classList.contains('open')) return;
  el.classList.add('open');
  if (history.pushState) {
    history.pushState({ modal: id }, '');
  }
}

function closeModal(id, fromPop = false) {
  const el = $(id);
  if (!el || !el.classList.contains('open')) return;
  el.classList.remove('open');
  if (!fromPop && history.state && history.state.modal === id) {
    history.back();
  }
}

function closeTopModal(fromPop = false) {
  const openModals = [...document.querySelectorAll('.modal-bg.open')].filter(m => m.id !== 'mdlConfirm' && m.id !== 'mdlSheetPicker');
  if (openModals.length === 0) return false;
  closeModal(openModals[openModals.length - 1].id, fromPop);
  return true;
}

function applyAdminVisibility(unlocked) {
  const on = Boolean(unlocked);
  STATE.isAdminUnlocked = on;
  const navAdmin = $('navAdmin');
  const bottomNav = $('bottomNav');
  if (navAdmin) navAdmin.hidden = !on;
  if (bottomNav) bottomNav.classList.toggle('has-admin', on);
  if (!on && $('tab-admin')?.classList.contains('active')) {
    switchTab('po');
  }
}

function switchTab(id) {
  const validTabs = ['po', 'db', 'calc', 'admin'];
  if (!validTabs.includes(id)) id = 'po';
  if (id === 'admin' && !STATE.isAdminUnlocked) {
    id = 'po';
  }
  haptic(8);
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => {
    const active = b.dataset.tab === id;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  const target = $('tab-' + id);
  if (target) target.classList.add('active');
  STATE.prefs.lastTab = id;
  savePrefs(STATE.prefs);
  if (id === 'db') renderDbSearch();
  if (id === 'calc') updateCalc();
  if (id === 'admin' && STATE.gistDevices.length === 0) fetchGistLive(true);
}

function applyTabFromUrl() {
  const hash = (window.location.hash || '').replace(/^#/, '').toLowerCase();
  if (['po', 'db', 'calc', 'admin'].includes(hash)) {
    switchTab(hash);
  }
}

async function copyText(t, toastMsg = 'Copied ✓') {
  haptic(10);
  try {
    await navigator.clipboard.writeText(t);
    showToast(toastMsg);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = t;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(toastMsg); }
    catch { showToast('Auto-copy failed'); }
    ta.remove();
  }
}

// ---------------- DB Badges & Stats ----------------
function rebuildDbIndexAndEnsureHay() {
  for (const d of STATE.dbItems) {
    enrichDbItem(d);
  }
  STATE.dbIndex = buildDbIndex(STATE.dbItems);
}

function populateDbFinishesAndStats() {
  const finSet = new Set();
  let st = 0, fit = 0, cov = 0, oth = 0;
  for (const d of STATE.dbItems) {
    const f = d._f || enrichDbItem(d)._f;
    if (f.Finish) finSet.add(f.Finish);
    if (f.Type === 'Cover') cov++;
    else if (f.Type === 'C-Channel' || f.Type === 'Ladder') oth++;
    else if (f.Family === 'Straight') st++;
    else fit++;
  }
  const sortedFins = [...finSet].sort();

  const statsEl = $('dbStatsBar');
  if (STATE.dbItems.length > 0) {
    const s = STATE.dbStats;
    const skippedTotal = s ? (s.duplicates + s.skippedNoWidth + s.skippedOtherKind) : 0;
    statsEl.innerHTML = `
      <span class="stat-pill">Straight: ${st}</span>
      <span class="stat-pill">Fittings: ${fit}</span>
      <span class="stat-pill">Covers: ${cov}</span>
      ${oth > 0 ? `<span class="stat-pill">C-Chan/Ladder: ${oth}</span>` : ''}
      <span class="stat-pill">Finishes: ${sortedFins.length}</span>
      ${s && s.duplicates > 0 ? `<span class="stat-pill warn">Duplicates skipped: ${s.duplicates}</span>` : ''}
      ${s && skippedTotal - s.duplicates > 0 ? `<span class="stat-pill warn">Skipped: ${skippedTotal - s.duplicates}</span>` : ''}
    `;
  } else {
    statsEl.innerHTML = '';
  }
}

function updateTopDbBadge() {
  const chip = $('btnTopDb');
  const lbl = $('lblTopDb');
  if (STATE.dbItems.length > 0) {
    chip.classList.add('ready');
    lbl.textContent = `DB: ${STATE.dbItems.length}`;
    $('lblDbCount').textContent = `${STATE.dbItems.length} saved items`;
    $('lblDbMeta').textContent = `Saved locally (Offline Ready): ${STATE.dbFileName || 'Data Base.xlsx'}`;
  } else {
    chip.classList.remove('ready');
    lbl.textContent = 'Load Database';
    $('lblDbCount').textContent = '0 items';
    $('lblDbMeta').innerHTML = 'Upload <span class="mono">Data Base.xlsx</span> or <span class="mono">Data Base 2.xlsx</span> once and it will stay saved offline on your device.';
  }
  populateDbFinishesAndStats();
}

// ---------------- PO Rendering (Decoupled Audit/Persist vs Search/Sort!) ----------------
function getStatusBadgeClass(st) {
  if (st === 'EXACT MATCH') return 'b-match';
  if (st === 'BODY+COV MATCH') return 'b-bodycov';
  if (st === 'GEN COVER' || st === 'GEN BOTH') return 'b-gencov';
  if (st && st.startsWith('GEN')) return 'b-gen';
  if (st === 'DIFF FINISH' || st === 'DIFF COV TH') return 'b-diff';
  if (st === 'CHECK DIMS') return 'b-check';
  return 'b-non';
}

function getCardStatusClass(st) {
  if (st === 'EXACT MATCH' || st === 'BODY+COV MATCH') return 'st-match';
  if (st && st.startsWith('GEN')) return 'st-gen';
  if (st === 'DIFF FINISH' || st === 'DIFF COV TH') return 'st-diff';
  if (st === 'CHECK DIMS') return 'st-check';
  return 'st-non';
}

function renderOrderTotalsBar() {
  const totBar = $('poTotalsBar');
  if (!totBar) return;
  const rows = STATE.poRows;
  if (!rows || rows.length === 0) {
    totBar.hidden = true;
    renderBomCard();
    renderPackingCard();
    return;
  }
  const tot = estimateOrderTotals(rows);
  if (tot.calcCount === 0) {
    totBar.hidden = true;
    renderBomCard();
    renderPackingCard();
    return;
  }
  const wtDisplay = tot.totalWtKg >= 1000
    ? `${tot.totalWtKg.toFixed(1)} kg (${(tot.totalWtKg / 1000).toFixed(2)} t)`
    : `${tot.totalWtKg.toFixed(1)} kg`;
  totBar.hidden = false;
  totBar.innerHTML = `
    <div class="po-tot-metrics">
      <span class="po-tot-pill">⚖️ Net Wt: <b>${escHtml(wtDisplay)}</b></span>
      <span class="po-tot-pill">🎨 Paint Area: <b>${tot.totalAreaM2.toFixed(1)} m²</b></span>
    </div>
    <span class="muted">Est. across ${tot.calcCount}/${rows.length} CAD item(s)</span>
  `;
  renderBomCard();
}

function renderBomCard() {
  const det = $('poBomDetails');
  const grid = $('bomGrid');
  const pill = $('lblBomSummary');
  if (!det || !grid) return;
  const bom = estimateOrderAccessories(STATE.poRows);
  if (!bom.hasItems) {
    det.hidden = true;
    return;
  }
  det.hidden = false;
  const isAr = getLang() === 'ar';
  if (pill) pill.textContent = isAr ? `${bom.splicePlates} وصلة • ${bom.boltsSets} مسمار` : `${bom.splicePlates} plates • ${bom.boltsSets} bolts`;
  grid.innerHTML = `
    <div class="bom-tile"><div class="k">${isAr ? 'وصلات ربط' : 'Splice Plates'}</div><div class="v">${bom.splicePlates}</div></div>
    <div class="bom-tile"><div class="k">${isAr ? 'مسامير وصواميل' : 'Bolts &amp; Nuts'}</div><div class="v">${bom.boltsSets}</div></div>
    <div class="bom-tile"><div class="k">${isAr ? 'حوامل (~1.5م)' : 'Supports (~1.5m)'}</div><div class="v">${bom.supportBrackets}</div></div>
    <div class="bom-tile"><div class="k">${isAr ? 'كلبسات غطاء' : 'Cover Clamps'}</div><div class="v">${bom.coverClamps}</div></div>
  `;
  renderPackingCard();
}

function renderPackingCard() {
  const det = $('poPackingDetails');
  const grid = $('packingGrid');
  const pill = $('lblPackingSummary');
  if (!det || !grid) return;
  const p = estimateOrderPacking(STATE.poRows);
  if (!p.hasItems) {
    det.hidden = true;
    return;
  }
  det.hidden = false;
  const isAr = getLang() === 'ar';
  if (pill) pill.textContent = `${p.totalWtKg.toFixed(1)} kg (${p.totalTons.toFixed(2)} t)`;
  grid.innerHTML = `
    <div class="bom-tile"><div class="k">${isAr ? 'وزن الجسم' : 'Body Weight'}</div><div class="v">${p.bodyWtKg.toFixed(1)}<span style="font-size:10px;"> kg</span></div></div>
    <div class="bom-tile"><div class="k">${isAr ? 'وزن الغطاء (تقريبي)' : 'Cover Wt (est.)'}</div><div class="v">${p.coverWtKg.toFixed(1)}<span style="font-size:10px;"> kg</span></div></div>
    <div class="bom-tile"><div class="k">${isAr ? 'الإجمالي بالطن' : 'Total Weight'}</div><div class="v">${p.totalTons.toFixed(2)}<span style="font-size:10px;"> t</span></div></div>
    <div class="bom-tile"><div class="k">${isAr ? 'حزم مستقيمة' : 'Straight Bundles'}</div><div class="v">${p.straightBundles}</div></div>
    <div class="bom-tile"><div class="k">${isAr ? 'صناديق تركيبات' : 'Fitting Boxes'}</div><div class="v">${p.fittingBoxes}</div></div>
    <div class="bom-tile"><div class="k">${isAr ? 'بالتات / أحزمة' : 'Pallets / Straps'}</div><div class="v">${p.estPallets}/${p.estStraps}</div></div>
  `;
}

function syncPoDataChanged(resetLimit = false) {
  const rows = STATE.poRows;
  const aud = runOrderAudit(rows);
  if (resetLimit) STATE.poLimit = 60;
  schedulePersistPo();

  let mCnt = 0, gCnt = 0, rCnt = 0;
  for (const r of rows) {
    const isM = r.Status === 'EXACT MATCH' || r.Status === 'BODY+COV MATCH';
    const isG = r.Status && r.Status.startsWith('GEN');
    if (isM) mCnt++;
    else if (isG) gCnt++;
    else rCnt++;
  }
  $('kpiAll').textContent = rows.length;
  $('kpiMatch').textContent = mCnt;
  $('kpiMiss').textContent = gCnt;
  $('kpiRev').textContent = rCnt;
  $('lblPoSource').textContent = STATE.poSourceName || 'No order loaded';
  $('lblPoSource').title = STATE.poSourceName || '';

  const hasRows = rows.length > 0;
  ['btnOpenExport', 'btnExpXlsx', 'btnExpSubmittal', 'btnExpMissingSap', 'btnExpCsv', 'btnShareWa', 'btnPrintPo'].forEach(id => {
    if ($(id)) $(id).disabled = !hasRows;
  });
  $('poBulkBar').hidden = !hasRows;

  const noDbBar = $('poNoDbBar');
  if (noDbBar) noDbBar.hidden = !(hasRows && STATE.dbItems.length === 0);

  const ab = $('auditBar');
  if (hasRows) {
    ab.hidden = false;
    ab.className = 'audit-bar ' + (aud.blocked > 0 ? 'danger' : (aud.warn > 0 || aud.dup.length || aud.gap.length ? '' : 'clean'));
    ab.textContent = '🛡️ ' + aud.text;
  } else {
    ab.hidden = true;
  }

  renderOrderTotalsBar();

  renderPoListOnly();
}

function statusSortRank(st) {
  if (st === 'CHECK DIMS') return 0;
  if (st === 'DIFF FINISH' || st === 'DIFF COV TH') return 1;
  if (st && st.startsWith('GEN')) return 2;
  if (st === 'BODY+COV MATCH') return 3;
  if (st === 'EXACT MATCH') return 4;
  return 5;
}

// Fast read-only renderer called on filter/search/sort (ZERO IndexedDB writes!)
function renderPoListOnly() {
  document.querySelectorAll('.kpi-card').forEach(c => {
    const active = c.dataset.flt === STATE.poFilter;
    c.classList.toggle('active', active);
    c.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  const rows = STATE.poRows;
  const listEl = $('poList');
  if (rows.length === 0) {
    listEl.innerHTML = `<div class="card empty-state">
      <div class="big">📱</div>
      <b>Ready to Parse &amp; Match Orders on Mobile</b><br>
      1. Upload <span class="mono">Data Base.xlsx</span> once in the <b>Database</b> tab (saved offline).<br>
      2. Import an <b>Excel / CSV</b> or <b>PDF</b> order, paste order text, or add items manually.<br>
      3. Review matches and export an Excel report or share the summary.
    </div>`;
    return;
  }

  const qRaw = ($('poSearchQ').value || '').trim().toLowerCase();
  $('btnClearPoSearch').hidden = !qRaw;
  const qToks = qRaw ? qRaw.split(/\s+/).filter(Boolean) : [];

  const filtered = rows.map((r, idx) => ({ r, idx })).filter(({ r }) => {
    const isM = r.Status === 'EXACT MATCH' || r.Status === 'BODY+COV MATCH';
    const isG = r.Status && r.Status.startsWith('GEN');
    if (STATE.poFilter === 'MATCH' && !isM) return false;
    if (STATE.poFilter === 'MISSING' && !isG) return false;
    if (STATE.poFilter === 'REVIEW' && (isM || isG)) return false;
    if (qToks.length) {
      const hay = `${r.PoSn} ${r.ClientDesc} ${r.CadType} ${r.LineType} ${r.W1} ${r.W2} ${r.H} ${r.TH} ${r.Finish} ${r.SapMain} ${r.SapCover} ${r.AuditFlags} ${r.Status} ${r.MatchNote}`.toLowerCase();
      if (!qToks.every(t => hay.includes(t))) return false;
    }
    return true;
  });

  if (STATE.poSort === 'STATUS') {
    filtered.sort((a, b) => statusSortRank(a.r.Status) - statusSortRank(b.r.Status) || a.r.LineNo - b.r.LineNo);
  } else if (STATE.poSort === 'WIDTH_DESC') {
    filtered.sort((a, b) => (b.r.W1 || 0) - (a.r.W1 || 0) || a.r.LineNo - b.r.LineNo);
  } else if (STATE.poSort === 'TYPE') {
    filtered.sort((a, b) => String(a.r.CadType).localeCompare(String(b.r.CadType)) || a.r.LineNo - b.r.LineNo);
  }

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="card empty-state">No items match this filter.</div>`;
    return;
  }

  const shown = filtered.slice(0, STATE.poLimit);
  let html = shown.map(({ r, idx }) => {
    const flags = r.AuditFlags ? String(r.AuditFlags).split('|').map(x => x.trim()).filter(Boolean) : [];
    const isBlk = r.HasHardBlock || r.Status === 'CHECK DIMS';
    const w2Tag = (isW2KindFn(r.CadType) && r.W2 > 0) ? `<span class="spec-tag w2">W2=${fmtNum(r.W2)}</span>` : '';
    const hTag = r.H > 0 ? `<span class="spec-tag">H=${fmtNum(r.H)}</span>` : '';
    const rTag = r.R > 0 ? `<span class="spec-tag">R=${fmtNum(r.R)}</span>` : '';
    const lTag = r.L > 0 ? `<span class="spec-tag">L=${fmtNum(r.L)}</span>` : '';
    const covTag = r.WithCover ? `<span class="spec-tag cov">+Cov${r.CoverTH > 0 ? '(' + fmtNum(r.CoverTH) + ')' : ''}</span>` : '';
    const sapTag = r.SapMain ? `<button type="button" class="spec-tag sap" data-action="copy" data-copy="${escHtml(r.SapMain)}">SAP: ${escHtml(r.SapMain)}</button>` : '';
    const covSapTag = r.SapCover ? `<button type="button" class="spec-tag sap" data-action="copy" data-copy="${escHtml(r.SapCover)}">Cov: ${escHtml(r.SapCover)}</button>` : '';
    const qtyTag = r.QtyText ? `<button type="button" class="spec-tag qty" data-action="edit-qty" data-idx="${idx}" title="Tap to edit quantity">${escHtml(r.QtyText)}</button>` : '';
    const flagHtml = flags.length
      ? `<div class="audit-tags">${flags.map(f => `<span class="a-tag ${f.startsWith('CHECK:') || f.startsWith('PO SAP') ? 'red' : ''}">${escHtml(f)}</span>`).join('')}</div>`
      : '';

    let quickFixHtml = '';
    if (r.CadType === 'VE' || r.CadType === 'VE_COV') {
      const suf = r.CadType === 'VE_COV' ? '_COV' : '';
      quickFixHtml = `<div class="quick-fix">
        <button type="button" class="btn btn-xs btn-sky" data-action="quick-type" data-idx="${idx}" data-cad="VOE${suf}">⬆️ Set VOE${suf} (Outside)</button>
        <button type="button" class="btn btn-xs btn-teal" data-action="quick-type" data-idx="${idx}" data-cad="VIE${suf}">⬇️ Set VIE${suf} (Inside)</button>
      </div>`;
    } else if (r._suggestedSap && r._suggestedType === 'FINISH') {
      quickFixHtml = `<div class="quick-fix">
        <button type="button" class="btn btn-xs btn-amber" data-action="accept-alt" data-idx="${idx}">✅ Accept Alt (${escHtml(r._suggestedFin)} — ${escHtml(r._suggestedSap)})</button>
      </div>`;
    } else if (r._suggestedSap && r._suggestedType === 'COVTH') {
      quickFixHtml = `<div class="quick-fix">
        <button type="button" class="btn btn-xs btn-amber" data-action="accept-alt" data-idx="${idx}">✅ Accept Cover TH +C${fmtNum(r._suggestedCovTh)} (${escHtml(r._suggestedSap)})</button>
      </div>`;
    }

    const est = estimateRowMetrics(r);
    const showSuggestSap = est && (String(r.Status || '').startsWith('GEN') || r.Status === 'DIFF FINISH' || r.Status === 'DIFF COV TH');
    const suggestSapHtml = showSuggestSap
      ? `<div class="po-sap-suggest ${est.isOver40 ? 'over40' : ''}">
          <span class="po-sap-suggest-txt"><span class="po-sap-suggest-lbl">SAP (${est.sapLen}/40):</span>${escHtml(est.sapName)}</span>
          <button type="button" class="btn btn-xs btn-sky no-print" data-action="copy" data-copy="${escHtml(est.sapName)}">📋 Copy</button>
        </div>`
      : '';

    return `<div class="po-card ${getCardStatusClass(r.Status)}">
      <div class="po-top">
        <div class="po-left">
          <input type="checkbox" class="po-chk" data-action="toggle-sel" data-idx="${idx}" aria-label="Select item ${r.LineNo}" ${r.Selected ? 'checked' : ''} ${isBlk ? 'disabled' : ''}>
          <span class="sn-pill">#${r.LineNo}${r.PoSn ? ' (SN ' + escHtml(r.PoSn) + ')' : ''}</span>
          <span class="st-badge ${getStatusBadgeClass(r.Status)}">${escHtml(tStatus(r.Status, statusLabel(r.Status)))}</span>
        </div>
        <div class="po-card-actions no-print">
          ${r.W1 > 0 && r.CadType !== 'HARDWARE' ? `<button type="button" class="btn btn-xs" data-action="open-po-db" data-idx="${idx}" title="Search closest match in Database">🔍</button>` : ''}
          <button type="button" class="btn btn-xs" data-action="edit-row" data-idx="${idx}">✏️ Edit</button>
        </div>
      </div>
      <div class="po-desc">${escHtml(r.ClientDesc)}</div>
      <div class="po-specs">
        <span class="spec-tag type">${escHtml(r.CadType)} (${escHtml(r.LineType)})</span>
        ${r.W1 > 0 ? `<span class="spec-tag">W1=${fmtNum(r.W1)}</span>` : ''}
        ${w2Tag}${hTag}
        ${r.TH > 0 ? `<span class="spec-tag">TH=${fmtNum(r.TH)}</span>` : ''}
        ${rTag}${lTag}${covTag}
        <span class="spec-tag fin">${escHtml(r.Finish)}</span>
        ${qtyTag}${sapTag}${covSapTag}
      </div>
      ${flagHtml}
      <div class="po-note">${escHtml(r.MatchNote)}</div>
      ${suggestSapHtml}
      ${quickFixHtml}
    </div>`;
  }).join('');

  if (filtered.length > shown.length) {
    html += `<button type="button" class="btn btn-full no-print" data-action="po-load-more">Show More (${filtered.length - shown.length} remaining)</button>`;
  }
  listEl.innerHTML = html;
}

// ---------------- PO Actions ----------------
function rematchAll(forceDefaults) {
  if (STATE.poRows.length === 0) return;
  const defs = getDefs();
  for (const r of STATE.poRows) {
    if (defs.Fin === 'ANY') {
      r.Finish = 'ANY';
    } else if (forceDefaults || !r._hasExpFin || !r.Finish || r.Finish === 'ANY') {
      r.Finish = defs.Fin;
      if (forceDefaults) r._hasExpFin = false;
    }
    if ((forceDefaults || !r._hasExpR || r.R <= 0) && RADIUS_KINDS.has(r.CadType)) {
      r.R = defs.R;
      if (forceDefaults) r._hasExpR = false;
    }
    if ((forceDefaults || !r._hasExpL || r.L <= 0) && ['ST', 'SD', 'SC_COV', 'CCHAN', 'LADDER'].includes(r.CadType)) {
      r.L = defs.L;
      if (forceDefaults) r._hasExpL = false;
    }
    if (defs.CovMode === 'AUTO') {
      r.WithCover = r.OrigWithCover;
      r.CoverTH = r.OrigCoverTH;
    }
    if (forceDefaults && defs.CovTH > 0) {
      if (r.WithCover || defs.CovMode === 'COMBINED_ONLY') r.CoverTH = defs.CovTH;
      if (r.CadType.endsWith('_COV') && r.OrigTH <= 0) r.TH = defs.CovTH;
    }
    matchRowAgainstDb(r, STATE.dbIndex, defs.CovMode, defs.CovTH);
  }
  syncPoDataChanged(false);
  showToast(forceDefaults ? 'Defaults forced & re-matched ✓' : 'Smart re-match complete ✓');
}

function quickFixRowType(idx, newCad) {
  const r = STATE.poRows[idx];
  if (!r) return;
  pushUndoSnapshot('Convert Elbow Type');
  r.CadType = newCad;
  const defs = getDefs();
  matchRowAgainstDb(r, STATE.dbIndex, defs.CovMode, defs.CovTH);
  syncPoDataChanged(false);
  showToast(`Converted to ${newCad} ✓`, { onUndo: performUndo });
}

function acceptSuggestedAlternative(idx) {
  const r = STATE.poRows[idx];
  if (!r || !r._suggestedSap) return;
  pushUndoSnapshot('Accept Alternative');
  if (r._suggestedType === 'FINISH' && r._suggestedFin) {
    r.Finish = r._suggestedFin;
    r._hasExpFin = true;
  } else if (r._suggestedType === 'COVTH' && r._suggestedCovTh > 0) {
    r.CoverTH = r._suggestedCovTh;
    r.OrigCoverTH = r._suggestedCovTh;
  }
  const defs = getDefs();
  matchRowAgainstDb(r, STATE.dbIndex, defs.CovMode, defs.CovTH);
  syncPoDataChanged(false);
  showToast('Alternative accepted & re-matched ✓', { onUndo: performUndo });
}

function onEditRowCadChange() {
  const k = $('erCad').value;
  const lineEl = $('erLine');
  if (k.endsWith('_COV')) lineEl.value = 'Cover';
  else if (k === 'SD') lineEl.value = 'Trunk';
  else if (k === 'CCHAN') lineEl.value = 'C-Chan';
  else if (k === 'LADDER') lineEl.value = 'Ladder';
  else if (k === 'HARDWARE') lineEl.value = 'Hardware';
  else if (['Cover', 'Hardware', 'C-Chan'].includes(lineEl.value)) lineEl.value = 'Tray';

  const w2En = isW2KindFn(k);
  $('erW2').disabled = !w2En;
  $('erW2Wrap').style.opacity = w2En ? '1' : '0.45';

  const rEn = RADIUS_KINDS.has(k);
  $('erR').disabled = !rEn;
  $('erRWrap').style.opacity = rEn ? '1' : '0.45';

  const aEn = ANGLE_KINDS.has(k);
  $('erAng').disabled = !aEn;
  $('erAngWrap').style.opacity = aEn ? '1' : '0.45';

  const lEn = LENGTH_KINDS.has(k);
  $('erL').disabled = !lEn;
  $('erLWrap').style.opacity = lEn ? '1' : '0.45';

  const covOn = $('erCov').checked && !k.endsWith('_COV') && !['LADDER', 'CCHAN', 'HARDWARE'].includes(k);
  $('erCov').disabled = k.endsWith('_COV') || ['LADDER', 'CCHAN', 'HARDWARE'].includes(k);
  $('erCovTh').disabled = !covOn;
  $('erCovThWrap').style.opacity = covOn ? '1' : '0.45';
}

function openAddManualRow() {
  STATE.editingRowIdx = -1;
  const defs = getDefs();
  $('editRowTitle').textContent = '➕ Add New Order Item';
  $('erDesc').value = '';
  $('erCad').value = 'ST';
  $('erLine').value = 'Tray';
  $('erW1').value = 300;
  $('erW2').value = 0;
  $('erH').value = 100;
  $('erTH').value = 1.5;
  $('erR').value = defs.R;
  $('erAng').value = 90;
  $('erL').value = defs.L;
  $('erFin').value = defs.Fin === 'ANY' ? 'HDG50' : defs.Fin;
  $('erQty').value = '1 Pcs';
  $('erSn').value = getNextPoSn(STATE.poRows);
  $('erPoSap').value = '';
  $('erCov').checked = false;
  $('erCovTh').value = '';
  $('btnDelEditRow').hidden = true;
  onEditRowCadChange();
  openModal('mdlEditRow');
}

function openEditRow(idx, focusFieldId = null) {
  const r = STATE.poRows[idx];
  if (!r) return;
  STATE.editingRowIdx = idx;
  $('editRowTitle').textContent = `Edit Item #${r.LineNo}${r.PoSn ? ' (SN ' + r.PoSn + ')' : ''}`;
  $('erDesc').value = r.ClientDesc || '';
  $('erCad').value = r.CadType || 'ST';
  $('erLine').value = r.LineType || 'Tray';
  $('erW1').value = r.W1 || 0;
  $('erW2').value = r.W2 || 0;
  $('erH').value = r.H || 0;
  $('erTH').value = r.TH || 0;
  $('erR').value = r.R || 0;
  $('erAng').value = r.Angle || 90;
  $('erL').value = r.L || 0;
  $('erFin').value = r.Finish || 'HDG50';
  $('erQty').value = r.QtyText || '';
  $('erSn').value = r.PoSn || '';
  $('erPoSap').value = r.PoSap || '';
  $('erCov').checked = Boolean(r.WithCover);
  $('erCovTh').value = r.CoverTH || '';
  $('btnDelEditRow').hidden = false;
  onEditRowCadChange();
  openModal('mdlEditRow');
  if (focusFieldId) setTimeout(() => $(focusFieldId)?.focus(), 100);
}

function saveEditedRow() {
  const defs = getDefs();
  const cad = $('erCad').value;
  const line = $('erLine').value;
  const w1 = parseNum($('erW1').value);
  const w2 = isW2KindFn(cad) ? parseNum($('erW2').value) : 0;
  const h = cad.endsWith('_COV') ? 0 : parseNum($('erH').value);
  const th = parseNum($('erTH').value);
  const rad = RADIUS_KINDS.has(cad) ? parseNum($('erR').value) : 0;
  const ang = ANGLE_KINDS.has(cad) ? (parseNum($('erAng').value) || 90) : 90;
  const len = LENGTH_KINDS.has(cad) ? parseNum($('erL').value) : 0;
  const fin = normalizeFinish($('erFin').value) || defs.Fin;
  const qty = $('erQty').value.trim();
  const sn = $('erSn').value.trim();
  const poSap = $('erPoSap').value.trim();
  const cov = $('erCov').checked && !cad.endsWith('_COV') && !['LADDER', 'CCHAN', 'HARDWARE'].includes(cad);
  const cth = parseNum($('erCovTh').value);
  let desc = $('erDesc').value.trim();
  if (!desc) desc = `${fin} ${cad} W${fmtNum(w1)}${w2 > 0 ? '-' + fmtNum(w2) : ''} H${fmtNum(h)} TH${fmtNum(th)}`;

  pushUndoSnapshot('Edit Item');
  if (STATE.editingRowIdx >= 0) {
    const r = STATE.poRows[STATE.editingRowIdx];
    r.ClientDesc = desc; r.CadType = cad; r.LineType = line;
    r.W3 = (cad === 'HT' || cad === 'HT_COV') ? (r.W1 === w1 && r.W3 > 0 ? r.W3 : w1) : 0;
    r.W1 = w1; r.W2 = w2;
    r.H = h; r.TH = th; r.OrigTH = th; r.R = rad; r.Angle = ang; r.L = len;
    r.Finish = fin; r.QtyText = qty; r.PoSn = sn; r.PoSap = poSap;
    r.WithCover = cov; r.OrigWithCover = cov; r.CoverTH = cth; r.OrigCoverTH = cth;
    r._hasExpFin = true; r._hasExpR = rad > 0; r._hasExpL = len > 0;
    if (r.W2 > 0) r.MissingW2 = false;
    matchRowAgainstDb(r, STATE.dbIndex, defs.CovMode, defs.CovTH);
  } else {
    const r = {
      LineNo: STATE.poRows.length + 1, Selected: false, Status: '', ClientDesc: desc, QtyText: qty,
      CadType: cad, LineType: line, W1: w1, W2: w2, W3: (cad === 'HT' || cad === 'HT_COV') ? w1 : 0,
      H: h, TH: th, R: rad, Angle: ang, L: len, WithCover: cov, CoverTH: cth, Finish: fin,
      SapMain: '', SapCover: '', SapScope: '', MatchNote: '', GenOutput: '', GenAction: 'NONE',
      OrigWithCover: cov, OrigCoverTH: cth, OrigTH: th, MissingW2: false,
      PoSn: sn, PoSap: poSap, BaseAuditFlags: '', AuditFlags: '', HasHardBlock: false,
      _hasExpFin: true, _hasExpR: rad > 0, _hasExpL: len > 0
    };
    matchRowAgainstDb(r, STATE.dbIndex, defs.CovMode, defs.CovTH);
    STATE.poRows.push(r);
    if (!STATE.poSourceName) STATE.poSourceName = 'Manual_Order_' + new Date().toISOString().slice(0, 10);
  }
  closeModal('mdlEditRow');
  syncPoDataChanged(false);
  showToast('Saved & re-matched ✓', { onUndo: performUndo });
}

function deleteEditedRow() {
  if (STATE.editingRowIdx < 0) return;
  pushUndoSnapshot('Delete Item');
  STATE.poRows.splice(STATE.editingRowIdx, 1);
  STATE.poRows.forEach((r, i) => { r.LineNo = i + 1; });
  closeModal('mdlEditRow');
  syncPoDataChanged(false);
  showToast('Item deleted', { onUndo: performUndo });
}

function openBulkEditModal() {
  const cnt = STATE.poRows.filter(r => r.Selected).length;
  if (cnt === 0) { showToast('Select at least one item first'); return; }
  $('bulkTitle').textContent = `✏️ Bulk Edit ${cnt} Selected Item(s)`;
  ['bkFin', 'bkLine', 'bkTh', 'bkL', 'bkR', 'bkCov', 'bkCovTh'].forEach(id => { $(id).value = ''; });
  openModal('mdlBulk');
}

function applyBulkEdit() {
  const fin = normalizeFinish($('bkFin').value);
  const line = $('bkLine').value;
  const th = parseNum($('bkTh').value);
  const len = parseNum($('bkL').value);
  const rad = parseNum($('bkR').value);
  const covAct = $('bkCov').value;
  const covTh = parseNum($('bkCovTh').value);
  const defs = getDefs();

  pushUndoSnapshot('Bulk Edit');
  let upd = 0;
  for (const r of STATE.poRows) {
    if (!r.Selected) continue;
    if (fin) { r.Finish = fin; r._hasExpFin = true; }
    if (line && !r.CadType.endsWith('_COV')) r.LineType = line;
    if (th > 0) { r.TH = th; r.OrigTH = th; }
    if (len > 0 && LENGTH_KINDS.has(r.CadType)) { r.L = len; r._hasExpL = true; }
    if (rad > 0 && RADIUS_KINDS.has(r.CadType)) { r.R = rad; r._hasExpR = true; }
    if (covAct === 'ON' && !r.CadType.endsWith('_COV') && !['LADDER', 'CCHAN', 'HARDWARE'].includes(r.CadType)) {
      r.WithCover = true; r.OrigWithCover = true;
    } else if (covAct === 'OFF') {
      r.WithCover = false; r.OrigWithCover = false;
    }
    if (covTh > 0 && r.WithCover) { r.CoverTH = covTh; r.OrigCoverTH = covTh; }
    matchRowAgainstDb(r, STATE.dbIndex, defs.CovMode, defs.CovTH);
    upd++;
  }
  closeModal('mdlBulk');
  syncPoDataChanged(false);
  showToast(`Updated ${upd} item(s) ✓`, { onUndo: performUndo });
}

// ---------------- Export Functions ----------------
function buildExportRowsAoa() {
  const headers = ['#', 'PO SN', 'Status', 'Client Description', 'Qty', 'CAD Type', 'Line', 'W1', 'W2', 'H', 'TH', 'R', 'Angle', '+Cover', 'Finish', 'PO SAP', 'SAP Code', 'SAP Scope', 'Cover SAP', 'Audit Flags', 'DB Match / Notes'];
  const aoa = [headers];
  for (const r of STATE.poRows) {
    aoa.push([
      r.LineNo, r.PoSn || '', statusLabel(r.Status), r.ClientDesc || '', r.QtyText || '',
      r.CadType || '', r.LineType || '', r.W1 || '', r.W2 || '', r.H || '', r.TH || '',
      r.R || '', r.Angle || '', r.WithCover ? `Yes (${fmtNum(r.CoverTH)})` : 'No',
      formatFinishDisplay(r.Finish), r.PoSap || '', r.SapMain || '', r.SapScope || '',
      r.SapCover || '', r.AuditFlags || '', r.MatchNote || ''
    ]);
  }
  return aoa;
}

function getNativeBridge() {
  return (typeof window !== 'undefined' && window.KamaNative && typeof window.KamaNative.isNativeApp === 'function' && window.KamaNative.isNativeApp())
    ? window.KamaNative
    : null;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to encode file.'));
    reader.readAsDataURL(blob);
  });
}

async function shareBlobOrDownload(blob, fname, title) {
  haptic(12);
  const native = getNativeBridge();
  if (native && typeof native.shareBase64File === 'function') {
    try {
      const b64 = await blobToBase64(blob);
      native.shareBase64File(b64, fname, blob.type || 'application/octet-stream', title || fname);
      showToast(`Exported ${fname} ✓`);
      return;
    } catch (err) {
      showToast('Export failed: ' + (err?.message || err));
    }
  }
  try {
    const file = new File([blob], fname, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ title: title || fname, files: [file] });
      showToast('Shared ✓');
      return;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fname;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  showToast(`Saved ${fname} ✓`);
}

async function exportPoXlsx() {
  if (STATE.poRows.length === 0) return;
  setLoading(true, 'Preparing Excel report...');
  try {
    const XLSX = await ensureXlsx();
    const aoa = buildExportRowsAoa();
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 5 }, { wch: 7 }, { wch: 16 }, { wch: 44 }, { wch: 10 }, { wch: 10 }, { wch: 8 },
      { wch: 7 }, { wch: 7 }, { wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 11 },
      { wch: 15 }, { wch: 11 }, { wch: 11 }, { wch: 14 }, { wch: 11 }, { wch: 24 }, { wch: 36 }
    ];
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: aoa[0].length - 1 } }) };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'PO Match Report');
    const fname = `PO_Report_${(STATE.poSourceName || 'Mobile').replace(/[^\w\-]/g, '_')}.xlsx`;
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    await shareBlobOrDownload(blob, fname, 'kama Mobile APP — Excel Report');
  } catch (err) {
    await appAlert('Failed to export Excel:\n' + err.message, 'Export Error');
  } finally {
    setLoading(false);
  }
}

async function exportMissingSapRequest() {
  const missing = STATE.poRows.filter(r => String(r.Status || '').startsWith('GEN'));
  if (missing.length === 0) {
    showToast('All items already have SAP codes ✓');
    return;
  }
  const wantExcel = await appConfirm(
    `Found ${missing.length} item(s) without a SAP code.\n\nChoose "Excel (.xlsx)" to share/save the coding request sheet, or "WhatsApp Text" for a quick chat message.`,
    { title: '🛠️ Missing SAP Code Request', confirmText: '📊 Excel (.xlsx)', cancelText: '💬 WhatsApp Text' }
  );
  if (!wantExcel) {
    const txt = buildMissingSapSummary(STATE.poRows, STATE.poSourceName);
    const native = getNativeBridge();
    if (native && typeof native.shareText === 'function') {
      native.shareText(txt, 'SAP Master Data Request');
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: 'SAP Master Data Request', text: txt });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    await copyText(txt, `Copied ${missing.length} missing SAP item(s) ✓`);
    return;
  }
  setLoading(true, 'Building Missing SAP Excel...');
  try {
    const XLSX = await ensureXlsx();
    const headers = ['#', 'PO SN', 'Status', 'CAD Type', 'Line', 'W1', 'W2', 'H', 'TH', 'R', 'L', '+Cover', 'Finish', 'Qty', 'Suggested SAP Name (40-char)', 'Len', 'Client Description'];
    const aoa = [headers];
    for (const r of missing) {
      const est = estimateRowMetrics(r);
      aoa.push([
        r.LineNo, r.PoSn || '', statusLabel(r.Status), r.CadType || '', r.LineType || '',
        r.W1 || '', r.W2 || '', r.H || '', r.TH || '', r.R || '', r.L || '',
        r.WithCover ? `Yes (${fmtNum(r.CoverTH)})` : 'No',
        formatFinishDisplay(r.Finish), r.QtyText || '',
        est ? est.sapName : '', est ? est.sapLen : '', r.ClientDesc || ''
      ]);
    }
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 5 }, { wch: 7 }, { wch: 14 }, { wch: 10 }, { wch: 8 }, { wch: 6 }, { wch: 6 }, { wch: 6 },
      { wch: 6 }, { wch: 6 }, { wch: 7 }, { wch: 10 }, { wch: 13 }, { wch: 9 }, { wch: 42 }, { wch: 5 }, { wch: 40 }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Missing SAP Codes');
    const fname = `Missing_SAP_${(STATE.poSourceName || 'Mobile').replace(/[^\w\-]/g, '_')}.xlsx`;
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    await shareBlobOrDownload(blob, fname, 'Missing SAP Codes Request');
  } catch (err) {
    await appAlert('Failed to export:\n' + err.message, 'Export Error');
  } finally {
    setLoading(false);
  }
}

async function exportPoCsv() {
  if (STATE.poRows.length === 0) return;
  const aoa = buildExportRowsAoa();
  const csv = '\uFEFF' + aoa.map(row => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const fname = `PO_Report_${(STATE.poSourceName || 'Mobile').replace(/[^\w\-]/g, '_')}.csv`;
  await shareBlobOrDownload(blob, fname, 'kama Mobile APP — CSV Report');
}


async function copyAllMatchedSapCodes() {
  const codes = [...new Set(
    STATE.poRows
      .filter(r => r.Status === 'EXACT MATCH' || r.Status === 'BODY+COV MATCH')
      .flatMap(r => [r.SapMain, r.SapCover])
      .filter(Boolean)
  )];
  if (codes.length === 0) {
    showToast('No matched SAP codes to copy');
    return;
  }
  await copyText(codes.join('\n'), `Copied ${codes.length} SAP code(s) ✓`);
}

async function shareWhatsAppSummary() {
  if (STATE.poRows.length === 0) return;
  const txt = buildWhatsAppSummary(STATE.poRows, STATE.poSourceName);
  const native = getNativeBridge();
  if (native && typeof native.shareText === 'function') {
    native.shareText(txt, 'kama Mobile APP - SAP Summary');
    return;
  }
  if (navigator.share) {
    try {
      await navigator.share({ title: 'kama Mobile APP - SAP Summary', text: txt });
      return;
    } catch {}
  }
  await copyText(txt, 'WhatsApp summary copied — paste in chat ✓');
}

// ---------------- Smart Order History Modal (100 items, Search, Status, Notes, Cloud Sync) ----------------
const HIST_STATUS_BADGE = {
  draft: 'b-info',
  sent: 'b-warn',
  approved: 'b-ok',
  rejected: 'b-bad'
};

async function renderHistoryList() {
  const list = await getOrderHistory();
  const box = $('histList');
  if (!box) return;
  const q = ($('histSearch') ? $('histSearch').value : '').trim().toLowerCase();
  const stFlt = STATE.histFilterStatus || 'ALL';
  const filtered = list.filter(it => {
    const st = it.status || 'draft';
    if (stFlt !== 'ALL' && st !== stFlt) return false;
    if (q) {
      const hay = `${it.name || ''} ${it.notes || ''} ${st}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  if (filtered.length === 0) {
    box.innerHTML = `<div class="empty-state" style="padding:18px;">${escHtml(t('noItemsHist'))}</div>`;
    return;
  }
  box.innerHTML = filtered.map(it => {
    const st = it.status || 'draft';
    const dt = (it.updatedAt || it.savedAt) ? new Date(it.updatedAt || it.savedAt).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '';
    const syncIcon = it.synced ? '☁️' : '📱';
    return `<div class="hist-item">
      <div class="hist-top">
        <span class="hist-name">${syncIcon} ${escHtml(it.name)}</span>
        <span class="muted">${escHtml(dt)}</span>
      </div>
      <div class="po-specs" style="margin:0; align-items:center;">
        <span class="spec-tag">${it.total} items</span>
        <span class="spec-tag sap">Matched: ${it.matched}</span>
        <span class="spec-tag type">Missing: ${it.missing}</span>
        <span class="badge ${HIST_STATUS_BADGE[st] || 'b-info'}">${escHtml(st.toUpperCase())}</span>
      </div>
      ${it.notes ? `<div class="hist-notes">${escHtml(it.notes)}</div>` : ''}
      <div class="btn-row" style="align-items:center;">
        <select class="hist-st-sel" data-action="hist-status" data-id="${escHtml(it.id)}" aria-label="Order status">
          <option value="draft" ${st === 'draft' ? 'selected' : ''}>Draft</option>
          <option value="sent" ${st === 'sent' ? 'selected' : ''}>Sent</option>
          <option value="approved" ${st === 'approved' ? 'selected' : ''}>Approved</option>
          <option value="rejected" ${st === 'rejected' ? 'selected' : ''}>Rejected</option>
        </select>
        <button type="button" class="btn btn-xs btn-sky" data-action="hist-load" data-id="${escHtml(it.id)}">📂 Open</button>
        <button type="button" class="btn btn-xs" data-action="hist-edit" data-id="${escHtml(it.id)}">✏️ Edit</button>
        <button type="button" class="btn btn-xs btn-red" data-action="hist-del" data-id="${escHtml(it.id)}">🗑️</button>
      </div>
    </div>`;
  }).join('');
}

async function openHistoryModal() {
  document.querySelectorAll('#histStatusChips [data-hist-st]').forEach(c => {
    c.classList.toggle('active', c.dataset.histSt === (STATE.histFilterStatus || 'ALL'));
  });
  await renderHistoryList();
  openModal('mdlHistory');
}

async function syncOrdersWithCloud(quiet = false) {
  if (!STATE.activeUserUid || !navigator.onLine) {
    if (!quiet) showToast('Connect to internet to sync cloud orders.');
    return;
  }
  try {
    const localList = await getOrderHistory();
    const cloudList = await fetchCloudOrders();
    const map = new Map();
    for (const c of cloudList) map.set(c.id, c);
    const toPush = [];
    for (const l of localList) {
      const existing = map.get(l.id);
      if (!existing) {
        map.set(l.id, l);
        toPush.push(l);
      } else {
        const lTs = Date.parse(l.updatedAt || l.savedAt || 0) || 0;
        const cTs = Date.parse(existing.updatedAt || existing.savedAt || 0) || 0;
        if (lTs > cTs) {
          map.set(l.id, l);
          toPush.push(l);
        }
      }
    }
    let pushed = 0;
    for (const item of toPush.slice(0, 20)) {
      try {
        await syncOrderToCloud(item);
        map.set(item.id, { ...item, synced: true });
        pushed++;
      } catch {}
    }
    await replaceOrderHistory([...map.values()]);
    if (!quiet) showToast(`Cloud synced ✓ (${map.size} order(s), ${pushed} uploaded)`);
    if ($('mdlHistory')?.classList.contains('open')) await renderHistoryList();
  } catch (err) {
    if (!quiet) showToast(formatFirebaseError(err));
  }
}

async function autoArchiveCurrentOrder() {
  if (STATE.poRows.length > 0 && STATE.activeUserUid) {
    try {
      const { entry } = await saveOrderToHistory(STATE.poSourceName, STATE.poRows);
      if (entry && navigator.onLine) {
        syncOrderToCloud(entry).then(() => updateOrderHistoryMeta(entry.id, { synced: true })).catch(() => {});
      }
    } catch {}
  }
}

// ---------------- Technical Submittal Sheet (Printable PDF, Zero Pricing) ----------------
function printTechnicalSubmittal() {
  const area = $('printSubmittalArea');
  if (!area || STATE.poRows.length === 0) return;
  const p = estimateOrderPacking(STATE.poRows);
  const dt = new Date().toLocaleDateString('en-GB');
  const title = STATE.poSourceName || 'KAMA_Cable_Tray_Submittal';
  const rowsHtml = STATE.poRows.map((r, i) => {
    const m = estimateRowMetrics(r);
    const dims = [
      `W${fmtNum(r.W1)}${r.W2 > 0 ? '-' + fmtNum(r.W2) : ''}`,
      r.H > 0 ? `H${fmtNum(r.H)}` : '',
      r.TH > 0 ? `TH${fmtNum(r.TH)}` : '',
      r.R > 0 ? `R${fmtNum(r.R)}` : '',
      r.L > 0 ? `L${fmtNum(r.L)}` : ''
    ].filter(Boolean).join(' ');
    const sap = [r.SapMain, r.SapCover ? `Cov:${r.SapCover}` : ''].filter(Boolean).join(' + ') || '—';
    return `<tr>
      <td>${escHtml(r.PoSn || (i + 1))}</td>
      <td>${escHtml(r.CadType || '—')} (${escHtml(r.LineType || 'TRAY')})</td>
      <td>${escHtml(dims)}</td>
      <td>${escHtml(formatFinishDisplay(r.Finish))}</td>
      <td>${r.WithCover ? `Yes (${fmtNum(r.CoverTH)}mm)` : 'No'}</td>
      <td>${escHtml(r.QtyText || '1')}</td>
      <td>${m ? m.totalWtKg.toFixed(1) : '—'}</td>
      <td style="font-family:monospace;">${escHtml(sap)}</td>
    </tr>`;
  }).join('');

  area.innerHTML = `<div class="submittal-doc">
    <div class="submittal-hdr">
      <div class="submittal-brand">
        <img src="./logo.png" alt="KAMA" width="44" height="44" style="border-radius:6px;">
        <div>
          <div style="font-size:18px; font-weight:900;">KAMA Manufacturing — Construction Sector</div>
          <div style="font-size:12px; color:#475569;">Technical Submittal &amp; Specification Sheet (No Commercial Pricing)</div>
        </div>
      </div>
      <div style="text-align:right; font-size:11px; color:#334155;">
        <div><b>Date:</b> ${escHtml(dt)}</div>
        <div><b>App:</b> ${escHtml(APP_VERSION)}</div>
      </div>
    </div>
    <div class="submittal-meta">
      <div><b>Project / Reference:</b> ${escHtml(title)}</div>
      <div><b>Total Line Items:</b> ${STATE.poRows.length} (${p.totalPcs} pcs approx.)</div>
      <div><b>Est. Body Weight:</b> ${p.bodyWtKg.toFixed(1)} kg</div>
      <div><b>Est. Cover Weight:</b> ${p.coverWtKg.toFixed(1)} kg</div>
      <div><b>Est. Total Weight:</b> ${p.totalWtKg.toFixed(1)} kg (${p.totalTons.toFixed(2)} ton)</div>
      <div><b>Prepared By:</b> ${escHtml(STATE.userEmail || 'Technical Team')}</div>
    </div>
    ${(() => {
      const seenTypes = new Set();
      const samples = [];
      for (const r of STATE.poRows) {
        const k = String(r.CadType || '').toUpperCase();
        if (!k || k === 'HARDWARE' || k === 'OTHER' || seenTypes.has(k)) continue;
        seenTypes.add(k);
        samples.push(r);
        if (samples.length >= 6) break;
      }
      if (!samples.length) return '';
      return '<div class="submittal-diagrams">' + samples.map(r =>
        `<div class="submittal-diag-card">${buildCadSvg(r, { print: true, width: 220, height: 112 })}<div class="submittal-diag-cap">${escHtml(r.CadType)} W${fmtNum(r.W1)}${r.W2 > 0 ? '-' + fmtNum(r.W2) : ''} H${fmtNum(r.H)}</div></div>`
      ).join('') + '</div>';
    })()}
    <table class="submittal-tbl">
      <thead>
        <tr><th>SN</th><th>Type</th><th>Dimensions (mm)</th><th>Finish</th><th>Cover</th><th>Qty</th><th>Est. kg</th><th>SAP Code</th></tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div style="font-size:10px; color:#475569;">
      Note: Weights and cover allowances are engineering estimates based on standard KAMA sheet-metal profiles. No commercial pricing is included.
    </div>
    <div class="submittal-sigs">
      <div class="submittal-sig-box">Prepared By (Engineering)</div>
      <div class="submittal-sig-box">Reviewed By (Sales / Spec)</div>
      <div class="submittal-sig-box">Approved By (Consultant / Client)</div>
    </div>
  </div>`;
  area.hidden = false;
  document.body.classList.add('printing-submittal');
  const cleanup = () => {
    document.body.classList.remove('printing-submittal');
    area.hidden = true;
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  setTimeout(() => {
    const native = getNativeBridge();
    if (native && typeof native.printPage === 'function') {
      native.printPage();
      setTimeout(cleanup, 4000);
    } else {
      window.print();
      setTimeout(cleanup, 1200);
    }
  }, 100);
}

// ---------------- Edit History Modal (Replaces window.prompt) ----------------
async function openEditHistoryModal(id) {
  const list = await getOrderHistory();
  const found = list.find(x => x.id === id);
  if (!found) return;
  $('ehOrderId').value = found.id;
  $('ehName').value = found.name || '';
  $('ehNotes').value = found.notes || '';
  openModal('mdlEditHist');
  setTimeout(() => $('ehName').focus(), 40);
}

// ---------------- Per-User Order Templates / Favorites ----------------
async function renderTemplatesList() {
  const listEl = $('tplList');
  if (!listEl) return;
  const list = await getOrderTemplates();
  if (list.length === 0) {
    listEl.innerHTML = `<div class="muted" style="text-align:center; padding:14px;">${escHtml(t('tplEmpty', 'No saved templates yet.'))}</div>`;
    return;
  }
  const isAr = getLang() === 'ar';
  listEl.innerHTML = list.map(tpl => {
    const dt = tpl.updatedAt ? new Date(tpl.updatedAt).toLocaleDateString(isAr ? 'ar-EG' : 'en-GB') : '';
    return `<div class="tpl-row">
      <div class="tpl-head">
        <span>⭐ ${escHtml(tpl.name)}</span>
        <span class="badge b-info">${Array.isArray(tpl.rows) ? tpl.rows.length : (tpl.count || 0)} ${isAr ? 'بند' : 'items'}</span>
      </div>
      <div class="tpl-meta">${escHtml(dt)}${tpl.notes ? ' • ' + escHtml(tpl.notes) : ''}</div>
      <div class="tpl-actions">
        <button type="button" class="btn btn-xs btn-sky" data-action="tpl-load" data-id="${escHtml(tpl.id)}">${isAr ? '📂 استخدام' : '📂 Load'}</button>
        <button type="button" class="btn btn-xs btn-red" data-action="tpl-del" data-id="${escHtml(tpl.id)}">🗑️</button>
      </div>
    </div>`;
  }).join('');
}

async function openTemplatesModal() {
  if ($('tplName')) $('tplName').value = STATE.poSourceName || '';
  if ($('tplNotes')) $('tplNotes').value = '';
  await renderTemplatesList();
  openModal('mdlTemplates');
}

async function syncTemplatesFromCloud() {
  if (!navigator.onLine || !STATE.activeUserUid) return;
  try {
    const cloud = await fetchCloudTemplates();
    if (Array.isArray(cloud) && cloud.length > 0) {
      const local = await getOrderTemplates();
      const map = new Map();
      for (const it of [...cloud, ...local]) {
        if (!it || !it.id) continue;
        const prev = map.get(it.id);
        if (!prev || String(it.updatedAt || '') > String(prev.updatedAt || '')) map.set(it.id, it);
      }
      await replaceOrderTemplates([...map.values()]);
    }
  } catch {}
}

// ---------------- Admin Usage Insights & Audit Log ----------------
async function logAdminActionSafely(action, summary) {
  const entry = {
    action: String(action || 'UPDATE'),
    summary: String(summary || ''),
    byEmail: STATE.userEmail || 'admin',
    createdAt: new Date().toISOString()
  };
  await appendLocalAdminLog(entry).catch(() => {});
  if (navigator.onLine && STATE.userIsAdmin) {
    try {
      await logAdminAction(action, summary);
    } catch {}
  }
  if ($('tab-admin')?.classList.contains('active')) {
    loadAdminAuditLog().catch(() => {});
  }
}

async function renderAdminInsights() {
  const grid = $('adminInsightsGrid');
  const bars = $('adminTopSpecs');
  if (!grid || !bars) return;
  const [hist, tpls] = await Promise.all([getOrderHistory(), getOrderTemplates()]);
  const st = computeUsageStats(STATE.poRows, hist, tpls);
  const users = STATE.registeredUsers || [];
  const activeUsers = users.filter(u => !u.blocked).length;
  const blockedUsers = users.filter(u => u.blocked).length;
  const recUsers = users.filter(u => String(u.recoveryEmail || '').trim()).length;
  const isAr = getLang() === 'ar';

  grid.innerHTML = `
    <div class="insight-tile ok"><div class="k">${isAr ? 'مستخدمون نشطون' : 'Active Users'}</div><div class="v">${activeUsers}</div></div>
    <div class="insight-tile"><div class="k">${isAr ? 'محظورون / استرداد' : 'Blocked / Rec.'}</div><div class="v">${blockedUsers}/${recUsers}</div></div>
    <div class="insight-tile ok"><div class="k">${isAr ? 'نسبة مطابقة SAP*' : 'SAP Match Rate*'}</div><div class="v">${st.matchRatePct}%</div></div>
    <div class="insight-tile miss"><div class="k">${isAr ? 'طلبات / قوالب*' : 'Orders / Tpls*'}</div><div class="v">${st.savedOrders}/${st.templatesCount}</div></div>
  `;

  const chips = arr => arr.length
    ? arr.map(x => `<span class="insight-chip">${escHtml(x.label)} <b>${x.count}</b></span>`).join('')
    : `<span class="muted">—</span>`;
  bars.innerHTML = `
    <div class="insight-bar-lbl">${isAr ? 'الأكثر استخداماً (الأنواع):' : 'Top CAD Types*:'}</div>
    <div class="insight-chips">${chips(st.topTypes)}</div>
    <div class="insight-bar-lbl">${isAr ? 'التشطيبات الأكثر طلباً:' : 'Top Finishes*:'}</div>
    <div class="insight-chips">${chips(st.topFinishes)}</div>
    <div class="insight-bar-lbl">${isAr ? 'المقاسات (العرض):' : 'Top Widths*:'}</div>
    <div class="insight-chips">${chips(st.topWidths)}</div>
    <div class="muted" style="font-size:10.5px; margin-top:4px;">${isAr ? '* إحصائيات الطلبات تخص حسابك فقط حفاظاً على خصوصية باقي الموظفين.' : '* Order stats reflect your own account only to protect user privacy.'}</div>
  `;
}

async function loadAdminAuditLog() {
  const el = $('adminAuditList');
  if (!el) return;
  const isAr = getLang() === 'ar';
  let logs = [];
  let sourceNote = '';
  if (navigator.onLine && STATE.userIsAdmin) {
    try {
      logs = await fetchAdminAuditLogs(30);
    } catch {
      logs = await getLocalAdminLogs();
      sourceNote = isAr
        ? 'يُعرض السجل المحلي فقط (حدّث قواعد Firestore لتفعيل السجل السحابي بين الأجهزة).'
        : 'Showing local device log (publish updated Firestore rules for cross-device Admin Audit Log).';
    }
  } else {
    logs = await getLocalAdminLogs();
  }
  if (!logs.length) {
    el.innerHTML = `<div class="muted" style="padding:6px 0;">${isAr ? 'لا يوجد نشاط مسجل بعد.' : 'No admin activity recorded yet.'}${sourceNote ? '<br><small>' + escHtml(sourceNote) + '</small>' : ''}</div>`;
    return;
  }
  el.innerHTML = (sourceNote ? `<div class="muted" style="font-size:11px; margin-bottom:6px;">${escHtml(sourceNote)}</div>` : '') +
    logs.map(l => {
      const dt = l.createdAt ? new Date(l.createdAt).toLocaleString(isAr ? 'ar-EG' : 'en-GB') : '';
      return `<div class="audit-log-row">
        <div class="audit-log-head">
          <span class="badge b-info">${escHtml(l.action || 'EVENT')}</span>
          <span class="muted" style="font-size:10.5px;">${escHtml(dt)}</span>
        </div>
        <div class="audit-log-sub"><b>${escHtml(l.byEmail || 'admin')}</b> — ${escHtml(l.summary || '')}</div>
      </div>`;
    }).join('');
}

// ---------------- Centralized Company SAP Database Sync ----------------
async function resolveLatestCloudDbMeta() {
  const [mRes, rRes] = await Promise.allSettled([
    fetchCompanyDatabaseMeta(),
    fetchCompanyRawDbMeta()
  ]);
  const jsonMeta = (mRes.status === 'fulfilled' && mRes.value && mRes.value.count) ? mRes.value : null;
  const rawMeta = (rRes.status === 'fulfilled' && rRes.value && Number(rRes.value.chunkCount) > 0) ? rRes.value : null;
  const jsonVer = jsonMeta ? Number(jsonMeta.version || 0) : 0;
  const rawVer = rawMeta ? Number(rawMeta.version || 0) : 0;
  if (rawMeta && rawVer >= jsonVer) {
    return { source: 'raw', meta: rawMeta, version: rawVer };
  }
  if (jsonMeta) {
    return { source: 'json', meta: jsonMeta, version: jsonVer };
  }
  return null;
}

async function checkCompanyDbUpdates() {
  if (!navigator.onLine || !STATE.activeUserUid) return;
  try {
    const latest = await resolveLatestCloudDbMeta();
    STATE.companyDbMeta = latest ? latest.meta : null;
    STATE.companyDbSource = latest ? latest.source : '';
    const banner = $('dbUpdateBanner');
    const lblAdmin = $('lblAdminDbStatus');
    const topDbChip = $('btnTopDb');
    if (latest) {
      const { source, meta, version } = latest;
      const dt = meta.updatedAt ? new Date(meta.updatedAt).toLocaleDateString('en-GB') : '';
      const srcLabel = source === 'raw'
        ? `OneDrive (${dt})`
        : `${meta.count} (${dt})`;
      if (lblAdmin) lblAdmin.textContent = `Cloud: ${srcLabel}`;
      const localVer = Number(await idbGet('db_cloud_ver').catch(() => 0)) || 0;
      const hasNew = version > localVer;
      if (hasNew) {
        if (STATE.dbItems.length === 0 || STATE.prefs.autoSyncDb !== false) {
          await pullCompanyDatabase(true, STATE.dbItems.length > 0);
          return;
        }
        const desc = source === 'raw' ? `OneDrive Excel (${dt})` : `${meta.count} items (${dt})`;
        if (banner) {
          $('lblDbUpdateMsg').textContent = `☁️ New Company DB ready: ${desc}`;
          banner.hidden = false;
        }
        if (topDbChip) {
          topDbChip.classList.add('has-update');
          topDbChip.title = `New Company DB ready: ${desc} — tap to open Database`;
        }
        showToast(`☁️ New Company SAP DB ready (${desc}) — open Database to update`);
      } else {
        if (banner) banner.hidden = true;
        if (topDbChip) {
          topDbChip.classList.remove('has-update');
          topDbChip.title = '';
        }
      }
    } else {
      if (lblAdmin) lblAdmin.textContent = 'Not published yet';
      if (topDbChip) topDbChip.classList.remove('has-update');
    }
  } catch {}
}

async function pullCompanyDatabase(silent = false, isAutoUpdate = false) {
  if (!navigator.onLine) {
    if (!silent) showToast('Offline — connect to internet first.');
    return;
  }
  if (!silent) setLoading(true, 'Downloading Company SAP Database...', 'Connecting...');
  try {
    const latest = await resolveLatestCloudDbMeta();
    if (!latest) throw new Error('No published company database found yet.');
    let items = [];
    let fileName = 'Company_DB.xlsx';
    let stats = null;
    let ver = latest.version || Date.now();
    const isOneDrive = latest.source === 'raw';

    if (isOneDrive) {
      const { meta, bytes } = await downloadCompanyRawXlsx(latest.meta, msg => {
        if (!silent && $('loadingSub')) $('loadingSub').textContent = msg;
      });
      if (!silent && $('loadingSub')) $('loadingSub').textContent = 'Parsing Excel workbook...';
      const XLSX = await ensureXlsx();
      const wb = XLSX.read(bytes, { type: 'array' });
      const parsed = parseDatabaseWorkbookWithStats(wb, XLSX.utils);
      if (!parsed.items || parsed.items.length === 0) {
        throw new Error('OneDrive Excel file contains no valid SAP items.');
      }
      items = parsed.items;
      stats = parsed.stats || null;
      fileName = meta.fileName || 'OneDrive_DataBase.xlsx';
      ver = Number(meta.version || Date.now());
    } else {
      const res = await downloadCompanyDatabase(msg => {
        if (!silent && $('loadingSub')) $('loadingSub').textContent = msg;
      });
      items = res.items;
      fileName = res.meta.fileName || 'Company_DB.xlsx';
      stats = res.meta.stats || null;
      ver = Number(res.meta.version || Date.now());
    }

    STATE.dbItems = items;
    STATE.dbFileName = fileName;
    STATE.dbStats = stats;
    rebuildDbIndexAndEnsureHay();
    await idbSet('db_items', items);
    await idbSet('db_name', STATE.dbFileName);
    await idbSet('db_stats', STATE.dbStats);
    await idbSet('db_cloud_ver', ver);
    if ($('dbUpdateBanner')) $('dbUpdateBanner').hidden = true;
    if ($('btnTopDb')) {
      $('btnTopDb').classList.remove('has-update');
      $('btnTopDb').title = '';
    }
    if (isOneDrive && $('lblAdminDbStatus')) {
      const dt = latest.meta.updatedAt ? new Date(latest.meta.updatedAt).toLocaleDateString('en-GB') : '';
      $('lblAdminDbStatus').textContent = `Cloud: ${items.length} • OneDrive (${dt})`;
    }
    updateTopDbBadge();
    resetDbFilters();
    if (STATE.poRows.length > 0) rematchAll(false);
    haptic(15);
    const fromTxt = isOneDrive ? 'OneDrive' : 'Company Cloud';
    showToast(isAutoUpdate ? `🔄 SAP DB auto-updated from ${fromTxt}: ${items.length} items ✓` : `Synced ${items.length} SAP items from ${fromTxt} ✓`);
  } catch (err) {
    if (!silent) {
      await appAlert('Could not download company database:\n' + formatFirebaseError(err), 'Cloud DB Sync');
    }
  } finally {
    if (!silent) setLoading(false);
  }
}

async function loadOneDriveAdminStatus() {
  const lbl = $('lblOneDriveStatus');
  const badge = $('lblOneDriveBadge');
  if (!lbl || !STATE.userIsAdmin || !navigator.onLine) return;
  const setBadge = (cls, txt) => {
    if (!badge) return;
    if (!txt) { badge.hidden = true; return; }
    badge.hidden = false;
    badge.className = 'od-badge ' + cls;
    badge.textContent = txt;
  };
  try {
    const st = await getOneDriveSyncStatus();
    if (!st.configured) {
      setBadge('', '');
      lbl.textContent = getLang() === 'ar'
        ? 'غير مربوط بعد — الصق رابط مشاركة الملف (Anyone with the link can view).'
        : 'Not linked yet — paste a sharing link ("Anyone with the link can view").';
      return;
    }
    const lastSync = st.lastSync ? new Date(st.lastSync).toLocaleString('en-GB') : '—';
    const trig = st.autoTriggerActive ? '⏱️ Auto 15m ON' : '⚠️ Run setupAutoSyncTrigger once in Apps Script';
    const err = st.lastError ? `\n⚠️ ${st.lastError}` : '';
    if (st.lastError) setBadge('err', '⚠️ Error');
    else if (!st.autoTriggerActive) setBadge('warn', '⚠️ Manual');
    else setBadge('ok', '⏱️ 15m ON');
    lbl.textContent = `Linked: ${st.lastFile || st.urlPreview} • Last sync: ${lastSync} • ${trig}${err}`;
  } catch {
    setBadge('warn', '⚠️ v1.1+');
    lbl.textContent = getLang() === 'ar'
      ? 'حدّث كود Google Apps Script إلى أحدث نسخة لتفعيل المزامنة التلقائية من OneDrive.'
      : 'Update Google Apps Script to the latest version to enable OneDrive auto-sync.';
  }
}

async function publishLocalDatabaseToCompany() {
  if (STATE.dbItems.length === 0) {
    showToast('Load Data Base.xlsx in Database tab first.');
    return;
  }
  const ok = await appConfirm(
    `Publish ${STATE.dbItems.length} SAP items ("${STATE.dbFileName || 'Data Base.xlsx'}") to all company employees?`,
    { title: '☁️ Publish Company DB', confirmText: 'Publish Now', cancelText: 'Cancel' }
  );
  if (!ok) return;
  setLoading(true, 'Publishing Company Database...', 'Preparing chunks...');
  try {
    const meta = await publishCompanyDatabase(STATE.dbItems, STATE.dbFileName, STATE.dbStats, msg => {
      if ($('loadingSub')) $('loadingSub').textContent = msg;
    });
    await idbSet('db_cloud_ver', Number(meta.version || Date.now()));
    if ($('lblAdminDbStatus')) $('lblAdminDbStatus').textContent = `Cloud: ${meta.count} (Just now)`;
    if ($('dbUpdateBanner')) $('dbUpdateBanner').hidden = true;
    if ($('btnTopDb')) {
      $('btnTopDb').classList.remove('has-update');
      $('btnTopDb').title = '';
    }
    haptic(20);
    logAdminActionSafely('PUBLISH_DB', `Published ${meta.count} SAP items (${meta.fileName})`).catch(() => {});
    showToast(`Published ${meta.count} items to all users ✓`);
  } catch (err) {
    await appAlert('Publish failed:\n' + formatFirebaseError(err), 'Publish Error');
  } finally {
    setLoading(false);
  }
}

// ---------------- Web Share Target Inbox (Android WhatsApp -> App) ----------------
async function checkSharedInboxFile() {
  if (!('caches' in window)) return;
  try {
    const inbox = await caches.open('kama-share-inbox');
    const resp = await inbox.match('./__shared_file__');
    if (!resp) return;
    const rawName = decodeURIComponent(resp.headers.get('X-File-Name') || 'shared_file');
    const mime = resp.headers.get('Content-Type') || 'application/octet-stream';
    const blob = await resp.blob();
    await inbox.delete('./__shared_file__');
    const file = new File([blob], rawName, { type: mime });
    switchTab('po');
    if (/\.(xlsx|xls|csv)$/i.test(rawName)) {
      await handlePoExcelUpload({ target: { files: [file], value: '' } });
    } else {
      await handlePoPdfUpload({ target: { files: [file], value: '' } });
    }
    if (history.replaceState) {
      const cleanUrl = window.location.pathname + window.location.hash;
      history.replaceState({}, '', cleanUrl);
    }
  } catch {}
}

window.__kamaReceiveSharedFile = async (rawName, mime, b64) => {
  try {
    const cleanName = String(rawName || 'shared_file');
    const cleanMime = String(mime || 'application/octet-stream');
    const bin = atob(String(b64 || ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], cleanName, { type: cleanMime });
    switchTab('po');
    if (/\.(xlsx|xls|csv)$/i.test(cleanName) || /excel|spreadsheet|csv/i.test(cleanMime)) {
      await handlePoExcelUpload({ target: { files: [file], value: '' } });
    } else {
      await handlePoPdfUpload({ target: { files: [file], value: '' } });
    }
  } catch (err) {
    showToast('Shared file error: ' + (err?.message || err));
  }
};

// ---------------- File Upload Handlers ----------------
async function handleDbUpload(e) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  setLoading(true, 'Reading SAP Database...', f.name);
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 15)));
  try {
    const XLSX = await ensureXlsx();
    const buf = await f.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const { items, stats } = parseDatabaseWorkbookWithStats(wb, XLSX.utils);
    if (items.length === 0) {
      throw new Error('No valid SAP items found in this file.');
    }
    STATE.dbItems = items;
    STATE.dbFileName = f.name;
    STATE.dbStats = stats;
    rebuildDbIndexAndEnsureHay();
    await idbSet('db_items', items);
    await idbSet('db_name', f.name);
    await idbSet('db_stats', stats);
    updateTopDbBadge();
    resetDbFilters();
    if (STATE.poRows.length > 0) rematchAll(false);
    const note = stats.duplicates > 0 ? ` (${stats.duplicates} duplicates skipped)` : '';
    showToast(`Saved ${items.length} SAP items offline${note} ✓`);
  } catch (err) {
    await appAlert('Error reading database:\n' + err.message, 'Load Failed');
  } finally {
    setLoading(false);
  }
}

async function handlePoExcelUpload(e) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  setLoading(true, 'Reading spreadsheet...', f.name);
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 15)));
  try {
    const XLSX = await ensureXlsx();
    let wb;
    if (/\.csv$/i.test(f.name)) {
      const txt = await f.text();
      wb = XLSX.read(txt.replace(/^\uFEFF/, ''), { type: 'string' });
    } else {
      const buf = await f.arrayBuffer();
      wb = XLSX.read(buf, { type: 'array' });
    }
    const nonEmptySheets = wb.SheetNames.map(name => {
      const ws = wb.Sheets[name];
      const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
      let score = 0;
      for (let i = 0; i < Math.min(25, aoa.length); i++) {
        const hdr = tryDetectOrderHeader(aoa[i]);
        if (hdr && hdr.Hits > score) score = hdr.Hits;
      }
      return { name, ws, aoa, rows: aoa.filter(r => r.some(c => String(c ?? '').trim())).length, score };
    }).filter(s => s.rows > 0);

    if (nonEmptySheets.length === 0) throw new Error('The file contains no data.');
    let chosen = nonEmptySheets[0];
    if (nonEmptySheets.length > 1) {
      let bestIdx = 0;
      nonEmptySheets.forEach((s, i) => { if (s.score > nonEmptySheets[bestIdx].score) bestIdx = i; });
      setLoading(false);
      const pickedName = await showSheetPicker(nonEmptySheets, bestIdx);
      if (!pickedName) return;
      chosen = nonEmptySheets.find(s => s.name === pickedName) || chosen;
      setLoading(true, 'Parsing & matching items...', chosen.name);
      await new Promise(r => requestAnimationFrame(() => setTimeout(r, 15)));
    }

    const aoaMerged = expandSheetMerges(chosen.ws, chosen.aoa);
    const parsed = parseTableRows(aoaMerged, getDefs(), STATE.dbIndex);
    if (parsed.length === 0) throw new Error('No order items found');
    await autoArchiveCurrentOrder();
    pushUndoSnapshot('Load Excel File');
    STATE.poSourceName = f.name.replace(/\.[^.]+$/, '') + (nonEmptySheets.length > 1 ? ` [${chosen.name}]` : '');
    STATE.poFilter = 'ALL';
    STATE.poRows = parsed;
    syncPoDataChanged(true);
    showToast(`Parsed ${STATE.poRows.length} item(s) ✓`);
  } catch (err) {
    showToast('Could not parse file — use Paste / Text or Add Item');
  } finally {
    setLoading(false);
  }
}

function tagLowConfidenceOcrRows(rows, lowConfLines, avgConfidence) {
  if (!Array.isArray(rows) || rows.length === 0) return 0;
  let flagged = 0;
  const lowSet = (lowConfLines || []).map(x => String(x.text || '').toLowerCase().trim()).filter(t => t.length >= 4);
  for (const r of rows) {
    const descL = String(r.ClientDesc || '').toLowerCase();
    const isLineLow = lowSet.some(lt => descL.includes(lt) || lt.includes(descL.slice(0, 12)));
    const isDocLow = typeof avgConfidence === 'number' && avgConfidence < 72;
    if (isLineLow || isDocLow) {
      const existing = r.AuditFlags ? String(r.AuditFlags).split('|').map(x => x.trim()).filter(Boolean) : [];
      if (!existing.some(f => f.includes('OCR'))) {
        const pct = typeof avgConfidence === 'number' ? ` (${avgConfidence}%)` : '';
        existing.push(`CHECK: OCR${pct}`);
        r.AuditFlags = existing.join(' | ');
        r.BaseAuditFlags = r.AuditFlags;
        flagged++;
      }
    }
  }
  return flagged;
}

async function handlePoPdfUpload(e) {
  const files = Array.from(e.target.files || []);
  e.target.value = '';
  if (files.length === 0) return;

  const defs = getDefs();
  const combinedRows = [];
  const allFallbackText = [];
  const allMissedPages = [];
  const confList = [];
  let totalFlagged = 0;
  let anyOcr = false;

  const isMulti = files.length > 1;
  const firstBase = files[0].name.replace(/\.[^.]+$/, '');
  const sourceLabel = isMulti ? `${firstBase} (+${files.length - 1})` : firstBase;

  setLoading(true, isMulti ? `Processing ${files.length} files...` : 'Reading file...', files[0].name);
  try {
    for (let fi = 0; fi < files.length; fi++) {
      const f = files[fi];
      const prefix = isMulti ? `[${fi + 1}/${files.length}] ${f.name}` : f.name;
      const isImage = /^image\//i.test(f.type || '') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(f.name || '');

      if (isImage) {
        $('loadingText').textContent = 'Enhancing & reading image (OCR)...';
        $('loadingSub').textContent = prefix;
        try {
          const ocrRes = await extractTextFromImageFile(f, status => {
            $('loadingSub').textContent = `${prefix} — ${status}`;
          });
          const ocrText = ocrRes && ocrRes.text ? ocrRes.text : '';
          const avgConf = ocrRes ? ocrRes.avgConfidence : null;
          const lowLines = ocrRes ? ocrRes.lowConfLines : [];
          if (typeof avgConf === 'number') confList.push(avgConf);
          if (ocrText) anyOcr = true;

          const rows = ocrText ? parsePastedOrderText(ocrText, defs, STATE.dbIndex) : [];
          if (rows.length > 0) {
            totalFlagged += tagLowConfidenceOcrRows(rows, lowLines, avgConf);
            combinedRows.push(...rows);
          } else if (ocrText) {
            allFallbackText.push(ocrText);
          }
        } catch {
          // Continue remaining files in batch
        }
        continue;
      }

      $('loadingText').textContent = 'Extracting PDF...';
      $('loadingSub').textContent = prefix;
      try {
        const buf = await f.arrayBuffer();
        const res = await extractPdfToTableRows(buf, (a, b, isOcrStatus) => {
          if (isOcrStatus) {
            $('loadingText').textContent = 'Running Enhanced OCR on PDF...';
            $('loadingSub').textContent = `${prefix} — ${a}`;
          } else {
            $('loadingSub').textContent = `${prefix} — Page ${a} of ${b}`;
          }
        });

        const aoa = Array.isArray(res) ? res : (res.rows || []);
        const ocrText = (!Array.isArray(res) && res.ocrText) ? res.ocrText : '';
        const extraOcrText = (!Array.isArray(res) && res.extraOcrText) ? res.extraOcrText : '';
        const usedOcr = Boolean(!Array.isArray(res) && res.usedOcr);
        const avgConf = (!Array.isArray(res) && typeof res.avgConfidence === 'number') ? res.avgConfidence : null;
        const lowLines = (!Array.isArray(res) && Array.isArray(res.lowConfLines)) ? res.lowConfLines : [];
        const missed = (!Array.isArray(res) && Array.isArray(res.missedPages)) ? res.missedPages : [];

        if (usedOcr) anyOcr = true;
        if (typeof avgConf === 'number') confList.push(avgConf);
        if (missed.length) allMissedPages.push(...missed.map(p => isMulti ? `${f.name} p.${p}` : String(p)));

        let rows = aoa.length > 0 ? parseTableRows(aoa, defs, STATE.dbIndex) : [];
        if (rows.length === 0 && ocrText) {
          rows = parsePastedOrderText(ocrText, defs, STATE.dbIndex);
          if (usedOcr && rows.length > 0) {
            totalFlagged += tagLowConfidenceOcrRows(rows, lowLines, avgConf);
          }
        } else if (extraOcrText) {
          const extraRows = parsePastedOrderText(extraOcrText, defs, STATE.dbIndex);
          if (extraRows.length > 0) {
            totalFlagged += tagLowConfidenceOcrRows(extraRows, lowLines, avgConf);
            rows.push(...extraRows);
          }
        }

        if (rows.length > 0) {
          combinedRows.push(...rows);
        } else if (ocrText) {
          allFallbackText.push(ocrText);
        }
      } catch {
        // Continue remaining files in batch
      }
    }

    setLoading(false);

    if (combinedRows.length > 0) {
      combinedRows.forEach((r, idx) => {
        r.LineNo = idx + 1;
        if (isMulti && !r.PoSn) r.PoSn = String(idx + 1);
      });
      await autoArchiveCurrentOrder();
      pushUndoSnapshot(anyOcr ? 'OCR Import' : (isMulti ? 'Batch Import' : 'Load PDF File'));
      STATE.poRows = combinedRows;
      STATE.poSourceName = sourceLabel;
      STATE.poFilter = 'ALL';
      syncPoDataChanged(true);
      saveOrderToHistory(STATE.poSourceName, combinedRows).catch(onStorageError);
      const overallConf = confList.length > 0
        ? Math.round(confList.reduce((a, b) => a + b, 0) / confList.length)
        : null;
      const confNote = anyOcr && typeof overallConf === 'number' ? ` • OCR ${overallConf}%` : '';
      const flagNote = totalFlagged > 0 ? ` (${totalFlagged} check)` : '';
      showToast(`Extracted ${combinedRows.length} item(s)${confNote}${flagNote} ✓`);
      if (allMissedPages.length > 0) {
        await appAlert(`Pages still unreadable after OCR: ${allMissedPages.join(', ')}. Please review and add any missing items.`, 'Check PDF');
      }
      return;
    }

    $('pasteName').value = sourceLabel;
    $('pasteBox').value = allFallbackText.join('\n\n');
    openModal('mdlPaste');
    showToast(allFallbackText.length ? 'Review extracted text & tap Parse' : 'Opened Paste / Text');
  } catch {
    setLoading(false);
    $('pasteName').value = sourceLabel;
    $('pasteBox').value = '';
    openModal('mdlPaste');
    showToast('Opened Paste / Text fallback');
  } finally {
    setLoading(false);
  }
}

async function runPasteOrder() {
  const txt = $('pasteBox').value;
  if (!txt.trim()) return;
  const parsed = parsePastedOrderText(txt, getDefs(), STATE.dbIndex);
  if (parsed.length === 0) { showToast('No items found — check the text'); return; }
  await autoArchiveCurrentOrder();
  pushUndoSnapshot('Paste Order');
  STATE.poSourceName = $('pasteName').value.trim() || ('Pasted_' + new Date().toISOString().slice(0, 10));
  STATE.poFilter = 'ALL';
  STATE.poRows = parsed;
  closeModal('mdlPaste');
  syncPoDataChanged(true);
  showToast(`Parsed ${STATE.poRows.length} item(s) ✓`);
}

// ---------------- Tab 2: Advanced Full-Specs DB Search ----------------
function isPresetActive(presetKey) {
  const spec = DB_PRESETS[presetKey];
  if (!spec) return false;
  if ($('dbQ').value.trim()) return false;
  for (const k of DB_FACET_KEYS) {
    const expected = spec[k] || '';
    if ((STATE.dbFilters[k] || '') !== expected) return false;
  }
  return true;
}

function syncDbFacetControls(facetState) {
  let activeCount = 0;
  for (const key of DB_FACET_KEYS) {
    const meta = DB_FACET_DOM[key];
    const sel = $(meta.sel);
    const wrap = $(meta.wrap);
    if (!sel || !wrap) continue;

    const vals = facetState.options[key] || [];
    const curVal = facetState.filters[key] || '';
    const isLocked = Boolean(facetState.locked[key]) && !curVal;
    if (curVal) activeCount++;

    if (isLocked) {
      sel.innerHTML = '<option value=""></option>';
      sel.value = '';
      sel.disabled = true;
      wrap.classList.add('field-locked');
      wrap.classList.remove('field-active');
    } else {
      let optsHtml = '<option value=""></option>';
      for (const v of vals) {
        optsHtml += `<option value="${escHtml(v)}">${escHtml(v + meta.unit)}</option>`;
      }
      if (curVal && !vals.includes(curVal)) {
        optsHtml += `<option value="${escHtml(curVal)}">${escHtml(curVal + meta.unit)}</option>`;
      }
      sel.innerHTML = optsHtml;
      sel.value = curVal;
      sel.disabled = false;
      wrap.classList.remove('field-locked');
      wrap.classList.toggle('field-active', Boolean(curVal));
    }
  }

  // Update collapsible filter summary badge
  const qRaw = ($('dbQ').value || '').trim();
  const totalActive = activeCount + (qRaw ? 1 : 0);
  const badge = $('lblDbFiltersBadge');
  if (badge) {
    badge.textContent = totalActive > 0 ? `${totalActive} active` : '14 criteria';
  }

  // Render removable active filter chips (visible even when filter panel is collapsed)
  const chipsEl = $('dbActiveChips');
  if (chipsEl) {
    const chips = [];
    if (qRaw) {
      chips.push(`<button type="button" class="active-chip" data-clear-facet="__Q__">Search: "${escHtml(qRaw)}" <span class="active-chip-x">✕</span></button>`);
    }
    for (const key of DB_FACET_KEYS) {
      const val = facetState.filters[key];
      if (!val) continue;
      const meta = DB_FACET_DOM[key];
      chips.push(`<button type="button" class="active-chip" data-clear-facet="${escHtml(key)}">${escHtml(meta.label)}: ${escHtml(val + meta.unit)} <span class="active-chip-x">✕</span></button>`);
    }
    chipsEl.hidden = chips.length === 0;
    chipsEl.innerHTML = chips.join('');
  }

  // Sync active state on preset chips
  document.querySelectorAll('[data-db-preset]').forEach(chip => {
    chip.classList.toggle('active', isPresetActive(chip.dataset.dbPreset));
  });

  // Disable W1/W2 swap toggle whenever W2 criterion is locked (not applicable)
  const w2Locked = Boolean(facetState.locked.W2) && !facetState.filters.W2;
  const swapChk = $('dbSwapW');
  const swapChip = $('dbSwapWChip');
  if (swapChk) {
    if (w2Locked && swapChk.checked) swapChk.checked = false;
    swapChk.disabled = w2Locked;
  }
  if (swapChip) swapChip.classList.toggle('chip-disabled', w2Locked);
}

function resetDbFilters() {
  $('dbQ').value = '';
  for (const k of DB_FACET_KEYS) STATE.dbFilters[k] = '';
  $('dbSwapW').checked = false;
  STATE.dbLimit = 60;
  renderDbSearch();
}

function onDbFacetChange(changedKey) {
  const meta = DB_FACET_DOM[changedKey];
  if (meta) {
    STATE.dbFilters[changedKey] = $(meta.sel).value || '';
  }
  STATE.dbLimit = 60;
  renderDbSearch(changedKey);
}

function addDbItemToOrder(sapCode) {
  const d = STATE.dbItems.find(x => x.SapCode === sapCode);
  if (!d) return;
  const lineType = d.IsCover ? 'Cover' : (d.Kind === 'LADDER' ? 'Ladder' : (d.Kind === 'CCHAN' ? 'C-Chan' : (d.IsTrunk ? 'Trunk' : 'Tray')));
  pushUndoSnapshot('Add from Database');
  const r = {
    LineNo: STATE.poRows.length + 1, Selected: false, Status: 'EXACT MATCH',
    ClientDesc: d.Description, QtyText: '1 Pcs', CadType: d.Kind, LineType: lineType,
    W1: d.W1, W2: isW2KindFn(d.Kind) ? (d.W2 > 0 ? d.W2 : d.W1) : 0, W3: (d.Kind === 'HT' || d.Kind === 'HT_COV') ? d.W1 : 0,
    H: d.IsCover ? 0 : d.H, TH: d.TH, R: d.R, Angle: d.Angle || 90, L: d.L,
    WithCover: d.WithCover, CoverTH: d.CoverTH, Finish: d.Finish,
    SapMain: d.SapCode, SapCover: '', SapScope: formatDbScope(d), MatchNote: d.Description,
    GenOutput: '', GenAction: 'NONE', OrigWithCover: d.WithCover, OrigCoverTH: d.CoverTH,
    OrigTH: d.TH, MissingW2: false, PoSn: getNextPoSn(STATE.poRows), PoSap: d.SapCode,
    BaseAuditFlags: '', AuditFlags: '', HasHardBlock: false,
    _hasExpFin: true, _hasExpR: d.R > 0, _hasExpL: d.L > 0
  };
  STATE.poRows.push(r);
  if (!STATE.poSourceName) STATE.poSourceName = 'Quick_Order_' + new Date().toISOString().slice(0, 10);
  syncPoDataChanged(false);
  showToast(`Added ${d.SapCode} to order ✓`, { onUndo: performUndo });
}

function renderDbSearch(changedKey = null) {
  const out = $('dbResults');
  const banner = $('dbMatchBanner');

  if (STATE.dbItems.length === 0) {
    const emptyState = computeDbFacetState([], STATE.dbFilters, '', false, null);
    syncDbFacetControls(emptyState);
    if (banner) banner.hidden = true;
    out.innerHTML = `<div class="card empty-state"><div class="big">🗄️</div>Upload <b>Data Base.xlsx</b> or <b>Data Base 2.xlsx</b> above to enable guided 14-criteria offline search with automatic field locking.</div>`;
    return;
  }

  const qRaw = ($('dbQ').value || '').trim();
  $('btnClearDbSearch').hidden = !qRaw;
  const swapW = $('dbSwapW').checked;

  const state = computeDbFacetState(STATE.dbItems, STATE.dbFilters, qRaw, swapW, changedKey);
  STATE.dbFilters = state.filters;
  syncDbFacetControls(state);

  const hits = state.hits;
  const activeCount = DB_FACET_KEYS.reduce((n, k) => n + (state.filters[k] ? 1 : 0), 0) + (qRaw ? 1 : 0);

  // Live Excel-parity Match Banner (mirrors Search!A21 red / green / amber logic)
  if (banner) {
    banner.hidden = false;
    if (hits.length === 0) {
      banner.className = 'db-match-banner is-zero';
      banner.innerHTML = `
        <div class="db-match-top">
          <span class="db-match-title">❌ Not Found — 0 Matching Items</span>
          <span class="muted">${activeCount} active filter(s)</span>
        </div>
      `;
    } else if (hits.length === 1) {
      const m = hits[0];
      banner.className = 'db-match-banner is-one';
      banner.innerHTML = `
        <div class="db-match-top">
          <span class="db-match-title">✅ Exact Match Found (1 Item)</span>
          <div class="btn-row">
            <button type="button" class="btn btn-xs btn-sky" data-action="copy" data-copy="${escHtml(m.SapCode)}">📋 Copy Code</button>
            <button type="button" class="btn btn-xs btn-teal" data-action="add-db-po" data-sap="${escHtml(m.SapCode)}">➕ Add to Order</button>
          </div>
        </div>
        <div class="db-match-exact-code">Code: ${escHtml(m.SapCode)} &nbsp;|&nbsp; ${escHtml(m.Description)}</div>
      `;
    } else {
      banner.className = 'db-match-banner is-many';
      banner.innerHTML = `
        <div class="db-match-top">
          <span class="db-match-title">🔎 ${hits.length} Matching Items — Narrow your selection above or browse below</span>
          <span class="muted">${activeCount > 0 ? activeCount + ' active filter(s)' : 'All items'}</span>
        </div>
      `;
    }
  }

  if (hits.length === 0) {
    out.innerHTML = `<div class="card empty-state">No items match the current combination.<br><span class="muted">Try clearing one of the highlighted filters or tapping Reset All.</span></div>`;
    return;
  }

  const shown = hits.slice(0, STATE.dbLimit);
  let html = `<div class="muted" style="margin-bottom:8px; font-weight:700;">Showing ${shown.length} of ${hits.length} matching result(s)</div>`;
  html += shown.map(d => {
    const f = d._f || enrichDbItem(d)._f;
    const scopeTxt = formatDbScope(d);
    return `<div class="db-item">
      <div class="db-top">
        <span class="db-code">${escHtml(d.SapCode)}</span>
        <div class="po-specs" style="margin:0;">
          <span class="spec-tag type">${escHtml(f.Family)}${f.Type ? ' • ' + f.Type : ''}</span>
          ${f.FittingType ? `<span class="spec-tag type">${escHtml(f.FittingType)}</span>` : ''}
          ${f.Finish ? `<span class="spec-tag fin">${escHtml(f.Finish)}</span>` : ''}
          <span class="spec-tag cov">${escHtml(scopeTxt)}</span>
        </div>
      </div>
      <div class="db-desc">${escHtml(d.Description)}</div>
      <div class="po-specs" style="margin-bottom:0;">
        ${f.W1 ? `<span class="spec-tag">W1=${escHtml(f.W1)}</span>` : ''}
        ${f.W2 ? `<span class="spec-tag">W2=${escHtml(f.W2)}</span>` : ''}
        ${f.H ? `<span class="spec-tag">H=${escHtml(f.H)}</span>` : ''}
        ${f.TH ? `<span class="spec-tag">T=${escHtml(f.TH)}</span>` : ''}
        ${f.L ? `<span class="spec-tag">L=${escHtml(f.L)}</span>` : ''}
        ${f.R ? `<span class="spec-tag">R=${escHtml(f.R)}</span>` : ''}
        ${f.RungSpacing ? `<span class="spec-tag">Rung=${escHtml(f.RungSpacing)}</span>` : ''}
        ${f.RungSize ? `<span class="spec-tag">Size=${escHtml(f.RungSize)}</span>` : ''}
        ${f.CoverTH ? `<span class="spec-tag cov">+C${escHtml(f.CoverTH)}</span>` : ''}
      </div>
      <div class="db-actions">
        <button type="button" class="btn btn-xs btn-sky" data-action="copy" data-copy="${escHtml(d.SapCode)}">📋 Copy Code</button>
        <button type="button" class="btn btn-xs" data-action="copy" data-copy="${escHtml(d.SapCode + ' - ' + d.Description)}">📝 Copy Code &amp; Desc</button>
        <button type="button" class="btn btn-xs btn-teal" data-action="add-db-po" data-sap="${escHtml(d.SapCode)}">➕ Add to Order</button>
      </div>
    </div>`;
  }).join('');

  if (hits.length > shown.length) {
    html += `<button type="button" class="btn btn-full" data-action="db-load-more">Show More (${hits.length - shown.length} remaining)</button>`;
  }
  out.innerHTML = html;
}

// ---------------- Tab 3: CAD Calculator ----------------
function updateCalc() {
  const typ = $('cType').value;
  const line = $('cLine').value;
  const isCov = typ.endsWith('_COV');
  const baseTyp = isCov ? typ.replace('_COV', '') : typ;
  const withCov = !isCov && typ !== 'CCHAN' && $('cWithCov').checked;
  const fin = $('cFin').value;

  const needsBodyHForCov = typ === 'VOE_COV' || typ === 'VIE_COV';
  $('cW2Wrap').hidden = !isW2KindFn(typ);
  $('cW3Wrap').hidden = baseTyp !== 'HT';
  $('cHWrap').hidden = isCov && !needsBodyHForCov;
  if ($('cHLabel')) {
    const isAr = getLang() === 'ar';
    $('cHLabel').textContent = needsBodyHForCov
      ? (isAr ? 'ارتفاع الجسم H (نصف قطر القوس)' : 'Body Height H (Arc Radius)')
      : t('cHLbl', 'Height H (mm)');
  }
  $('cLWrap').hidden = !['ST', 'SD', 'SC_COV', 'CCHAN'].includes(typ);
  $('cRAngWrap').hidden = !['HE', 'VOE', 'VIE', 'HT', 'HC'].includes(baseTyp);
  $('cCustomRalWrap').hidden = fin !== 'CUSTOM_RAL';
  $('cWithCovRow').hidden = isCov || typ === 'CCHAN';
  $('cCovTh').hidden = !withCov;

  const res = calculateCadItem({
    typ, line,
    w1: $('cW1').value,
    w2: $('cW2').value,
    w3: $('cW3').value,
    h: $('cH').value,
    th: $('cTH').value,
    L: $('cL').value,
    R: $('cR').value,
    ang: $('cAng').value,
    qty: $('cQty').value,
    fin,
    customRal: $('cCustomRal').value,
    withCov,
    covTh: $('cCovTh').value
  });

  const warnEl = $('calcWarn');
  if (res.warnings.length) {
    warnEl.hidden = false;
    warnEl.textContent = '⚠️ ' + res.warnings.join(' • ');
  } else {
    warnEl.hidden = true;
  }

  $('resFlat').textContent = res.flatW > 0 ? `${fmtNum(res.flatW)} mm` : '—';
  $('resWt').textContent = `${res.wtKg.toFixed(2)} kg`;
  $('resTotWt').textContent = `${res.totalWtKg.toFixed(2)} kg`;
  $('resArea').textContent = `${res.totalAreaM2.toFixed(2)} m²`;
  $('calcGeomNote').textContent = res.geomNote;
  $('resSapName').textContent = res.sapName;

  const meter = $('resCharMeter');
  const mTxt = $('resCharTxt');
  if (!res.isOver40) {
    meter.className = 'char-meter ok';
    mTxt.textContent = `${res.sapLen} / 40 chars — Within SAP limit ✓`;
  } else {
    meter.className = 'char-meter over';
    mTxt.textContent = `${res.sapLen} / 40 chars — Exceeds SAP limit by ${res.sapLen - 40} char(s)!`;
  }

  const svgHost = $('calcSvgPreview');
  if (svgHost) {
    svgHost.innerHTML = buildCadSvg({
      typ, line,
      w1: $('cW1').value,
      w2: $('cW2').value,
      w3: $('cW3').value,
      h: $('cH').value,
      th: $('cTH').value,
      L: $('cL').value,
      R: $('cR').value,
      ang: $('cAng').value,
      withCov
    }, { width: 360, height: 184 });
  }
}

// ---------------- BOQ Revision Compare (Rev A vs Rev B) ----------------
const _cmpUploads = { A: null, B: null };
let _lastDiff = null;
let _lastDiffNames = { a: 'Rev A', b: 'Rev B' };
let _cmpFilter = 'ALL';

async function populateCompareSelectors() {
  const hist = await getOrderHistory();
  const isAr = getLang() === 'ar';
  const buildOpts = side => {
    const opts = [];
    if (STATE.poRows.length > 0) {
      const nm = STATE.poSourceName || (isAr ? 'الطلب الحالي' : 'Current Order');
      opts.push(`<option value="CUR">${escHtml((isAr ? 'الحالي: ' : 'Current: ') + nm)} (${STATE.poRows.length})</option>`);
    }
    if (_cmpUploads[side]) {
      opts.push(`<option value="FILE:${side}">${escHtml((isAr ? 'ملف: ' : 'File: ') + _cmpUploads[side].name)} (${_cmpUploads[side].rows.length})</option>`);
    }
    for (const h of hist) {
      opts.push(`<option value="HIST:${escHtml(h.id)}">${escHtml(h.name || 'Order')} (${(h.rows || []).length})</option>`);
    }
    return opts.join('');
  };
  const selA = $('cmpSelA');
  const selB = $('cmpSelB');
  if (selA) {
    selA.innerHTML = buildOpts('A');
    if (_cmpUploads.A) selA.value = 'FILE:A';
    else if (hist.length > 0) selA.value = 'HIST:' + hist[0].id;
  }
  if (selB) {
    selB.innerHTML = buildOpts('B');
    if (_cmpUploads.B) selB.value = 'FILE:B';
    else if (STATE.poRows.length > 0) selB.value = 'CUR';
    else if (hist.length > 1) selB.value = 'HIST:' + hist[1].id;
  }
}

async function resolveCompareSource(val) {
  if (!val) return null;
  if (val === 'CUR') return { name: STATE.poSourceName || 'Current Order', rows: STATE.poRows };
  if (val.startsWith('FILE:')) {
    const s = val.slice(5);
    return _cmpUploads[s] || null;
  }
  if (val.startsWith('HIST:')) {
    const id = val.slice(5);
    const hist = await getOrderHistory();
    const f = hist.find(x => x.id === id);
    return f ? { name: f.name || 'Saved Order', rows: f.rows || [] } : null;
  }
  return null;
}

async function handleCompareFileUpload(side, e) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  setLoading(true, 'Reading revision file...', f.name);
  try {
    const XLSX = await ensureXlsx();
    const buf = await f.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const wsName = wb.SheetNames[0];
    const aoa = expandSheetMerges(wb.Sheets[wsName], XLSX.utils.sheet_to_json(wb.Sheets[wsName], { header: 1, defval: '' }));
    const parsed = parseTableRows(aoa, getDefs(), STATE.dbIndex);
    if (!parsed || parsed.length === 0) throw new Error('No order items detected in this file.');
    _cmpUploads[side] = { name: f.name, rows: parsed };
    await populateCompareSelectors();
    showToast(`Loaded "${f.name}" (${parsed.length} items) ✓`);
  } catch (err) {
    await appAlert('Could not read revision file:\n' + err.message, 'Compare Error');
  } finally {
    setLoading(false);
  }
}

function renderCompareResults() {
  const wrap = $('cmpResultsWrap');
  const kpis = $('cmpKpis');
  const listEl = $('cmpResultsList');
  const hint = $('cmpEmptyHint');
  if (!wrap || !kpis || !listEl) return;
  if (!_lastDiff) {
    wrap.hidden = true;
    if (hint) hint.hidden = false;
    return;
  }
  wrap.hidden = false;
  if (hint) hint.hidden = true;
  const s = _lastDiff.summary;
  const isAr = getLang() === 'ar';
  kpis.innerHTML = `
    <div class="diff-kpi add"><div class="k">${isAr ? 'مضاف' : 'Added'}</div><div class="v">+${s.addedCount}</div></div>
    <div class="diff-kpi rem"><div class="k">${isAr ? 'محذوف' : 'Removed'}</div><div class="v">-${s.removedCount}</div></div>
    <div class="diff-kpi mod"><div class="k">${isAr ? 'معدّل' : 'Modified'}</div><div class="v">~${s.modifiedCount}</div></div>
    <div class="diff-kpi"><div class="k">${isAr ? 'ثابت' : 'Same'}</div><div class="v">${s.unchangedCount}</div></div>
  `;
  const items = [];
  if (_cmpFilter === 'ALL' || _cmpFilter === 'ADDED') {
    _lastDiff.added.forEach(x => items.push({ kind: 'add', badge: isAr ? 'مضاف' : 'ADDED', label: x.label, delta: x.rowB.QtyText ? `${isAr ? 'الكمية:' : 'Qty:'} ${x.rowB.QtyText}` : '' }));
  }
  if (_cmpFilter === 'ALL' || _cmpFilter === 'REMOVED') {
    _lastDiff.removed.forEach(x => items.push({ kind: 'rem', badge: isAr ? 'محذوف' : 'REMOVED', label: x.label, delta: x.rowA.QtyText ? `${isAr ? 'الكمية:' : 'Qty:'} ${x.rowA.QtyText}` : '' }));
  }
  if (_cmpFilter === 'ALL' || _cmpFilter === 'MODIFIED') {
    _lastDiff.modified.forEach(x => items.push({
      kind: 'mod',
      badge: isAr ? 'معدّل' : 'MODIFIED',
      label: x.label,
      delta: x.changes.map(c => `${c.label}: ${c.from} → ${c.to}`).join(' • ')
    }));
  }
  if (!items.length) {
    listEl.innerHTML = `<div class="muted" style="text-align:center; padding:12px;">${isAr ? 'لا توجد فروق في هذا الفلتر ✓' : 'No differences in this filter ✓'}</div>`;
    return;
  }
  listEl.innerHTML = items.map(it => `<div class="diff-row ${it.kind}">
    <div class="diff-row-head">
      <span>${escHtml(it.label)}</span>
      <span class="badge ${it.kind === 'add' ? 'b-ok' : (it.kind === 'rem' ? 'b-err' : 'b-warn')}">${escHtml(it.badge)}</span>
    </div>
    ${it.delta ? `<div class="diff-delta mono">${escHtml(it.delta)}</div>` : ''}
  </div>`).join('');
}

async function openCompareModal() {
  await populateCompareSelectors();
  renderCompareResults();
  openModal('mdlCompare');
}

function loadSpecsIntoCalc({ typ, line, w1, w2, w3, h, th, L, R, ang, qty, fin, withCov, covTh }) {
  const cTypeSel = $('cType');
  const safeTyp = [...cTypeSel.options].some(o => o.value === typ) ? typ : 'ST';
  cTypeSel.value = safeTyp;

  const isAlu = String(fin || '').toUpperCase() === 'ALU' || line === 'ALU';
  $('cLine').value = isAlu ? 'ALU' : (line === 'TRUNK' || safeTyp === 'SD' ? 'TRUNK' : 'TRAY');
  if (w1 > 0) $('cW1').value = fmtNum(w1);
  if (w2 > 0) $('cW2').value = fmtNum(w2);
  if (w3 > 0) $('cW3').value = fmtNum(w3);
  if (h > 0) $('cH').value = fmtNum(h);

  const thSel = $('cTH');
  const thStr = fmtNum(th || 1.5);
  if ([...thSel.options].some(o => Number(o.value) === Number(thStr))) {
    thSel.value = [...thSel.options].find(o => Number(o.value) === Number(thStr)).value;
  }
  if (L > 0) $('cL').value = fmtNum(L);
  if (R > 0) $('cR').value = fmtNum(R);
  if (ang > 0) $('cAng').value = fmtNum(ang);
  $('cQty').value = Math.max(1, Math.round(Number(qty) || 1));

  const finNorm = normalizeFinish(fin || '') || String(fin || 'HDG50').toUpperCase();
  const finSel = $('cFin');
  if ([...finSel.options].some(o => o.value === finNorm)) {
    finSel.value = finNorm;
  } else if (finNorm.startsWith('GL/')) {
    finSel.value = 'CUSTOM_RAL';
    $('cCustomRal').value = finNorm.slice(3).replace(/\D/g, '').slice(0, 4);
  } else {
    finSel.value = 'HDG50';
  }

  $('cWithCov').checked = Boolean(withCov) && !safeTyp.endsWith('_COV') && safeTyp !== 'CCHAN';
  const cthStr = fmtNum(covTh || 1.25);
  const covSel = $('cCovTh');
  if ([...covSel.options].some(o => Number(o.value) === Number(cthStr))) {
    covSel.value = [...covSel.options].find(o => Number(o.value) === Number(cthStr)).value;
  }

  switchTab('calc');
  updateCalc();
}

function openDbItemInCalc(sapCode) {
  const d = STATE.dbItems.find(x => x.SapCode === sapCode);
  if (!d) return;
  const k = String(d.Kind || '').toUpperCase();
  if (![...$('cType').options].some(o => o.value === k)) {
    showToast(`CAD Calculator does not support ${k} geometry`);
    return;
  }
  loadSpecsIntoCalc({
    typ: k,
    line: d.IsTrunk || k === 'SD' ? 'TRUNK' : 'TRAY',
    w1: d.W1,
    w2: d.W2 || d.W1,
    w3: d.W1,
    h: d.IsCover ? 100 : (d.H || 100),
    th: d.TH || 1.5,
    L: d.L || 3000,
    R: d.R || 200,
    ang: d.Angle || 90,
    qty: 1,
    fin: d.Finish || 'HDG50',
    withCov: d.WithCover,
    covTh: d.CoverTH || 1.25
  });
  showToast(`Loaded ${d.SapCode} into CAD Calc ✓`);
}

function openPoRowInCalc(idx) {
  const r = STATE.poRows[idx];
  if (!r) return;
  const est = estimateRowMetrics(r);
  loadSpecsIntoCalc({
    typ: r.CadType,
    line: String(r.LineType || '').toLowerCase() === 'trunk' || r.CadType === 'SD' ? 'TRUNK' : (r.Finish === 'ALU' ? 'ALU' : 'TRAY'),
    w1: r.W1,
    w2: r.W2 || r.W1,
    w3: r.W3 || r.W1,
    h: r.H || 100,
    th: r.TH || 1.5,
    L: r.L || 3000,
    R: r.R || 200,
    ang: r.Angle || 90,
    qty: est ? Math.max(1, Math.round(est.qtyPcs)) : 1,
    fin: r.Finish || 'HDG50',
    withCov: r.WithCover,
    covTh: r.CoverTH || 1.25
  });
  showToast(`Loaded item #${r.LineNo} into CAD Calc ✓`);
}

function openPoRowInDb(idx) {
  const r = STATE.poRows[idx];
  if (!r) return;
  for (const k of DB_FACET_KEYS) STATE.dbFilters[k] = '';
  $('dbQ').value = '';
  $('dbSwapW').checked = false;

  const typ = String(r.CadType || '').toUpperCase();
  const isCov = typ.endsWith('_COV');
  const isStraight = ['ST', 'SD', 'SC_COV', 'CCHAN'].includes(typ) || (typ === 'LADDER' && Number(r.L) > 0);

  STATE.dbFilters.Family = isStraight ? 'Straight' : 'Fitting';
  if (isCov) STATE.dbFilters.Type = 'Cover';
  else if (typ === 'CCHAN') STATE.dbFilters.Type = 'C-Channel';
  else if (typ === 'LADDER') STATE.dbFilters.Type = 'Ladder';
  else if (String(r.LineType || '').toLowerCase() === 'trunk' || typ === 'SD') STATE.dbFilters.Type = 'Trunk';
  else STATE.dbFilters.Type = 'Tray';

  if (!isStraight) {
    const ft = kindAngleToFittingType(typ, r.Angle || 90);
    if (ft) STATE.dbFilters.FittingType = ft;
  }
  if (r.W1 > 0) STATE.dbFilters.W1 = fmtNum(r.W1);
  if (isW2KindFn(typ) && r.W2 > 0) STATE.dbFilters.W2 = fmtNum(r.W2);
  if (!isCov && r.H > 0) STATE.dbFilters.H = fmtNum(r.H);
  if (r.TH > 0) STATE.dbFilters.TH = fmtNum(r.TH);
  if (LENGTH_KINDS.has(typ) && r.L > 0) STATE.dbFilters.L = fmtNum(r.L);
  if (RADIUS_KINDS.has(typ) && r.R > 0) STATE.dbFilters.R = fmtNum(r.R);

  STATE.dbLimit = 60;
  switchTab('db');
  showToast(`Searching Database for item #${r.LineNo} ✓`);
}

function addCalcItemToOrder() {
  const typ = $('cType').value;
  const line = $('cLine').value;
  const isCov = typ.endsWith('_COV');
  const withCov = !isCov && typ !== 'CCHAN' && $('cWithCov').checked;
  const finRaw = $('cFin').value;
  const fin = finRaw === 'CUSTOM_RAL'
    ? 'GL/' + (($('cCustomRal').value || '').replace(/\D/g, '').slice(0, 4) || '7032')
    : (finRaw === 'ALU' ? 'ALU' : (normalizeFinish(finRaw) || 'HDG50'));

  const w1 = parseNum($('cW1').value);
  if (w1 <= 0) { showToast('Enter W1 greater than 0'); return; }
  const w2 = isW2KindFn(typ) ? (parseNum($('cW2').value) || w1) : 0;
  const w3 = typ.replace('_COV', '') === 'HT' ? (parseNum($('cW3').value) || w1) : 0;
  const h = isCov ? 0 : (parseNum($('cH').value) || 100);
  const th = parseNum($('cTH').value) || 1.5;
  const L = LENGTH_KINDS.has(typ) ? (parseNum($('cL').value) || 3000) : 0;
  const R = RADIUS_KINDS.has(typ) ? (parseNum($('cR').value) || 200) : 0;
  const ang = ANGLE_KINDS.has(typ) ? (parseNum($('cAng').value) || 90) : 90;
  const covTh = withCov ? (parseNum($('cCovTh').value) || 1.25) : 0;
  const qty = Math.max(1, Math.round(parseNum($('cQty').value) || 1));
  const sapName = $('resSapName').textContent.trim();

  const lineType = isCov ? 'Cover' : (typ === 'CCHAN' ? 'C-Chan' : (line === 'TRUNK' || typ === 'SD' ? 'Trunk' : 'Tray'));
  const defs = getDefs();

  pushUndoSnapshot('Add from Calculator');
  const row = {
    LineNo: STATE.poRows.length + 1,
    Selected: false,
    Status: '',
    ClientDesc: sapName || `${typ} W${fmtNum(w1)}`,
    QtyText: `${qty} Pcs`,
    CadType: typ,
    LineType: lineType,
    W1: w1,
    W2: w2,
    W3: w3,
    H: h,
    TH: th,
    R: R,
    Angle: ang,
    L: L,
    WithCover: withCov,
    CoverTH: covTh,
    Finish: fin,
    SapMain: '',
    SapCover: '',
    SapScope: '',
    MatchNote: '',
    GenOutput: '',
    GenAction: 'NONE',
    OrigWithCover: withCov,
    OrigCoverTH: covTh,
    OrigTH: th,
    MissingW2: false,
    PoSn: getNextPoSn(STATE.poRows),
    PoSap: '',
    BaseAuditFlags: '',
    AuditFlags: '',
    HasHardBlock: false,
    _hasExpFin: true,
    _hasExpR: R > 0,
    _hasExpL: L > 0
  };
  matchRowAgainstDb(row, STATE.dbIndex, defs.CovMode, defs.CovTH);
  STATE.poRows.push(row);
  if (!STATE.poSourceName) STATE.poSourceName = 'Calc_Order_' + new Date().toISOString().slice(0, 10);
  syncPoDataChanged(false);
  showToast(`Added to Order (${statusLabel(row.Status)}${row.SapMain ? ': ' + row.SapMain : ''}) ✓`, { onUndo: performUndo });
}

function searchCalcInDb() {
  for (const k of DB_FACET_KEYS) STATE.dbFilters[k] = '';
  $('dbQ').value = '';
  $('dbSwapW').checked = false;

  const typ = $('cType').value;
  const line = $('cLine').value;
  const fin = $('cFin').value;
  const isCov = typ.endsWith('_COV');
  const withCov = $('cWithCov').checked && !isCov && typ !== 'CCHAN';
  const isStraight = ['ST', 'SD', 'SC_COV', 'CCHAN'].includes(typ);

  STATE.dbFilters.Family = isStraight ? 'Straight' : 'Fitting';
  if (isCov) STATE.dbFilters.Type = 'Cover';
  else if (typ === 'CCHAN') STATE.dbFilters.Type = 'C-Channel';
  else if (line === 'TRUNK' || typ === 'SD') STATE.dbFilters.Type = 'Trunk';
  else if (line === 'TRAY') STATE.dbFilters.Type = 'Tray';

  if (!isStraight) {
    STATE.dbFilters.FittingType = kindAngleToFittingType(typ, parseNum($('cAng').value) || 90);
  }
  if (!isCov && typ !== 'CCHAN') {
    STATE.dbFilters.WithCover = withCov ? 'Yes' : 'No';
    if (withCov) {
      const cth = parseNum($('cCovTh').value);
      if (cth > 0) STATE.dbFilters.CoverTH = fmtNum(cth);
    }
  }

  const w1 = parseNum($('cW1').value);
  if (w1 > 0) STATE.dbFilters.W1 = fmtNum(w1);
  if (isW2KindFn(typ)) {
    const w2 = parseNum($('cW2').value);
    if (w2 > 0) STATE.dbFilters.W2 = fmtNum(w2);
  }
  if (!isCov) {
    const h = parseNum($('cH').value);
    if (h > 0) STATE.dbFilters.H = fmtNum(h);
  }
  const th = parseNum($('cTH').value);
  if (th > 0) STATE.dbFilters.TH = fmtNum(th);
  if (LENGTH_KINDS.has(typ)) {
    const L = parseNum($('cL').value);
    if (L > 0) STATE.dbFilters.L = fmtNum(L);
  }
  if (RADIUS_KINDS.has(typ)) {
    const R = parseNum($('cR').value);
    if (R > 0) STATE.dbFilters.R = fmtNum(R);
  }

  const finNorm = fin === 'CUSTOM_RAL'
    ? 'GL/' + ($('cCustomRal').value || '').replace(/\D/g, '')
    : (normalizeFinish(fin) || fin);
  if (finNorm) {
    const matchedItem = STATE.dbItems.find(d => String(d.Finish || '').toUpperCase() === finNorm.toUpperCase());
    if (matchedItem) {
      STATE.dbFilters.Finish = (matchedItem._f || enrichDbItem(matchedItem)._f).Finish;
    } else {
      STATE.dbFilters.Finish = formatFinishDisplay(finNorm) || finNorm;
    }
  }

  STATE.dbLimit = 60;
  switchTab('db');
  showToast('Specs transferred to Guided DB Search ✓');
}

// ---------------- Tab 4: Gist Admin ----------------
function readGistUiCfg() {
  return {
    user: $('gUser').value.trim(),
    id: $('gId').value.trim(),
    token: $('gToken').value.trim(),
    rememberToken: $('gRememberTok').checked
  };
}

function syncGistPreview() {
  $('gistRawOut').value = buildGistText(STATE.gistDevices, $('chkKillAll').checked);
}

function renderGistDevices() {
  $('lblDevCnt').textContent = STATE.gistDevices.length;
  const el = $('devList');
  if (STATE.gistDevices.length === 0) {
    el.innerHTML = `<div class="muted" style="text-align:center; padding:14px;">Tap "Fetch Gist" to load your device list, or add a new device.</div>`;
  } else {
    el.innerHTML = STATE.gistDevices.map((d, idx) => `
      <div class="dev-card ${d.blocked ? 'blocked' : (d.role === 'USER' ? 'user' : '')}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:5px;">
          <span class="dev-id">${escHtml(d.id)}</span>
          <span class="st-badge ${d.blocked ? 'b-check' : (d.role === 'USER' ? 'b-gencov' : 'b-match')}">${d.blocked ? 'BLOCKED' : escHtml(d.role)}</span>
        </div>
        <div style="font-size:12px; color:var(--text-secondary); margin-bottom:8px;">
          👤 <b>${escHtml(d.name || 'Unnamed')}</b> &nbsp;|&nbsp; 🔑 <span class="mono">${escHtml(d.pass || '(Master Pass)')}</span>
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-xs" data-action="dev-edit" data-idx="${idx}">✏️ Edit</button>
          <button type="button" class="btn btn-xs btn-teal" data-action="dev-role" data-idx="${idx}">🔄 ${d.role === 'USER' ? 'Set ADMIN' : 'Set USER'}</button>
          <button type="button" class="btn btn-xs ${d.blocked ? 'btn-green' : 'btn-amber'}" data-action="dev-block" data-idx="${idx}">${d.blocked ? '▶️ Enable' : '⏸️ Suspend'}</button>
          <button type="button" class="btn btn-xs btn-sky" data-action="dev-creds" data-idx="${idx}">📤 Copy Creds</button>
          <button type="button" class="btn btn-xs btn-red" data-action="dev-del" data-idx="${idx}" aria-label="Delete device">🗑️</button>
        </div>
      </div>`).join('');
  }
  syncGistPreview();
}

async function fetchGistLive(silent = false) {
  const cfg = readGistUiCfg();
  saveGistCfg(cfg);
  if (!cfg.user || !cfg.id) {
    if (!silent) showToast('Enter GitHub Username and Gist ID first');
    return;
  }
  try {
    if (!silent) showToast('Fetching kama_access.txt from GitHub...');
    const url = `https://gist.githubusercontent.com/${encodeURIComponent(cfg.user)}/${encodeURIComponent(cfg.id)}/raw/kama_access.txt?_t=${Date.now()}`;
    const resp = await fetch(url, { cache: 'no-store' });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const txt = await resp.text();
    STATE.gistLastRaw = txt;
    const { devices, killAll } = parseGistText(txt);
    $('chkKillAll').checked = killAll;
    STATE.gistDevices = devices;
    renderGistDevices();
    if (!silent) showToast(`Loaded ${devices.length} device(s) from Gist ✓`);
  } catch {
    if (!silent) showToast('Could not connect to Gist (check internet or ID)');
  }
}

async function pushGistDirect() {
  const cfg = readGistUiCfg();
  saveGistCfg(cfg);
  const killAllOn = $('chkKillAll').checked;
  if (killAllOn) {
    const ok = await appConfirm(
      'You are about to enable KILL_ALL — this will immediately disable all desktop instances!\nAre you sure?',
      { title: '⛔ Confirm Emergency Stop', confirmText: 'Yes, Kill All', cancelText: 'Cancel', danger: true }
    );
    if (!ok) return;
  }

  if (STATE.gistLastRaw === null) {
    await appAlert('The current list was not loaded from GitHub yet. Tap Fetch Gist first, so existing devices are not erased.', 'Fetch first');
    return;
  }
  const content = buildGistText(STATE.gistDevices, killAllOn);
  if (!cfg.token) {
    await copyGistTextAndOpen();
    return;
  }
  setLoading(true, 'Updating GitHub Gist...');
  try {
    // Conflict detection: compare live Gist content with last fetched snapshot
    const checkResp = await fetch(`https://api.github.com/gists/${encodeURIComponent(cfg.id)}`, {
      headers: {
        'Authorization': 'Bearer ' + cfg.token,
        'Accept': 'application/vnd.github+json'
      },
      cache: 'no-store'
    });
    if (checkResp.ok) {
      const liveData = await checkResp.json();
      const liveContent = liveData?.files?.['kama_access.txt']?.content;
      if (STATE.gistLastRaw !== null && typeof liveContent === 'string' && liveContent.trim() !== STATE.gistLastRaw.trim()) {
        setLoading(false);
        const overwrite = await appConfirm(
          'Gist was modified from another device since your last fetch!\nOverwrite with your local changes? (Recommended: Cancel and tap Fetch Gist first)',
          { title: '⚠️ Remote Conflict', confirmText: 'Overwrite', cancelText: 'Cancel', danger: true }
        );
        if (!overwrite) return;
        setLoading(true, 'Saving changes...');
      }
    }

    const resp = await fetch(`https://api.github.com/gists/${encodeURIComponent(cfg.id)}`, {
      method: 'PATCH',
      headers: {
        'Authorization': 'Bearer ' + cfg.token,
        'Accept': 'application/vnd.github+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ files: { 'kama_access.txt': { content } } })
    });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    STATE.gistLastRaw = content;
    showToast('GitHub Gist updated successfully ✓');
  } catch (err) {
    await appAlert('Direct push failed (' + err.message + ').\nEnsure your token has gist scope, or use Copy & Open Gist.', 'Update Failed');
  } finally {
    setLoading(false);
  }
}

async function copyGistTextAndOpen() {
  const cfg = readGistUiCfg();
  await copyText(buildGistText(STATE.gistDevices, $('chkKillAll').checked));
  if (cfg.user && cfg.id) {
    window.open(
      `https://gist.github.com/${encodeURIComponent(cfg.user)}/${encodeURIComponent(cfg.id)}/edit`,
      '_blank',
      'noopener,noreferrer'
    );
  }
}

function openDevModal(idx) {
  STATE.editingDevIdx = idx;
  if (idx >= 0) {
    const d = STATE.gistDevices[idx];
    $('devMdlTitle').textContent = 'Edit Device';
    $('dvId').value = d.id;
    $('dvPass').value = d.pass;
    $('dvName').value = d.name;
    $('dvRole').value = d.role || 'ADMIN';
    $('dvBlocked').checked = Boolean(d.blocked);
  } else {
    $('devMdlTitle').textContent = 'Add New Device';
    $('dvId').value = '';
    $('dvPass').value = '';
    $('dvName').value = '';
    $('dvRole').value = 'USER';
    $('dvBlocked').checked = false;
  }
  openModal('mdlDev');
}

async function saveDevModal() {
  const id = $('dvId').value.trim().toUpperCase();
  if (!id) {
    await appAlert('Enter a Device ID first.');
    return;
  }
  const obj = {
    id,
    pass: $('dvPass').value.trim(),
    name: $('dvName').value.trim(),
    role: $('dvRole').value,
    blocked: $('dvBlocked').checked
  };
  if (STATE.editingDevIdx >= 0) STATE.gistDevices[STATE.editingDevIdx] = obj;
  else STATE.gistDevices.push(obj);
  closeModal('mdlDev');
  renderGistDevices();
  showToast('Device list updated — tap Save & Push to apply to Gist');
}

// ---------------- Wire All Event Listeners (Zero Inline JS!) ----------------
function bindEvents() {
  // Header & Banners
  $('btnTheme').addEventListener('click', toggleTheme);
  $('btnTopDb').addEventListener('click', () => switchTab('db'));
    $('btnPwaInstall').addEventListener('click', async () => {
    if (!STATE.deferredPrompt) return;
    STATE.deferredPrompt.prompt();
    await STATE.deferredPrompt.userChoice;
    STATE.deferredPrompt = null;
    $('installBar').hidden = true;
  });
  $('btnInstallDismiss').addEventListener('click', () => { $('installBar').hidden = true; });
  $('btnIosDismiss').addEventListener('click', () => {
    $('iosInstallBar').hidden = true;
    try { localStorage.setItem('kama_ios_hint_dismissed', '1'); } catch {}
  });
  $('btnSwReload').addEventListener('click', () => {
    if (STATE.waitingWorker) {
      STATE.waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  });
  $('btnSwDismiss').addEventListener('click', () => { $('swUpdateBar').hidden = true; });
  $('toastUndoBtn').addEventListener('click', triggerToastUndo);

  // Bottom Navigation
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Modal close buttons & backdrop clicks
  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  ['mdlExport', 'mdlPaste', 'mdlEditRow', 'mdlBulk', 'mdlHistory', 'mdlEditHist', 'mdlTemplates', 'mdlCompare', 'mdlDev', 'mdlAccount', 'mdlSetRecovery', 'mdlRefGuide'].forEach(id => {
    $(id).addEventListener('click', e => {
      if (e.target === e.currentTarget) closeModal(id);
    });
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeTopModal(false);
  });
  window.addEventListener('popstate', () => {
    closeTopModal(true);
  });

  // File Inputs
  $('inpDbFile').addEventListener('change', handleDbUpload);
  $('inpPoExcel').addEventListener('change', handlePoExcelUpload);
  $('inpPoPdf').addEventListener('change', handlePoPdfUpload);
  $('inpPoCamera')?.addEventListener('change', handlePoPdfUpload);

  // Tab 1 Buttons
  $('btnOpenPaste').addEventListener('click', () => {
    openModal('mdlPaste');
    setTimeout(() => $('pasteBox').focus(), 100);
  });
  $('btnRunPaste').addEventListener('click', runPasteOrder);
  $('btnAddManual').addEventListener('click', openAddManualRow);
  $('btnOpenTemplates')?.addEventListener('click', openTemplatesModal);
  $('btnOpenHistory').addEventListener('click', openHistoryModal);
  $('btnOpenCompare')?.addEventListener('click', openCompareModal);
  $('inpCmpFileA')?.addEventListener('change', e => handleCompareFileUpload('A', e));
  $('inpCmpFileB')?.addEventListener('change', e => handleCompareFileUpload('B', e));
  $('btnRunCompare')?.addEventListener('click', async () => {
    const a = await resolveCompareSource($('cmpSelA')?.value);
    const b = await resolveCompareSource($('cmpSelB')?.value);
    if (!a || !b) { showToast('Select or upload both Rev A and Rev B first.'); return; }
    _lastDiff = compareOrderRevisions(a.rows, b.rows);
    _lastDiffNames = { a: a.name, b: b.name };
    _cmpFilter = 'ALL';
    document.querySelectorAll('#cmpFilterChips .q-chip').forEach(c => c.classList.toggle('active', c.dataset.cmpFlt === 'ALL'));
    renderCompareResults();
    haptic(12);
  });
  $('cmpFilterChips')?.addEventListener('click', e => {
    const chip = e.target.closest('[data-cmp-flt]');
    if (!chip) return;
    _cmpFilter = chip.dataset.cmpFlt;
    document.querySelectorAll('#cmpFilterChips .q-chip').forEach(c => c.classList.toggle('active', c === chip));
    renderCompareResults();
  });
  $('btnCmpCopy')?.addEventListener('click', () => {
    if (!_lastDiff) return;
    copyText(buildRevisionDiffSummaryText(_lastDiff, _lastDiffNames.a, _lastDiffNames.b), 'Diff summary copied ✓');
  });
  $('btnCmpExport')?.addEventListener('click', async () => {
    if (!_lastDiff) return;
    try {
      const XLSX = await ensureXlsx();
      const aoa = buildRevisionDiffAoa(_lastDiff, _lastDiffNames.a, _lastDiffNames.b);
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [{ wch: 11 }, { wch: 7 }, { wch: 36 }, { wch: 11 }, { wch: 11 }, { wch: 12 }, { wch: 12 }, { wch: 44 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'BOQ Diff');
      const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      await shareBlobOrDownload(blob, 'BOQ_Revision_Compare.xlsx', 'BOQ Revision Compare');
    } catch (err) {
      await appAlert('Export failed:\n' + err.message, 'Export Error');
    }
  });
  $('btnOpenExport').addEventListener('click', () => {
    if (STATE.poRows.length > 0) openModal('mdlExport');
  });
  $('btnExpXlsx').addEventListener('click', () => { closeModal('mdlExport'); exportPoXlsx(); });
  $('btnExpMissingSap')?.addEventListener('click', () => { closeModal('mdlExport'); exportMissingSapRequest(); });
  $('btnExportMissingSap')?.addEventListener('click', exportMissingSapRequest);
  $('btnExpCsv').addEventListener('click', () => { closeModal('mdlExport'); exportPoCsv(); });
  $('btnShareWa').addEventListener('click', () => { closeModal('mdlExport'); shareWhatsAppSummary(); });
  $('btnExpSubmittal')?.addEventListener('click', () => { closeModal('mdlExport'); setTimeout(printTechnicalSubmittal, 100); });
  $('btnPrintPo').addEventListener('click', () => {
    closeModal('mdlExport');
    setTimeout(() => {
      const native = getNativeBridge();
      if (native && typeof native.printPage === 'function') native.printPage();
      else window.print();
    }, 120);
  });
  $('btnCopyAllSap').addEventListener('click', copyAllMatchedSapCodes);
  $('btnCopyBom')?.addEventListener('click', () => {
    const bom = estimateOrderAccessories(STATE.poRows);
    if (!bom.hasItems) return;
    const txt = `Approx. BOM — ${STATE.poSourceName || 'Order'}\nSplice Plates: ${bom.splicePlates}\nBolts & Nuts (sets): ${bom.boltsSets}\nSupport Brackets (~1.5m): ${bom.supportBrackets}\nCover Clamps: ${bom.coverClamps}\n(Site estimate — verify against spec)`;
    copyText(txt, 'BOM estimate copied ✓');
  });
  $('btnCopyPacking')?.addEventListener('click', () => {
    const txt = buildPackingSummaryText(STATE.poRows, STATE.poSourceName);
    if (txt) copyText(txt, 'Packing summary copied ✓');
  });
  $('chkAutoSyncDb')?.addEventListener('change', e => {
    STATE.prefs.autoSyncDb = Boolean(e.target.checked);
    savePrefs(STATE.prefs);
    if (STATE.activeUserUid && navigator.onLine) saveCloudPrefs(STATE.prefs).catch(() => {});
    showToast(STATE.prefs.autoSyncDb ? 'Auto-sync DB enabled ✓' : 'Manual DB updates enabled');
  });
  $('btnRefreshInsights')?.addEventListener('click', () => renderAdminInsights());
  $('btnRefreshAudit')?.addEventListener('click', () => loadAdminAuditLog());
  $('btnSaveEditHist')?.addEventListener('click', async () => {
    const id = $('ehOrderId').value;
    if (!id) return;
    const list = await getOrderHistory();
    const found = list.find(x => x.id === id);
    if (!found) return;
    const newName = ($('ehName').value || '').trim() || found.name;
    const newNotes = ($('ehNotes').value || '').trim();
    const { entry } = await updateOrderHistoryMeta(id, { name: newName, notes: newNotes, synced: false });
    if (entry && navigator.onLine && STATE.activeUserUid) {
      syncOrderToCloud(entry).then(() => updateOrderHistoryMeta(id, { synced: true })).catch(() => {});
    }
    closeModal('mdlEditHist');
    await renderHistoryList();
    showToast('Order updated ✓');
  });
  $('btnSaveTemplate')?.addEventListener('click', async () => {
    if (STATE.poRows.length === 0) {
      showToast('Load or add order items first.');
      return;
    }
    const nm = ($('tplName').value || '').trim() || STATE.poSourceName || ('Template_' + new Date().toISOString().slice(0, 10));
    const notes = ($('tplNotes').value || '').trim();
    const { list } = await saveOrderTemplate(nm, STATE.poRows, notes);
    if ($('tplNotes')) $('tplNotes').value = '';
    if (STATE.activeUserUid && navigator.onLine) saveCloudTemplates(list).catch(() => {});
    await renderTemplatesList();
    haptic(12);
    showToast(`Saved template "${nm}" ✓`);
  });
  $('tplList')?.addEventListener('click', async e => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = btn.dataset.id;
    const list = await getOrderTemplates();
    const found = list.find(x => x.id === id);
    if (btn.dataset.action === 'tpl-load' && found) {
      if (STATE.poRows.length > 0 && !await appConfirm(`Replace current order with template "${found.name}"?`, { title: 'Load Template', confirmText: 'Load', cancelText: 'Cancel' })) return;
      pushUndoSnapshot();
      STATE.poSourceName = found.name;
      STATE.poRows = structuredClone(found.rows);
      STATE.poFilter = 'ALL';
      if (STATE.dbItems.length > 0) {
        const defs = getDefs();
        STATE.poRows.forEach(r => matchRowAgainstDb(r, STATE.dbIndex, STATE.coverMode, defs.CovTH));
      }
      closeModal('mdlTemplates');
      syncPoDataChanged(true);
      showToast(`Loaded template "${found.name}" ✓`);
    } else if (btn.dataset.action === 'tpl-del' && found) {
      if (!await appConfirm(`Delete template "${found.name}"?`, { title: 'Delete Template', confirmText: 'Delete', cancelText: 'Cancel', danger: true })) return;
      const next = await deleteOrderTemplate(id);
      if (STATE.activeUserUid && navigator.onLine) saveCloudTemplates(next).catch(() => {});
      await renderTemplatesList();
      showToast('Template deleted ✓');
    }
  });
  $('btnPullCompanyDb')?.addEventListener('click', () => pullCompanyDatabase(false));
  $('btnBannerPullDb')?.addEventListener('click', () => pullCompanyDatabase(false));
  $('btnPublishCompanyDb')?.addEventListener('click', publishLocalDatabaseToCompany);
  $('btnSaveOneDrive')?.addEventListener('click', async () => {
    const url = ($('inpOneDriveUrl')?.value || '').trim();
    if (!url) {
      showToast('Paste your OneDrive / SharePoint / Google Drive Excel link first.');
      return;
    }
    setLoading(true, 'Linking & syncing OneDrive Excel...', 'Connecting via Apps Script...');
    try {
      const res = await saveAndSyncOneDriveUrl(url);
      logAdminActionSafely('LINK_ONEDRIVE', `Linked OneDrive DB (${res.fileName || 'Excel'})`).catch(() => {});
      await loadOneDriveAdminStatus();
      await pullCompanyDatabase(false, false);
      showToast(`OneDrive linked & synced (${res.fileName || 'Excel'}) ✓`);
    } catch (err) {
      await appAlert('OneDrive Sync Error:\n' + formatFirebaseError(err), 'OneDrive Sync');
    } finally {
      setLoading(false);
    }
  });
  $('btnSyncOneDriveNow')?.addEventListener('click', async () => {
    setLoading(true, 'Checking OneDrive for changes...', 'Please wait...');
    try {
      const res = await triggerOneDriveSyncNow(false);
      await loadOneDriveAdminStatus();
      if (res.updated) {
        await pullCompanyDatabase(false, true);
      } else {
        showToast('No new changes on OneDrive (already up to date) ✓');
      }
    } catch (err) {
      await appAlert('Check failed:\n' + formatFirebaseError(err), 'OneDrive Sync');
    } finally {
      setLoading(false);
    }
  });
  $('btnClearOneDrive')?.addEventListener('click', async () => {
    if (!await appConfirm('Disconnect the OneDrive auto-sync link?', { title: 'Disconnect OneDrive', confirmText: 'Disconnect', cancelText: 'Cancel', danger: true })) return;
    try {
      await clearOneDriveUrl();
      if ($('inpOneDriveUrl')) $('inpOneDriveUrl').value = '';
      logAdminActionSafely('UNLINK_ONEDRIVE', 'Disconnected OneDrive DB link').catch(() => {});
      await loadOneDriveAdminStatus();
      showToast('OneDrive link disconnected ✓');
    } catch (err) {
      showToast(formatFirebaseError(err));
    }
  });
  $('btnOpenRefGuide')?.addEventListener('click', () => openModal('mdlRefGuide'));

  // Bilingual AR / EN toggle (header + auth overlay)
  const toggleLang = () => {
    const next = getLang() === 'ar' ? 'en' : 'ar';
    applyLanguage(next);
    setGlobalLang(next);
    const submitBtn = $('btnAuthSubmit');
    if (submitBtn) {
      const isUp = $('btnAuthModeUp')?.classList.contains('active');
      submitBtn.textContent = (isUp ? t('createAccount', 'Create Account') : t('signIn', 'Sign In')) + ' →';
    }
    STATE.prefs.lang = next;
    savePrefs(STATE.prefs);
    renderBomCard();
    renderPoListOnly();
    updateCalc();
    if ($('mdlCompare')?.classList.contains('open')) renderCompareResults();
    if (STATE.userIsAdmin) {
      renderAdminInsights();
      loadAdminAuditLog().catch(() => {});
    }
    if (STATE.activeUserUid && navigator.onLine) saveCloudPrefs(STATE.prefs).catch(() => {});
  };
  $('btnLang')?.addEventListener('click', toggleLang);
  $('btnAuthLang')?.addEventListener('click', toggleLang);

  // Password visibility eye toggle delegation
  document.addEventListener('click', e => {
    const eye = e.target.closest('[data-toggle-pass]');
    if (!eye) return;
    const inp = $(eye.dataset.togglePass);
    if (!inp) return;
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    eye.textContent = show ? '🙈' : '👁️';
    eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  });

  // Defaults (smart rematch preserves explicit PO values!)
  ['defFin', 'defR', 'defL', 'defCovTh'].forEach(id => {
    $(id).addEventListener('change', () => {
      saveCurrentPrefsFromUi();
      updateDefaultsSummary();
      rematchAll(false);
    });
  });
  $('btnRematchSmart').addEventListener('click', () => rematchAll(false));
  $('btnRematchForce').addEventListener('click', async () => {
    if (STATE.poRows.length === 0) return;
    const ok = await appConfirm(
      'This will overwrite Finish / R / L / Cover TH on ALL order items (including extracted and manually edited values).\nContinue?',
      { title: '⚡ Force Defaults', confirmText: 'Yes, Force All', cancelText: 'Cancel' }
    );
    if (!ok) return;
    pushUndoSnapshot('Force Defaults');
    rematchAll(true);
  });

  document.querySelectorAll('#covModeGroup .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      STATE.coverMode = btn.dataset.mode;
      document.querySelectorAll('#covModeGroup .seg-btn').forEach(b => b.classList.toggle('active', b === btn));
      saveCurrentPrefsFromUi();
      updateDefaultsSummary();
      rematchAll(false);
    });
  });

  document.querySelectorAll('.kpi-card').forEach(card => {
    card.addEventListener('click', () => {
      STATE.poFilter = card.dataset.flt;
      STATE.poLimit = 60;
      renderPoListOnly();
    });
  });

  // Debounced PO Search (NO IndexedDB write!)
  const debouncedPoSearch = debounce(() => {
    STATE.poLimit = 60;
    renderPoListOnly();
  }, 120, { id: _poSearchTimer });
  $('poSearchQ').addEventListener('input', debouncedPoSearch);
  $('btnClearPoSearch').addEventListener('click', () => {
    $('poSearchQ').value = '';
    STATE.poLimit = 60;
    renderPoListOnly();
  });
  $('poSort').addEventListener('change', () => {
    STATE.poSort = $('poSort').value;
    renderPoListOnly();
  });

  // No-DB shortcut banner
  $('btnGoLoadDb').addEventListener('click', () => switchTab('db'));

  // Bulk PO actions
  $('btnSelAll').addEventListener('click', () => {
    let cnt = 0;
    for (const r of STATE.poRows) {
      if (!r.HasHardBlock && r.Status !== 'CHECK DIMS') {
        r.Selected = true;
        cnt++;
      }
    }
    syncPoDataChanged(false);
    showToast(`Selected ${cnt} item(s)`);
  });
  $('btnSelMissing').addEventListener('click', () => {
    for (const r of STATE.poRows) {
      if ((r.Status.startsWith('GEN') || r.Status === 'DIFF FINISH' || r.Status === 'DIFF COV TH') &&
          !r.HasHardBlock && !r.MissingW2 && r.W1 > 0 &&
          !['HARDWARE', 'LADDER', 'CCHAN', 'VE', 'VE_COV'].includes(r.CadType)) {
        r.Selected = true;
      }
    }
    syncPoDataChanged(false);
    showToast('Selected items without SAP code');
  });
  $('btnClearSel').addEventListener('click', () => {
    STATE.poRows.forEach(r => { r.Selected = false; });
    syncPoDataChanged(false);
  });
  $('btnOpenBulk').addEventListener('click', openBulkEditModal);
  $('btnApplyBulk').addEventListener('click', applyBulkEdit);
  $('btnClearOrder').addEventListener('click', async () => {
    if (STATE.poRows.length === 0) return;
    const ok = await appConfirm('Clear all items from the current order?', {
      title: '🗑️ Clear Order', confirmText: 'Clear', cancelText: 'Cancel', danger: true
    });
    if (!ok) return;
    await autoArchiveCurrentOrder();
    pushUndoSnapshot('Clear Order');
    STATE.poRows = [];
    STATE.poSourceName = '';
    $('poSearchQ').value = '';
    syncPoDataChanged(true);
    showToast('Order cleared (saved to History)', { onUndo: performUndo });
  });

  // Event Delegation: PO List
  $('poList').addEventListener('click', e => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const act = btn.dataset.action;
    const idx = Number(btn.dataset.idx);
    if (act === 'copy') copyText(btn.dataset.copy);
    else if (act === 'open-po-calc') openPoRowInCalc(idx);
    else if (act === 'open-po-db') openPoRowInDb(idx);
    else if (act === 'edit-row') openEditRow(idx);
    else if (act === 'edit-qty') openEditRow(idx, 'erQty');
    else if (act === 'quick-type') quickFixRowType(idx, btn.dataset.cad);
    else if (act === 'accept-alt') acceptSuggestedAlternative(idx);
    else if (act === 'po-load-more') { STATE.poLimit += 60; renderPoListOnly(); }
  });
  $('poList').addEventListener('change', e => {
    if (e.target.dataset.action === 'toggle-sel') {
      const idx = Number(e.target.dataset.idx);
      if (STATE.poRows[idx]) {
        STATE.poRows[idx].Selected = e.target.checked;
        schedulePersistPo();
      }
    }
  });

  // Edit Row Modal
  $('erCad').addEventListener('change', onEditRowCadChange);
  $('erCov').addEventListener('change', onEditRowCadChange);
  $('btnSaveEditRow').addEventListener('click', saveEditedRow);
  $('btnDelEditRow').addEventListener('click', deleteEditedRow);

  // Smart Order History Modal
  $('btnSaveCurToHist').addEventListener('click', async () => {
    if (STATE.poRows.length === 0) { showToast('No active order to save'); return; }
    const { entry } = await saveOrderToHistory(STATE.poSourceName, STATE.poRows);
    if (entry && navigator.onLine && STATE.activeUserUid) {
      try {
        await syncOrderToCloud(entry);
        await updateOrderHistoryMeta(entry.id, { synced: true });
        showToast('Saved & synced to cloud ✓');
      } catch {
        showToast('Saved locally (cloud sync unavailable)');
      }
    } else {
      showToast('Saved to History ✓');
    }
    haptic(12);
    await renderHistoryList();
  });
  $('btnSyncCloudOrders')?.addEventListener('click', () => syncOrdersWithCloud(false));
  $('histSearch')?.addEventListener('input', () => renderHistoryList());
  $('histStatusChips')?.addEventListener('click', e => {
    const chip = e.target.closest('[data-hist-st]');
    if (!chip) return;
    STATE.histFilterStatus = chip.dataset.histSt;
    document.querySelectorAll('#histStatusChips [data-hist-st]').forEach(c => c.classList.toggle('active', c === chip));
    renderHistoryList();
  });
  $('histList').addEventListener('change', async e => {
    const sel = e.target.closest('[data-action="hist-status"]');
    if (!sel) return;
    const id = sel.dataset.id;
    const { entry } = await updateOrderHistoryMeta(id, { status: sel.value, synced: false });
    if (entry && navigator.onLine && STATE.activeUserUid) {
      syncOrderToCloud(entry).then(() => updateOrderHistoryMeta(id, { synced: true })).catch(() => {});
    }
    renderHistoryList();
  });
  $('histList').addEventListener('click', async e => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.action === 'hist-load') {
      const list = await getOrderHistory();
      const found = list.find(x => x.id === id);
      if (found) {
        await autoArchiveCurrentOrder();
        pushUndoSnapshot('Restore from History');
        STATE.poSourceName = found.name;
        STATE.poRows = structuredClone(found.rows);
        STATE.poFilter = 'ALL';
        closeModal('mdlHistory');
        syncPoDataChanged(true);
        showToast(`Loaded "${found.name}" ✓`);
      }
    } else if (btn.dataset.action === 'hist-edit') {
      await openEditHistoryModal(id);
    } else if (btn.dataset.action === 'hist-del') {
      if (!await appConfirm('Delete this saved order?', { title: 'Delete Order', confirmText: 'Delete', cancelText: 'Cancel', danger: true })) return;
      await deleteOrderFromHistory(id);
      if (navigator.onLine && STATE.activeUserUid) deleteOrderFromCloud(id).catch(() => {});
      renderHistoryList();
    }
  });

  // Tab 2: DB Search
  $('btnClearDb').addEventListener('click', async () => {
    if (STATE.dbItems.length === 0) return;
    const ok = await appConfirm('Clear the locally saved SAP database?', {
      title: '🗑️ Clear Database', confirmText: 'Clear', cancelText: 'Cancel', danger: true
    });
    if (!ok) return;
    STATE.dbItems = [];
    STATE.dbFileName = '';
    STATE.dbStats = null;
    STATE.dbIndex = buildDbIndex([]);
    await idbSet('db_items', []);
    await idbSet('db_name', '');
    await idbSet('db_stats', null);
    await idbSet('db_cloud_ver', 0);
    if (STATE.companyDbMeta && STATE.companyDbMeta.count && $('dbUpdateBanner')) {
      const dt = STATE.companyDbMeta.updatedAt ? new Date(STATE.companyDbMeta.updatedAt).toLocaleDateString('en-GB') : '';
      $('lblDbUpdateMsg').textContent = `☁️ Company DB ready: ${STATE.companyDbMeta.count} items (${dt})`;
      $('dbUpdateBanner').hidden = false;
      $('btnTopDb')?.classList.add('has-update');
    }
    updateTopDbBadge();
    renderDbSearch();
    showToast('Saved database cleared');
  });
  $('btnResetDb').addEventListener('click', resetDbFilters);

  const debouncedDbSearch = debounce(() => {
    STATE.dbLimit = 60;
    renderDbSearch();
  }, 120, { id: _dbSearchTimer });
  $('dbQ').addEventListener('input', debouncedDbSearch);
  for (const key of DB_FACET_KEYS) {
    const sel = $(DB_FACET_DOM[key].sel);
    if (sel) sel.addEventListener('change', () => onDbFacetChange(key));
  }
  $('dbSwapW').addEventListener('change', () => {
    STATE.dbLimit = 60;
    renderDbSearch();
  });
  $('btnClearDbSearch').addEventListener('click', () => {
    $('dbQ').value = '';
    STATE.dbLimit = 60;
    renderDbSearch();
  });
  document.querySelectorAll('[data-db-preset]').forEach(chip => {
    chip.addEventListener('click', () => {
      const p = chip.dataset.dbPreset;
      const wasActive = isPresetActive(p);
      for (const k of DB_FACET_KEYS) STATE.dbFilters[k] = '';
      $('dbQ').value = '';
      $('dbSwapW').checked = false;
      if (!wasActive && DB_PRESETS[p]) {
        Object.assign(STATE.dbFilters, DB_PRESETS[p]);
      }
      STATE.dbLimit = 60;
      renderDbSearch();
    });
  });

  // Event Delegation: Removable Active Filter Chips
  $('dbActiveChips').addEventListener('click', e => {
    const chip = e.target.closest('[data-clear-facet]');
    if (!chip) return;
    const key = chip.dataset.clearFacet;
    if (key === '__Q__') {
      $('dbQ').value = '';
    } else if (DB_FACET_KEYS.includes(key)) {
      STATE.dbFilters[key] = '';
    }
    STATE.dbLimit = 60;
    renderDbSearch();
  });

  // Event Delegation: DB Live Banner (Copy Code / Add to Order / Calc on 1 Exact Match)
  $('dbMatchBanner').addEventListener('click', e => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'copy') copyText(btn.dataset.copy);
    else if (btn.dataset.action === 'add-db-po') addDbItemToOrder(btn.dataset.sap);
    else if (btn.dataset.action === 'open-db-calc') openDbItemInCalc(btn.dataset.sap);
  });

  // Event Delegation: DB Results
  $('dbResults').addEventListener('click', e => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'copy') copyText(btn.dataset.copy);
    else if (btn.dataset.action === 'add-db-po') addDbItemToOrder(btn.dataset.sap);
    else if (btn.dataset.action === 'open-db-calc') openDbItemInCalc(btn.dataset.sap);
    else if (btn.dataset.action === 'db-load-more') { STATE.dbLimit += 60; renderDbSearch(); }
  });

  // Tab 3: Calculator (auto-sync ALU & ST/SD between Product, Line, and Finish)
  $('cType').addEventListener('change', () => {
    const t = $('cType').value;
    if ($('cLine').value !== 'ALU') {
      if (t === 'SD') $('cLine').value = 'TRUNK';
      else if (t === 'ST') $('cLine').value = 'TRAY';
    }
    updateCalc();
  });
  $('cFin').addEventListener('change', () => {
    if ($('cFin').value === 'ALU' && $('cLine').value !== 'ALU') {
      $('cLine').value = 'ALU';
    }
    updateCalc();
  });
  $('cLine').addEventListener('change', () => {
    const ln = $('cLine').value;
    if (ln !== 'ALU' && $('cFin').value === 'ALU') {
      $('cFin').value = 'HDG50';
    }
    if (ln === 'TRUNK' && $('cType').value === 'ST') $('cType').value = 'SD';
    else if (ln === 'TRAY' && $('cType').value === 'SD') $('cType').value = 'ST';
    updateCalc();
  });
  ['cTH', 'cWithCov', 'cCovTh'].forEach(id => {
    $(id).addEventListener('change', updateCalc);
  });
  ['cW1', 'cW2', 'cW3', 'cH', 'cL', 'cR', 'cAng', 'cQty', 'cCustomRal'].forEach(id => {
    $(id).addEventListener('input', updateCalc);
  });
  $('btnCalcAddOrder').addEventListener('click', addCalcItemToOrder);
  $('btnCalcSearchDb').addEventListener('click', searchCalcInDb);
  $('btnCalcCopySap').addEventListener('click', () => copyText($('resSapName').textContent));

  // Tab 4: Gist Admin
  ['gUser', 'gId', 'gToken', 'gRememberTok'].forEach(id => {
    $(id).addEventListener('change', () => saveGistCfg(readGistUiCfg()));
  });
  $('btnClearGistToken').addEventListener('click', () => {
    $('gToken').value = '';
    $('gRememberTok').checked = false;
    clearGistToken();
    showToast('Token cleared from this device ✓');
  });
  $('btnGistFetch').addEventListener('click', () => fetchGistLive(false));
  $('btnGistPush').addEventListener('click', pushGistDirect);
  $('btnGistCopyOpen').addEventListener('click', copyGistTextAndOpen);
  $('chkKillAll').addEventListener('change', syncGistPreview);
  $('btnAddDev').addEventListener('click', () => openDevModal(-1));
  $('btnCopyGistRaw').addEventListener('click', () => copyText($('gistRawOut').value));
  $('btnGenPass').addEventListener('click', () => {
    $('dvPass').value = generateSecurePassword(10);
  });
  $('btnSaveDev').addEventListener('click', saveDevModal);

  // Event Delegation: Device List
  $('devList').addEventListener('click', async e => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const idx = Number(btn.dataset.idx);
    const d = STATE.gistDevices[idx];
    if (!d) return;
    const act = btn.dataset.action;
    if (act === 'dev-edit') openDevModal(idx);
    else if (act === 'dev-role') { d.role = d.role === 'USER' ? 'ADMIN' : 'USER'; renderGistDevices(); }
    else if (act === 'dev-block') { d.blocked = !d.blocked; renderGistDevices(); }
    else if (act === 'dev-creds') {
      const msg = `KAMA CAD & ERP Suite Credentials:\nUser: ${d.name || 'User'}\nDevice ID: ${d.id}\nPassword: ${d.pass || '(Master)'}\nRole: ${d.role}`;
      copyText(msg);
    } else if (act === 'dev-del') {
      const ok = await appConfirm(`Delete device ${d.id}?`, { title: 'Delete Device', confirmText: 'Delete', cancelText: 'Cancel', danger: true });
      if (ok) { STATE.gistDevices.splice(idx, 1); renderGistDevices(); }
    }
  });
}

// ---------------- Startup & Service Worker Lifecycle ----------------
window.addEventListener('pagehide', () => { if (_persistPoTimer) flushPersistPoNow(); });

function setupInstallHints() {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    STATE.deferredPrompt = e;
    $('installBar').hidden = false;
  });

  // Detect iOS Safari (no beforeinstallprompt support)
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) && !window.MSStream;
  const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  let dismissed = false;
  try { dismissed = localStorage.getItem('kama_ios_hint_dismissed') === '1'; } catch {}
  if (isIos && !isStandalone && !dismissed) {
    $('iosInstallBar').hidden = false;
  }
}

function setupServiceWorker() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (_reloadingForSw) return;
    _reloadingForSw = true;
    window.location.reload();
  });

  navigator.serviceWorker.register('./sw.js').then(reg => {
    _swRegistration = reg;
    if (reg.waiting) {
      STATE.waitingWorker = reg.waiting;
      $('swUpdateBar').hidden = false;
    }
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          STATE.waitingWorker = nw;
          $('swUpdateBar').hidden = false;
        }
      });
    });
  }).catch(() => {});
}


// ==================== FIREBASE AUTH GATE & ADMIN USERS ====================
let _authMode = 'in'; // 'in' | 'up'

function setAuthMsg(text, isOk = false, targetId = 'authMsg') {
  const el = $(targetId);
  if (!el) return;
  if (!text) {
    el.hidden = true;
    el.textContent = '';
    el.classList.remove('ok');
    return;
  }
  el.textContent = text;
  el.classList.toggle('ok', Boolean(isOk));
  el.hidden = false;
}

function maskEmailForAdmin(email) {
  const e = String(email || '').trim().toLowerCase();
  const at = e.indexOf('@');
  if (at <= 0) return '';
  const local = e.slice(0, at);
  const domain = e.slice(at + 1);
  return `${local[0]}***@${domain}`;
}

function openSetRecoveryModal(userObj) {
  if (!userObj || !userObj.uid) return;
  STATE.editingRecoveryUser = {
    uid: userObj.uid,
    email: userObj.email || '',
    name: userObj.name || ''
  };
  if ($('recTargetEmail')) $('recTargetEmail').textContent = userObj.email || '—';
  if ($('recTargetName')) $('recTargetName').textContent = userObj.name || '';
  if ($('recTargetInput')) $('recTargetInput').value = userObj.recoveryEmail || '';
  setAuthMsg('', false, 'recMsg');
  openModal('mdlSetRecovery');
}

function renderRegisteredUsers() {
  const listEl = $('usersList');
  const cntEl = $('lblUsersCnt');
  if (!listEl) return;
  const allUsers = Array.isArray(STATE.registeredUsers) ? STATE.registeredUsers : [];
  if (cntEl) cntEl.textContent = String(allUsers.length);

  const q = ($('userSearch') ? $('userSearch').value : '').trim().toLowerCase();
  const users = q
    ? allUsers.filter(u => {
        const hay = `${u.email || ''} ${u.name || ''} ${u.role || ''} ${u.blocked ? 'blocked' : ''}`.toLowerCase();
        return hay.includes(q);
      })
    : allUsers;

  if (users.length === 0) {
    listEl.innerHTML = `<div class="muted" style="padding:8px;">${q ? 'No matching users found.' : 'No registered users yet.'}</div>`;
    return;
  }

  const viewerIsMain = Boolean(STATE.isMainAdmin);
  listEl.innerHTML = users.map(u => {
    const isMain = isMainAdminEmail(u.email);
    const isAdm = isMain || String(u.role || '').toUpperCase() === 'ADMIN';
    const isBlk = Boolean(u.blocked);
    const lastDt = u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : '—';

    let badge = '<span class="badge b-info">USER</span>';
    if (isMain) badge = '<span class="badge b-ok">MAIN ADMIN</span>';
    else if (isBlk) badge = '<span class="badge b-bad">BLOCKED</span>';
    else if (isAdm) badge = '<span class="badge b-ok">ADMIN</span>';

    const btns = [];
    if (!isMain) {
      if (viewerIsMain || !isAdm) {
        btns.push(`<button type="button" class="btn btn-sm ${isBlk ? 'btn-green' : 'btn-red'}" data-user-toggle="${escHtml(u.uid)}" data-user-email="${escHtml(u.email || '')}" data-blocked="${isBlk ? '1' : '0'}">${isBlk ? 'Unblock' : 'Block'}</button>`);
        btns.push(`<button type="button" class="btn btn-sm btn-amber" data-user-recovery="${escHtml(u.uid)}" title="Add or edit personal recovery email">📧 Recovery</button>`);
      }
      if (viewerIsMain) {
        const nextRole = isAdm ? 'USER' : 'ADMIN';
        btns.push(`<button type="button" class="btn btn-sm btn-sky" data-user-role="${escHtml(u.uid)}" data-next-role="${nextRole}">${isAdm ? '⬇ Remove Admin' : '⭐ Make Admin'}</button>`);
        btns.push(`<button type="button" class="btn btn-sm btn-red" data-user-delete="${escHtml(u.uid)}" data-user-email="${escHtml(u.email || '')}" title="Delete user">🗑️</button>`);
      }
    }

    const recMask = maskEmailForAdmin(u.recoveryEmail);
    const recHtml = recMask ? ` • Recovery: ${escHtml(recMask)}` : '';
    return `<div class="user-row ${isBlk ? 'blocked' : ''}">
      <div class="user-meta">
        <div class="user-head">
          <span class="user-email">${escHtml(u.email || '')}</span>
          ${badge}
        </div>
        <div class="user-sub">${escHtml(u.name || '')}${recHtml} • Last login: ${escHtml(lastDt)}</div>
      </div>
      ${btns.length ? `<div class="user-actions">${btns.join('')}</div>` : ''}
    </div>`;
  }).join('');
}

function renderResetRequests() {
  const listEl = $('resetReqsList');
  const cntEl = $('lblResetCnt');
  if (!listEl) return;
  const reqs = Array.isArray(STATE.resetRequests) ? STATE.resetRequests : [];
  const pendingCnt = reqs.filter(r => r.status === 'pending').length;
  if (cntEl) cntEl.textContent = String(pendingCnt);
  const navBadge = $('lblNavAdminBadge');
  if (navBadge) {
    navBadge.textContent = pendingCnt > 99 ? '99+' : String(pendingCnt);
    navBadge.hidden = pendingCnt <= 0;
  }

  if (reqs.length === 0) {
    listEl.innerHTML = '<div class="muted" style="padding:8px;">No password reset requests.</div>';
    return;
  }

  listEl.innerHTML = reqs.map(r => {
    const isPend = r.status === 'pending';
    const dt = r.createdAt ? new Date(r.createdAt).toLocaleString() : '—';
    const badge = isPend
      ? '<span class="badge b-warn">PENDING</span>'
      : '<span class="badge b-ok">DONE</span>';
    return `<div class="user-row ${isPend ? '' : 'blocked'}">
      <div class="user-meta">
        <div class="user-head">
          <span class="user-email">${escHtml(r.email || '')}</span>
          ${badge}
        </div>
        <div class="user-sub">${escHtml(r.note || 'Password reset requested')} • ${escHtml(dt)}</div>
      </div>
      <div class="user-actions">
        <button type="button" class="btn btn-sm btn-sky" data-reset-resend="${escHtml(r.email || '')}">🔄 Resend</button>
        <button type="button" class="btn btn-sm btn-amber" data-reset-recovery="${escHtml(r.email || '')}">📧 Set Recovery</button>
        <button type="button" class="btn btn-sm" data-reset-mail="${escHtml(r.email || '')}">✉️ Email</button>
        ${isPend ? `<button type="button" class="btn btn-sm btn-green" data-reset-done="${escHtml(r.id)}">✓ Done</button>` : ''}
        <button type="button" class="btn btn-sm btn-red" data-reset-del="${escHtml(r.id)}" title="Delete request">🗑️</button>
      </div>
    </div>`;
  }).join('');
}

async function applyAuthenticatedUserStorage(uid) {
  setActiveStorageUser(uid);
  STATE.activeUserUid = uid;
  STATE.prefs = loadPrefs();
  applyTheme(STATE.prefs.theme);
  applyLanguage(STATE.prefs.lang || getGlobalLang());
  $('defFin').value = STATE.prefs.defFin || 'HDG50';
  $('defR').value = String(STATE.prefs.defR || 200);
  $('defL').value = String(STATE.prefs.defL || 3000);
  $('defCovTh').value = String(STATE.prefs.defCovTh || 0);
  if ($('chkAutoSyncDb')) $('chkAutoSyncDb').checked = STATE.prefs.autoSyncDb !== false;
  STATE.coverMode = STATE.prefs.coverMode || 'AUTO';
  document.querySelectorAll('#covModeGroup .seg-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.mode === STATE.coverMode);
  });
  updateDefaultsSummary();
  const { rows, sourceName } = await loadCurrentPo();
  STATE.poRows = rows;
  STATE.poSourceName = sourceName;
  STATE.undoStack = [];
  syncPoDataChanged(true);
  if (!window.location.hash && STATE.prefs.lastTab) {
    switchTab(STATE.prefs.lastTab);
  }
  // Background: pull cloud prefs, sync orders, check centralized company DB & shared WhatsApp file
  if (navigator.onLine) {
    fetchCloudPrefs().then(cp => {
      if (cp) {
        STATE.prefs = { ...STATE.prefs, ...cp };
        savePrefs(STATE.prefs);
        if ($('chkAutoSyncDb')) $('chkAutoSyncDb').checked = STATE.prefs.autoSyncDb !== false;
        applyTheme(STATE.prefs.theme);
        const syncedLang = STATE.prefs.lang || 'en';
        applyLanguage(syncedLang);
        setGlobalLang(syncedLang);
      }
    }).catch(() => {});
    syncOrdersWithCloud(true).catch(() => {});
    syncTemplatesFromCloud().catch(() => {});
    checkCompanyDbUpdates().catch(() => {});
  }
  checkSharedInboxFile().catch(() => {});
}

async function loadResetRequests() {
  const listEl = $('resetReqsList');
  if (!listEl) return;
  listEl.innerHTML = '<div class="muted" style="padding:8px;">Loading requests...</div>';
  try {
    STATE.resetRequests = await fetchPasswordResetRequests();
    renderResetRequests();
  } catch (err) {
    listEl.innerHTML = `<div class="muted" style="padding:8px;">${escHtml(formatFirebaseError(err))}</div>`;
  }
}

async function loadRegisteredUsers() {
  const listEl = $('usersList');
  if (!listEl) return;
  listEl.innerHTML = '<div class="muted" style="padding:8px;">Loading users...</div>';
  try {
    STATE.registeredUsers = await fetchAllRegisteredUsers();
    renderRegisteredUsers();
    renderAdminInsights().catch(() => {});
  } catch (err) {
    listEl.innerHTML = `<div class="muted" style="padding:8px;">${escHtml(formatFirebaseError(err))}</div>`;
  }
}

function populateAccountModalUi() {
  if ($('accEmailLabel')) $('accEmailLabel').textContent = STATE.userEmail || '—';
  const roleEl = $('accRoleLabel');
  if (roleEl) {
    if (STATE.isMainAdmin) {
      roleEl.textContent = 'MAIN ADMIN';
      roleEl.className = 'badge b-ok';
    } else if (STATE.userIsAdmin) {
      roleEl.textContent = 'ADMIN';
      roleEl.className = 'badge b-ok';
    } else {
      roleEl.textContent = 'USER';
      roleEl.className = 'badge b-info';
    }
  }
  if ($('accRecoveryEmail')) $('accRecoveryEmail').value = STATE.recoveryEmail || '';
  if ($('accCurPass')) $('accCurPass').value = '';
  if ($('accNewPass')) $('accNewPass').value = '';
  if ($('accPassSection')) $('accPassSection').hidden = !STATE.userHasPasswordProvider;
  if ($('accGoogleOnlyNote')) $('accGoogleOnlyNote').hidden = STATE.userHasPasswordProvider;
  setAuthMsg('', false, 'accMsg');
}

function applyAuthStateUi(state) {
  const overlay = $('authOverlay');
  const formView = $('authFormView');
  const signOutBtn = $('btnSignOut');
  const accountBtn = $('btnAccount');

  STATE.isMainAdmin = Boolean(state.isMainAdmin);
  STATE.userIsAdmin = Boolean(state.isAdmin);

  if (state.status === 'authenticated') {
    const labelEmail = state.email || (state.user && state.user.email) || 'Company User';
    const uid = (state.user && state.user.uid) || labelEmail;
    const providers = (state.user && Array.isArray(state.user.providerData)) ? state.user.providerData : [];
    STATE.userEmail = labelEmail;
    STATE.recoveryEmail = String(state.recoveryEmail || '');
    STATE.userHasPasswordProvider = providers.some(p => p && p.providerId === 'password');

    overlay.hidden = true;
    signOutBtn.hidden = false;
    if (accountBtn) {
      accountBtn.hidden = false;
      accountBtn.title = `My Account (${labelEmail})`;
    }
    signOutBtn.title = `Sign out (${labelEmail})`;
    applyAdminVisibility(state.isAdmin);
    if (STATE.activeUserUid !== uid) {
      applyAuthenticatedUserStorage(uid).catch(() => {});
    }
    if (state.isAdmin) {
      loadRegisteredUsers();
      loadResetRequests();
      renderAdminInsights().catch(() => {});
      loadAdminAuditLog().catch(() => {});
      loadOneDriveAdminStatus().catch(() => {});
    }
    return;
  }

  setActiveStorageUser('anon');
  STATE.activeUserUid = '';
  STATE.poRows = [];
  STATE.poSourceName = '';
  STATE.undoStack = [];
  STATE.userEmail = '';
  STATE.recoveryEmail = '';
  STATE.userHasPasswordProvider = false;
  STATE.editingRecoveryUser = null;
  const navBadge = $('lblNavAdminBadge');
  if (navBadge) navBadge.hidden = true;
  closeModal('mdlAccount');
  closeModal('mdlSetRecovery');
  applyAdminVisibility(false);
  syncPoDataChanged(true);
  signOutBtn.hidden = true;
  if (accountBtn) accountBtn.hidden = true;
  if ($('authPass')) $('authPass').value = '';
  if ($('authEmail')) $('authEmail').value = '';
  if ($('authRememberMe')) $('authRememberMe').checked = isRememberMeEnabled();
  overlay.hidden = false;
  formView.hidden = false;
  if (state.error) setAuthMsg(state.error, false, 'authMsg');
}

function setupAuthGate() {
  if (getNativeBridge()) {
    if ($('authAdminDivider')) $('authAdminDivider').hidden = true;
    if ($('btnAdminGoogle')) $('btnAdminGoogle').hidden = true;
    if ($('installBar')) $('installBar').hidden = true;
    if ($('iosInstallBar')) $('iosInstallBar').hidden = true;
  }
  if ($('authRememberMe')) $('authRememberMe').checked = isRememberMeEnabled();

  const showOtpPanel = on => {
    $('authMainFields').hidden = Boolean(on);
    $('authOtpPanel').hidden = !on;
    if (on) {
      $('authOtpCode').value = '';
      $('authOtpNewPass').value = '';
      setTimeout(() => $('authOtpCode').focus(), 40);
    }
  };

  const setAuthMode = mode => {
    _authMode = mode === 'up' ? 'up' : 'in';
    const isUp = _authMode === 'up';
    showOtpPanel(false);
    $('btnAuthModeIn').classList.toggle('active', !isUp);
    $('btnAuthModeUp').classList.toggle('active', isUp);
    $('authNameWrap').hidden = !isUp;
    $('authRecoveryWrap').hidden = !isUp;
    if ($('authRememberWrap')) $('authRememberWrap').hidden = isUp;
    $('btnAuthForgot').hidden = isUp;
    $('btnAuthSubmit').textContent = (isUp ? t('createAccount', 'Create Account') : t('signIn', 'Sign In')) + ' →';
    $('authPass').setAttribute('autocomplete', isUp ? 'new-password' : 'current-password');
    $('authResetHelp').hidden = true;
    setAuthMsg('');
  };

  $('btnAuthModeIn').addEventListener('click', () => setAuthMode('in'));
  $('btnAuthModeUp').addEventListener('click', () => setAuthMode('up'));

  // 1) Email + Password Sign In or Create Account (optional personal recovery email + Remember Me)
  const submitAuth = async () => {
    const email = $('authEmail').value.trim();
    const pass = $('authPass').value;
    const rememberMe = Boolean($('authRememberMe')?.checked);
    setAuthMsg('');
    $('authResetHelp').hidden = true;
    $('btnAuthSubmit').disabled = true;
    try {
      if (_authMode === 'up') {
        const name = $('authName').value.trim();
        const recoveryEmail = $('authRecoveryEmail').value.trim();
        await signUpCompanyUser(email, pass, name, recoveryEmail, false);
      } else {
        await signInCompanyUser(email, pass, rememberMe);
      }
    } catch (err) {
      setAuthMsg(formatFirebaseError(err), false);
    } finally {
      $('btnAuthSubmit').disabled = false;
    }
  };

  $('btnAuthSubmit').addEventListener('click', submitAuth);
  ['authName', 'authEmail', 'authPass', 'authRecoveryEmail'].forEach(id => {
    $(id).addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitAuth();
      }
    });
  });

  // 2) Optional Admin Quick Sign In via Google (1-tap, free on Spark Plan)
  $('btnAdminGoogle').addEventListener('click', async () => {
    setAuthMsg('');
    $('authResetHelp').hidden = true;
    $('btnAdminGoogle').disabled = true;
    try {
      await signInWithGoogleAdmin(Boolean($('authRememberMe')?.checked));
    } catch (err) {
      setAuthMsg(formatFirebaseError(err), false);
    } finally {
      $('btnAdminGoogle').disabled = false;
    }
  });

  // 3) Forgot Password — v4.0.0 Plain-Text 6-Digit OTP via Apps Script (no links/HTML)
  const requestResetCode = async triggerBtn => {
    const email = $('authEmail').value.trim();
    setAuthMsg('');
    if (triggerBtn) triggerBtn.disabled = true;
    try {
      const res = await sendCompanyPasswordReset(email);
      if (res && res.via === 'gmail_backend' && res.mode === 'otp') {
        showOtpPanel(true);
        if (res.sentToRecovery) {
          setAuthMsg('6-digit code sent to your personal recovery email ✓ Enter it below with your new password.', true);
          $('authResetHelp').hidden = true;
        } else {
          setAuthMsg(`6-digit code sent from ${MAIN_ADMIN_EMAIL} ✓ Check Inbox & Junk/Quarantine, then enter it below.`, true);
          $('authResetHelp').hidden = false;
        }
      } else if (res && res.via === 'gmail_backend') {
        if (res.sentToRecovery) {
          setAuthMsg(`Reset link sent from ${MAIN_ADMIN_EMAIL} to your personal recovery email ✓ Check your Inbox & Spam folder.`, true);
          $('authResetHelp').hidden = true;
        } else {
          setAuthMsg(`Reset link sent from ${MAIN_ADMIN_EMAIL} ✓ Check Inbox & Junk/Quarantine.`, true);
          $('authResetHelp').hidden = false;
        }
      } else {
        setAuthMsg('Reset request sent via Firebase. Check Inbox & Junk/Quarantine.', true);
        $('authResetHelp').hidden = false;
      }
    } catch (err) {
      setAuthMsg(formatFirebaseError(err), false);
      if (email) $('authResetHelp').hidden = false;
    } finally {
      if (triggerBtn) triggerBtn.disabled = false;
    }
  };

  $('btnAuthForgot').addEventListener('click', () => requestResetCode($('btnAuthForgot')));
  $('btnOtpResend').addEventListener('click', () => requestResetCode($('btnOtpResend')));
  $('btnOtpCancel').addEventListener('click', () => setAuthMode('in'));

  $('authOtpCode').addEventListener('input', e => {
    e.target.value = String(e.target.value || '').replace(/\D/g, '').slice(0, 6);
  });

  const submitVerifyOtp = async () => {
    const email = $('authEmail').value.trim();
    const code = $('authOtpCode').value.trim();
    const newPass = $('authOtpNewPass').value;
    const btn = $('btnVerifyOtp');
    setAuthMsg('');
    btn.disabled = true;
    try {
      await confirmPasswordResetOtp(email, code, newPass);
      showOtpPanel(false);
      $('authResetHelp').hidden = true;
      $('authPass').value = newPass;
      try {
        await signInCompanyUser(email, newPass);
      } catch {
        setAuthMsg('Password updated ✓ Tap Sign In to continue.', true);
      }
    } catch (err) {
      setAuthMsg(formatFirebaseError(err), false);
    } finally {
      btn.disabled = false;
    }
  };

  $('btnVerifyOtp').addEventListener('click', submitVerifyOtp);
  ['authOtpCode', 'authOtpNewPass'].forEach(id => {
    $(id).addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitVerifyOtp();
      }
    });
  });

  $('btnAuthNotifyAdmin').addEventListener('click', async () => {
    const email = $('authEmail').value.trim();
    const btn = $('btnAuthNotifyAdmin');
    btn.disabled = true;
    try {
      await submitPasswordResetRequest(email, 'User requested password reset help');
      setAuthMsg('Your request has been sent to the Admin panel ✓ You can also email Admin directly below.', true);
    } catch (err) {
      const code = String((err && err.code) || '').toLowerCase();
      if (code.includes('permission-denied')) {
        setAuthMsg('Please tap "Email Admin" below to send your reset request directly to ' + MAIN_ADMIN_EMAIL + '.', false);
      } else {
        setAuthMsg(formatFirebaseError(err), false);
      }
    } finally {
      btn.disabled = false;
    }
  });

  $('btnAuthEmailAdmin').addEventListener('click', () => {
    const email = $('authEmail').value.trim();
    const subject = encodeURIComponent(`KAMA Mobile APP - Password Reset Request (${email || 'User'})`);
    const body = encodeURIComponent(
      `Hello Admin,\n\nI did not receive the password reset email.\nAccount email: ${email || '(enter your email)'}\n\nPlease help reset my password.\nThank you.`
    );
    window.location.href = `mailto:${MAIN_ADMIN_EMAIL}?subject=${subject}&body=${body}`;
  });

  $('btnAuthClearCache').addEventListener('click', async () => {
    const btn = $('btnAuthClearCache');
    btn.disabled = true;
    setAuthMsg('Clearing cache and checking for updates...', true);
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(r => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
    } catch {}
    window.location.reload();
  });

  // 4) My Account Modal (Recovery Email & Password Change)
  const accountBtn = $('btnAccount');
  if (accountBtn) {
    accountBtn.addEventListener('click', () => {
      populateAccountModalUi();
      openModal('mdlAccount');
    });
  }

  $('btnSaveRecoveryEmail').addEventListener('click', async () => {
    const btn = $('btnSaveRecoveryEmail');
    const val = $('accRecoveryEmail').value.trim();
    setAuthMsg('', false, 'accMsg');
    btn.disabled = true;
    try {
      const saved = await updateMyRecoveryEmail(val);
      STATE.recoveryEmail = saved;
      $('accRecoveryEmail').value = saved;
      setAuthMsg(
        saved
          ? `Recovery email saved (${saved}) ✓ Future password resets will go here.`
          : 'Recovery email cleared.',
        true,
        'accMsg'
      );
      if (STATE.userIsAdmin) loadRegisteredUsers();
    } catch (err) {
      setAuthMsg(formatFirebaseError(err), false, 'accMsg');
    } finally {
      btn.disabled = false;
    }
  });

  $('btnChangePassword').addEventListener('click', async () => {
    const btn = $('btnChangePassword');
    const curPass = $('accCurPass').value;
    const newPass = $('accNewPass').value;
    setAuthMsg('', false, 'accMsg');
    btn.disabled = true;
    try {
      await changeMyPassword(curPass, newPass);
      $('accCurPass').value = '';
      $('accNewPass').value = '';
      setAuthMsg('Password updated successfully ✓', true, 'accMsg');
    } catch (err) {
      setAuthMsg(formatFirebaseError(err), false, 'accMsg');
    } finally {
      btn.disabled = false;
    }
  });

  $('userSearch').addEventListener('input', () => renderRegisteredUsers());

  $('btnSignOut').addEventListener('click', async () => {
    const ok = await appConfirm('Sign out of kama Mobile APP?', { title: 'Sign Out', confirmText: 'Sign Out', cancelText: 'Cancel' });
    if (ok) await signOutCompanyUser();
  });

  $('btnRefreshUsers').addEventListener('click', () => loadRegisteredUsers());
  $('btnRefreshResets').addEventListener('click', () => loadResetRequests());

  const saveUserRecovery = async (sendNow = false) => {
    const target = STATE.editingRecoveryUser;
    if (!target || !target.uid) return;
    const val = $('recTargetInput').value.trim();
    if (sendNow && !val) {
      setAuthMsg('Enter a personal recovery email first before sending.', false, 'recMsg');
      return;
    }
    const saveBtn = $('btnSaveUserRecovery');
    const sendBtn = $('btnSaveAndSendUserRecovery');
    setAuthMsg('', false, 'recMsg');
    saveBtn.disabled = true;
    sendBtn.disabled = true;
    try {
      const saved = await updateUserRecoveryEmail(target.uid, val);
      logAdminActionSafely('SET_RECOVERY', `Updated recovery email for ${target.email}`).catch(() => {});
      await loadRegisteredUsers();
      if (sendNow) {
        const res = await sendCompanyPasswordReset(target.email);
        const kind = res && res.mode === 'otp' ? 'reset code' : 'reset link';
        if (res && res.via === 'gmail_backend' && res.sentToRecovery) {
          setAuthMsg(`Saved (${saved}) and sent ${kind} to ${saved} ✓`, true, 'recMsg');
        } else {
          setAuthMsg(`Saved (${saved}) and triggered ${kind} for ${target.email} ✓`, true, 'recMsg');
        }
        showToast(`Recovery email saved & reset sent ✓`);
      } else {
        setAuthMsg(saved ? `Recovery email saved (${saved}) ✓` : 'Recovery email cleared.', true, 'recMsg');
        showToast(saved ? 'Recovery email saved ✓' : 'Recovery email cleared');
      }
    } catch (err) {
      setAuthMsg(formatFirebaseError(err), false, 'recMsg');
    } finally {
      saveBtn.disabled = false;
      sendBtn.disabled = false;
    }
  };
  $('btnSaveUserRecovery').addEventListener('click', () => saveUserRecovery(false));
  $('btnSaveAndSendUserRecovery').addEventListener('click', () => saveUserRecovery(true));
  $('recTargetInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveUserRecovery(false);
    }
  });

  $('resetReqsList').addEventListener('click', async e => {
    const recBtn = e.target.closest('[data-reset-recovery]');
    if (recBtn) {
      const targetEmail = String(recBtn.dataset.resetRecovery || '').trim().toLowerCase();
      const users = Array.isArray(STATE.registeredUsers) ? STATE.registeredUsers : [];
      const found = users.find(u => String(u.email || '').trim().toLowerCase() === targetEmail);
      if (found) {
        openSetRecoveryModal(found);
      } else {
        showToast('User profile not found yet in Registered Users — tap Refresh.');
      }
      return;
    }
    const resendBtn = e.target.closest('[data-reset-resend]');
    if (resendBtn) {
      const targetEmail = resendBtn.dataset.resetResend;
      resendBtn.disabled = true;
      try {
        const res = await sendCompanyPasswordReset(targetEmail);
        if (res && res.via === 'gmail_backend' && res.sentToRecovery) {
          showToast(`Reset link sent to recovery email for ${targetEmail} ✓`);
        } else {
          showToast(`Reset email triggered for ${targetEmail} ✓`);
        }
      } catch (err) {
        showToast(formatFirebaseError(err));
      } finally {
        resendBtn.disabled = false;
      }
      return;
    }
    const mailBtn = e.target.closest('[data-reset-mail]');
    if (mailBtn) {
      const targetEmail = mailBtn.dataset.resetMail;
      const subj = encodeURIComponent('KAMA Mobile APP - Password Reset Help');
      const body = encodeURIComponent(`Hello,\n\nWe received your password reset request for ${targetEmail}.\nPlease check your Junk/Quarantine or reply here so we can assist.\n\nRegards,\nKAMA Admin`);
      window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(targetEmail)}&su=${subj}&body=${body}`, '_blank', 'noopener,noreferrer');
      return;
    }
    const doneBtn = e.target.closest('[data-reset-done]');
    if (doneBtn) {
      doneBtn.disabled = true;
      try {
        await markResetRequestDone(doneBtn.dataset.resetDone);
        showToast('Marked as done ✓');
        await loadResetRequests();
      } catch (err) {
        showToast(formatFirebaseError(err));
        doneBtn.disabled = false;
      }
      return;
    }
    const delReqBtn = e.target.closest('[data-reset-del]');
    if (delReqBtn) {
      delReqBtn.disabled = true;
      try {
        await deleteResetRequest(delReqBtn.dataset.resetDel);
        showToast('Request removed ✓');
        await loadResetRequests();
      } catch (err) {
        showToast(formatFirebaseError(err));
        delReqBtn.disabled = false;
      }
    }
  });

  $('usersList').addEventListener('click', async e => {
    const recBtn = e.target.closest('[data-user-recovery]');
    if (recBtn) {
      const uid = recBtn.dataset.userRecovery;
      const users = Array.isArray(STATE.registeredUsers) ? STATE.registeredUsers : [];
      const found = users.find(u => u.uid === uid);
      if (found) openSetRecoveryModal(found);
      return;
    }
    const roleBtn = e.target.closest('[data-user-role]');
    if (roleBtn) {
      const uid = roleBtn.dataset.userRole;
      const nextRole = roleBtn.dataset.nextRole;
      roleBtn.disabled = true;
      try {
        await setUserRoleStatus(uid, nextRole);
        const roleEmail = (Array.isArray(STATE.registeredUsers) && STATE.registeredUsers.find(u => u.uid === uid)?.email) || uid;
        logAdminActionSafely('SET_ROLE', `Set ${roleEmail} to ${nextRole}`).catch(() => {});
        showToast(nextRole === 'ADMIN' ? 'User promoted to ADMIN ✓' : 'Admin removed (set to USER) ✓');
        await loadRegisteredUsers();
      } catch (err) {
        showToast(formatFirebaseError(err));
        roleBtn.disabled = false;
      }
      return;
    }
    const delBtn = e.target.closest('[data-user-delete]');
    if (delBtn) {
      const uid = delBtn.dataset.userDelete;
      const uEmail = delBtn.dataset.userEmail || 'this user';
      const ok = await appConfirm(`Delete ${uEmail} from the app? They will lose access immediately and require approval again if they sign in.`, {
        title: 'Delete User',
        confirmText: 'Delete',
        cancelText: 'Cancel'
      });
      if (!ok) return;
      delBtn.disabled = true;
      try {
        await deleteUserRecord(uid);
        logAdminActionSafely('DELETE_USER', `Deleted user record ${uEmail}`).catch(() => {});
        showToast('User deleted ✓');
        await loadRegisteredUsers();
      } catch (err) {
        showToast(formatFirebaseError(err));
        delBtn.disabled = false;
      }
      return;
    }
    const blkBtn = e.target.closest('[data-user-toggle]');
    if (!blkBtn) return;
    const uid = blkBtn.dataset.userToggle;
    const currentlyBlocked = blkBtn.dataset.blocked === '1';
    blkBtn.disabled = true;
    try {
      await setUserBlockedStatus(uid, !currentlyBlocked);
      const blkEmail = (Array.isArray(STATE.registeredUsers) && STATE.registeredUsers.find(u => u.uid === uid)?.email) || uid;
      logAdminActionSafely(currentlyBlocked ? 'UNBLOCK_USER' : 'BLOCK_USER', `${currentlyBlocked ? 'Unblocked' : 'Blocked'} ${blkEmail}`).catch(() => {});
      showToast(currentlyBlocked ? 'User unblocked ✓' : 'User blocked ✓');
      await loadRegisteredUsers();
    } catch (err) {
      showToast(formatFirebaseError(err));
      blkBtn.disabled = false;
    }
  });

  initFirebaseAuth(state => applyAuthStateUi(state));
}

async function init() {
  applyTheme(STATE.prefs.theme);
  applyLanguage(getGlobalLang());
  if ($('btnAuthSubmit')) $('btnAuthSubmit').textContent = t('signIn', 'Sign In') + ' →';
  populateCatalogControls();
  applyAdminVisibility(false);
  setupAuthGate();

  // Restore user preferences
  $('defFin').value = STATE.prefs.defFin || 'HDG50';
  $('defR').value = String(STATE.prefs.defR || 200);
  $('defL').value = String(STATE.prefs.defL || 3000);
  $('defCovTh').value = String(STATE.prefs.defCovTh || 0);
  if ($('chkAutoSyncDb')) $('chkAutoSyncDb').checked = STATE.prefs.autoSyncDb !== false;
  STATE.coverMode = STATE.prefs.coverMode || 'AUTO';
  document.querySelectorAll('#covModeGroup .seg-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.mode === STATE.coverMode);
  });

  // Restore Gist configuration
  const gcfg = loadGistCfg();
  $('gUser').value = gcfg.user;
  $('gId').value = gcfg.id;
  $('gToken').value = gcfg.token;
  $('gRememberTok').checked = gcfg.rememberToken;

  updateDefaultsSummary();
  bindEvents();
  setupInstallHints();
  updateCalc();
  applyTabFromUrl();
  window.addEventListener('hashchange', applyTabFromUrl);

  // Restore shared offline SAP DB (per-user POs load strictly after sign-in!)
  try {
    const [savedDb, savedNm, savedStats] = await Promise.all([
      idbGet('db_items'),
      idbGet('db_name'),
      idbGet('db_stats')
    ]);
    if (Array.isArray(savedDb) && savedDb.length > 0) {
      STATE.dbItems = savedDb;
      STATE.dbFileName = savedNm || 'Data Base.xlsx';
      STATE.dbStats = savedStats || null;
      rebuildDbIndexAndEnsureHay();
    }
  } catch {}

  updateTopDbBadge();
  renderDbSearch();
  syncPoDataChanged(true);
  renderGistDevices();

  const updNet = () => {
    const onlineText = getNativeBridge()
      ? (getLang() === 'ar' ? 'متصل • تطبيق' : 'Online • App')
      : t('netOnline', 'Online • PWA');
    $('lblNetMode').textContent = navigator.onLine ? onlineText : t('netOffline', 'Offline Mode');
  };
  window.addEventListener('online', updNet);
  window.addEventListener('offline', updNet);
  updNet();

  window.addEventListener('beforeunload', () => {
    if (_persistPoTimer) flushPersistPoNow();
  });

  setupServiceWorker();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine && _swRegistration) {
      _swRegistration.update().catch(() => {});
    }
  });
}

// Module scripts execute deferred, so DOM & deferred vendor scripts are ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

// Expose version diagnostic safely
window.__KAMA_APP_VERSION = APP_VERSION;
