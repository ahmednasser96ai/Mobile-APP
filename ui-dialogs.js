// ============================================================================
// KAMA CAD & ERP MOBILE PRO v1.0.13 — Accessible Dialogs, Loader & Undo Toast
// ============================================================================

let _toastTimer = null;
let _undoHandler = null;

export function showToast(msg, opts = {}) {
  const el = document.getElementById('toast');
  const txtEl = document.getElementById('toastMsg');
  const undoBtn = document.getElementById('toastUndoBtn');
  if (!el || !txtEl) return;

  txtEl.textContent = msg;
  if (opts.onUndo && undoBtn) {
    _undoHandler = opts.onUndo;
    undoBtn.hidden = false;
  } else if (undoBtn) {
    _undoHandler = null;
    undoBtn.hidden = true;
  }
  el.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => {
    el.classList.remove('show');
    _undoHandler = null;
  }, opts.duration || (opts.onUndo ? 5500 : 2900));
}

export function triggerToastUndo() {
  if (typeof _undoHandler === 'function') {
    const fn = _undoHandler;
    _undoHandler = null;
    document.getElementById('toast')?.classList.remove('show');
    clearTimeout(_toastTimer);
    fn();
  }
}

export function setLoading(visible, msg = 'Processing...', sub = '') {
  const ov = document.getElementById('loadingOverlay');
  if (!ov) return;
  document.getElementById('loadingText').textContent = msg;
  document.getElementById('loadingSub').textContent = sub;
  ov.classList.toggle('open', Boolean(visible));
  ov.setAttribute('aria-hidden', visible ? 'false' : 'true');
}

export function showDialog({ title = 'Notice', message = '', confirmText = 'OK', cancelText = null, danger = false }) {
  return new Promise(resolve => {
    const bg = document.getElementById('mdlConfirm');
    const titleEl = document.getElementById('cfTitle');
    const msgEl = document.getElementById('cfMessage');
    const okBtn = document.getElementById('cfOk');
    const cancelBtn = document.getElementById('cfCancel');

    titleEl.textContent = title;
    msgEl.textContent = message;
    okBtn.textContent = confirmText;
    okBtn.className = 'btn ' + (danger ? 'btn-red-solid' : 'btn-sky');
    okBtn.style.flex = '1';

    if (cancelText) {
      cancelBtn.textContent = cancelText;
      cancelBtn.hidden = false;
    } else {
      cancelBtn.hidden = true;
    }

    const cleanup = result => {
      bg.classList.remove('open');
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      bg.removeEventListener('click', onBg);
      document.removeEventListener('keydown', onKey);
      resolve(result);
    };
    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);
    const onBg = e => { if (e.target === bg && cancelText) cleanup(false); else if (e.target === bg) cleanup(true); };
    const onKey = e => {
      if (e.key === 'Escape') cleanup(cancelText ? false : true);
    };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    bg.addEventListener('click', onBg);
    document.addEventListener('keydown', onKey);

    bg.classList.add('open');
    okBtn.focus();
  });
}

export function appAlert(message, title = 'Notice') {
  return showDialog({ title, message, confirmText: 'OK', cancelText: null });
}

export function appConfirm(message, { title = 'Confirm', confirmText = 'Confirm', cancelText = 'Cancel', danger = false } = {}) {
  return showDialog({ title, message, confirmText, cancelText, danger });
}

export function showSheetPicker(sheetNames, suggestedIdx = 0) {
  return new Promise(resolve => {
    const bg = document.getElementById('mdlSheetPicker');
    const list = document.getElementById('sheetPickerList');
    const closeBtn = document.getElementById('sheetPickerClose');
    list.innerHTML = '';

    const cleanup = val => {
      bg.classList.remove('open');
      closeBtn.removeEventListener('click', onCancel);
      bg.removeEventListener('click', onBg);
      document.removeEventListener('keydown', onKey);
      resolve(val);
    };
    const onCancel = () => cleanup(null);
    const onBg = e => { if (e.target === bg) cleanup(null); };
    const onKey = e => { if (e.key === 'Escape') cleanup(null); };

    sheetNames.forEach((info, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn sheet-pick-btn' + (idx === suggestedIdx ? ' btn-sky' : '');
      const title = document.createElement('span');
      title.textContent = info.name;
      const meta = document.createElement('span');
      meta.className = 'sheet-pick-meta';
      meta.textContent = `${info.rows} rows` + (idx === suggestedIdx ? ' • Suggested' : '');
      btn.append(title, meta);
      btn.addEventListener('click', () => cleanup(info.name));
      list.appendChild(btn);
    });

    closeBtn.addEventListener('click', onCancel);
    bg.addEventListener('click', onBg);
    document.addEventListener('keydown', onKey);
    bg.classList.add('open');
    closeBtn.focus();
  });
}
