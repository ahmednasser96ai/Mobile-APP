// ============================================================================
// KAMA Mobile APP v1.2.0 — Engineering SVG Blueprint Preview (Zero Pricing)
// ============================================================================
// Generates crisp, offline-ready, theme-aware vector schematics for every
// cable tray, trunk, ladder, cover, C-channel, and fitting type.
// ============================================================================

function n(v, fallback = 0) {
  const num = Number(v);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

function fmt(v) {
  const num = Number(v);
  if (!Number.isFinite(num) || num <= 0) return '0';
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, '');
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function dimLineH(x1, x2, y, label, color, fs = 10.5, maskBg = 'var(--svg-bg, #0B1220)') {
  const mid = (x1 + x2) / 2;
  return `
    <g stroke="${color}" stroke-width="1" fill="none">
      <line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}"/>
      <line x1="${x1}" y1="${y - 4}" x2="${x1}" y2="${y + 4}"/>
      <line x1="${x2}" y1="${y - 4}" x2="${x2}" y2="${y + 4}"/>
    </g>
    <rect x="${mid - label.length * 3.1 - 3}" y="${y - 7.5}" width="${label.length * 6.2 + 6}" height="13" rx="3" fill="${maskBg}"/>
    <text x="${mid}" y="${y + 3}" text-anchor="middle" font-size="${fs}" font-weight="700" font-family="monospace" fill="${color}">${esc(label)}</text>`;
}

function dimLineV(x, y1, y2, label, color, fs = 10, maskBg = 'var(--svg-bg, #0B1220)') {
  const mid = (y1 + y2) / 2;
  return `
    <g stroke="${color}" stroke-width="1" fill="none">
      <line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}"/>
      <line x1="${x - 4}" y1="${y1}" x2="${x + 4}" y2="${y1}"/>
      <line x1="${x - 4}" y1="${y2}" x2="${x + 4}" y2="${y2}"/>
    </g>
    <rect x="${x - label.length * 3 - 3}" y="${mid - 7}" width="${label.length * 6 + 6}" height="13" rx="3" fill="${maskBg}"/>
    <text x="${x}" y="${mid + 3}" text-anchor="middle" font-size="${fs}" font-weight="700" font-family="monospace" fill="${color}">${esc(label)}</text>`;
}

export function buildCadSvg(spec = {}, opts = {}) {
  const typ = String(spec.typ || spec.CadType || 'ST').toUpperCase();
  const isCov = typ.endsWith('_COV');
  const base = isCov ? typ.replace('_COV', '') : typ;
  const line = String(spec.line || spec.LineType || 'TRAY').toUpperCase();
  const w1 = n(spec.w1 ?? spec.W1, 300);
  const w2 = n(spec.w2 ?? spec.W2, Math.max(100, Math.round(w1 * 0.5)));
  const w3 = n(spec.w3 ?? spec.W3, w1);
  const h = n(spec.h ?? spec.H, 100);
  const th = n(spec.th ?? spec.TH, 1.5);
  const r = n(spec.R ?? spec.r, 200);
  const L = n(spec.L ?? spec.l, 3000);
  const ang = n(spec.ang ?? spec.Angle, 90);
  const withCov = Boolean(spec.withCov ?? spec.WithCover) || isCov;
  const printMode = Boolean(opts.print);

  const bg = printMode ? '#FFFFFF' : 'var(--svg-bg, #0B1220)';
  const fg = printMode ? '#0F172A' : 'var(--svg-fg, #38BDF8)';
  const fillBody = printMode ? 'rgba(14,165,233,0.12)' : 'var(--svg-fill-body, rgba(56,189,248,0.14))';
  const fillCov = printMode ? 'rgba(245,158,11,0.22)' : 'var(--svg-fill-cov, rgba(251,191,36,0.22))';
  const covStroke = printMode ? '#B45309' : 'var(--svg-cov, #FBBF24)';
  const dim = printMode ? '#334155' : 'var(--svg-dim, #94A3B8)';
  const grid = printMode ? 'rgba(148,163,184,0.20)' : 'var(--svg-grid, rgba(148,163,184,0.12))';
  const labelTitle = printMode ? '#0F172A' : 'var(--svg-title, #E2E8F0)';
  const titleTag = `${typ}${withCov && !isCov ? ' +COV' : ''} • ${line} • TH${fmt(th)}`;

  const width = opts.width || 360;
  const height = opts.height || 184;
  let body = '';

  if (base === 'ST' || base === 'SD' || base === 'SC' || base === 'LADDER' || typ === 'CCHAN') {
    // Top-down plan on left + Cross-section on right
    const planX = 24, planY = 58, planW = 190, planH = 68;
    body += `<rect x="${planX}" y="${planY}" width="${planW}" height="${planH}" fill="${fillBody}" stroke="${fg}" stroke-width="2" rx="2"/>`;
    if (base === 'LADDER') {
      for (let rx = planX + 22; rx < planX + planW - 10; rx += 26) {
        body += `<line x1="${rx}" y1="${planY + 2}" x2="${rx}" y2="${planY + planH - 2}" stroke="${fg}" stroke-width="3"/>`;
      }
    } else if (base === 'ST' && !isCov) {
      // Perforation slots
      for (let rx = planX + 18; rx < planX + planW - 12; rx += 24) {
        body += `<line x1="${rx}" y1="${planY + 18}" x2="${rx + 10}" y2="${planY + 18}" stroke="${fg}" stroke-width="1.4" opacity="0.65"/>`;
        body += `<line x1="${rx}" y1="${planY + planH / 2}" x2="${rx + 10}" y2="${planY + planH / 2}" stroke="${fg}" stroke-width="1.4" opacity="0.65"/>`;
        body += `<line x1="${rx}" y1="${planY + planH - 18}" x2="${rx + 10}" y2="${planY + planH - 18}" stroke="${fg}" stroke-width="1.4" opacity="0.65"/>`;
      }
    }
    if (withCov) {
      body += `<line x1="${planX}" y1="${planY + 4}" x2="${planX + planW}" y2="${planY + 4}" stroke="${covStroke}" stroke-width="1.6" stroke-dasharray="6 4"/>`;
      body += `<line x1="${planX}" y1="${planY + planH - 4}" x2="${planX + planW}" y2="${planY + planH - 4}" stroke="${covStroke}" stroke-width="1.6" stroke-dasharray="6 4"/>`;
    }
    body += dimLineH(planX, planX + planW, planY + planH + 22, `L=${fmt(L)} mm`, dim, 10.5, bg);
    body += dimLineV(planX + planW + 22, planY, planY + planH, `W${fmt(w1)}`, fg, 10, bg);
    body += `<text x="${planX + planW / 2}" y="${planY - 8}" text-anchor="middle" font-size="9.5" fill="${dim}">PLAN VIEW</text>`;

    // Cross-section U / C / Cover profile
    const sx = 266, sy = 70, sw = 68, sh = 46;
    if (isCov) {
      body += `<path d="M ${sx} ${sy + 26} L ${sx} ${sy + 14} L ${sx + sw} ${sy + 14} L ${sx + sw} ${sy + 26}" fill="none" stroke="${covStroke}" stroke-width="3" stroke-linejoin="round"/>`;
      body += dimLineH(sx, sx + sw, sy + 42, `W${fmt(w1)}+5`, covStroke, 9.5, bg);
    } else if (typ === 'CCHAN') {
      body += `<path d="M ${sx + 10} ${sy + 8} L ${sx} ${sy + 8} L ${sx} ${sy + sh} L ${sx + sw} ${sy + sh} L ${sx + sw} ${sy + 8} L ${sx + sw - 10} ${sy + 8}" fill="none" stroke="${fg}" stroke-width="3" stroke-linejoin="round"/>`;
      body += dimLineH(sx, sx + sw, sy + sh + 16, `W${fmt(w1)}`, fg, 9.5, bg);
      body += dimLineV(sx + sw + 16, sy + 8, sy + sh, `H${fmt(h)}`, dim, 9.5, bg);
    } else {
      body += `<path d="M ${sx} ${sy} L ${sx} ${sy + sh} L ${sx + sw} ${sy + sh} L ${sx + sw} ${sy}" fill="none" stroke="${fg}" stroke-width="3" stroke-linejoin="round"/>`;
      if (withCov) {
        body += `<path d="M ${sx - 3} ${sy + 8} L ${sx - 3} ${sy - 4} L ${sx + sw + 3} ${sy - 4} L ${sx + sw + 3} ${sy + 8}" fill="${fillCov}" stroke="${covStroke}" stroke-width="2" stroke-linejoin="round"/>`;
      }
      body += dimLineH(sx, sx + sw, sy + sh + 16, `W${fmt(w1)}`, fg, 9.5, bg);
      body += dimLineV(sx + sw + 16, sy, sy + sh, `H${fmt(h)}`, dim, 9.5, bg);
    }
    body += `<text x="${sx + sw / 2}" y="${sy - 14}" text-anchor="middle" font-size="9.5" fill="${dim}">SECTION</text>`;
  } else if (base === 'HE') {
    // Horizontal Elbow (plan view arc)
    const cx = 92, cy = 148, rIn = 46, bw = 46, rOut = rIn + bw;
    body += `<path d="M ${cx} ${cy - rOut} A ${rOut} ${rOut} 0 0 1 ${cx + rOut} ${cy} L ${cx + rIn} ${cy} A ${rIn} ${rIn} 0 0 0 ${cx} ${cy - rIn} Z" fill="${fillBody}" stroke="${fg}" stroke-width="2"/>`;
    // Legs
    body += `<rect x="${cx - 26}" y="${cy - rOut}" width="26" height="${bw}" fill="${fillBody}" stroke="${fg}" stroke-width="2"/>`;
    body += `<rect x="${cx + rIn}" y="${cy}" width="${bw}" height="18" fill="${fillBody}" stroke="${fg}" stroke-width="2"/>`;
    // Centerline & R callout
    body += `<path d="M ${cx} ${cy - (rIn + bw / 2)} A ${rIn + bw / 2} ${rIn + bw / 2} 0 0 1 ${cx + (rIn + bw / 2)} ${cy}" fill="none" stroke="${dim}" stroke-dasharray="5 3" stroke-width="1"/>`;
    body += `<line x1="${cx}" y1="${cy}" x2="${cx + 33}" y2="${cy - 33}" stroke="${covStroke}" stroke-width="1.3" stroke-dasharray="3 2"/>`;
    body += `<circle cx="${cx}" cy="${cy}" r="2.5" fill="${covStroke}"/>`;
    body += `<text x="${cx + 22}" y="${cy - 10}" font-size="10" font-weight="700" font-family="monospace" fill="${covStroke}">R${fmt(r)}</text>`;
    body += dimLineV(cx - 42, cy - rOut, cy - rIn, `W${fmt(w1)}`, fg, 9.5, bg);
    body += `<text x="278" y="84" font-size="11.5" font-weight="800" font-family="monospace" fill="${fg}">${fmt(ang)}°</text>`;
    body += `<text x="278" y="102" font-size="10" fill="${dim}">H = ${fmt(h)} mm</text>`;
    body += `<text x="278" y="118" font-size="10" fill="${dim}">TH = ${fmt(th)} mm</text>`;
    body += `<text x="278" y="134" font-size="10" fill="${dim}">PLAN VIEW</text>`;
  } else if (base === 'HT') {
    // Horizontal Tee
    const mx = 66, my = 56, mw = 216, mh = 42, bw = Math.max(26, Math.min(76, (w2 / w1) * mh));
    const bx = mx + (mw - bw) / 2, bh = 54;
    body += `<path d="M ${mx} ${my} L ${mx + mw} ${my} L ${mx + mw} ${my + mh} L ${bx + bw + 14} ${my + mh} Q ${bx + bw} ${my + mh} ${bx + bw} ${my + mh + 14} L ${bx + bw} ${my + mh + bh} L ${bx} ${my + mh + bh} L ${bx} ${my + mh + 14} Q ${bx} ${my + mh} ${bx - 14} ${my + mh} L ${mx} ${my + mh} Z" fill="${fillBody}" stroke="${fg}" stroke-width="2"/>`;
    body += dimLineV(mx - 20, my, my + mh, `W${fmt(w1)}`, fg, 9.5, bg);
    if (w3 !== w1) body += dimLineV(mx + mw + 22, my, my + mh, `W${fmt(w3)}`, fg, 9.5, bg);
    body += dimLineH(bx, bx + bw, my + mh + bh + 16, `W2=${fmt(w2)}`, covStroke, 9.5, bg);
    body += `<text x="${mx + mw - 12}" y="${my + mh + 34}" text-anchor="end" font-size="10" font-family="monospace" fill="${dim}">R${fmt(r)} • H${fmt(h)}</text>`;
  } else if (base === 'HC') {
    // Horizontal Cross (4-way)
    const cx = 178, cy = 100, mw = 190, mh = 36;
    const bw = Math.max(26, Math.min(60, (w2 / w1) * mh));
    const bh = 114;
    body += `<rect x="${cx - mw / 2}" y="${cy - mh / 2}" width="${mw}" height="${mh}" fill="${fillBody}" stroke="${fg}" stroke-width="2"/>`;
    body += `<rect x="${cx - bw / 2}" y="${cy - bh / 2}" width="${bw}" height="${bh}" fill="${fillBody}" stroke="${fg}" stroke-width="2"/>`;
    // Clear inner intersection line
    body += `<rect x="${cx - bw / 2 + 1.5}" y="${cy - mh / 2 + 1.5}" width="${bw - 3}" height="${mh - 3}" fill="${bg}" stroke="none"/>`;
    body += `<rect x="${cx - bw / 2 + 1.5}" y="${cy - mh / 2 + 1.5}" width="${bw - 3}" height="${mh - 3}" fill="${fillBody}" stroke="none"/>`;
    body += dimLineV(cx - mw / 2 - 22, cy - mh / 2, cy + mh / 2, `W${fmt(w1)}`, fg, 9.5, bg);
    body += dimLineH(cx - bw / 2, cx + bw / 2, cy + bh / 2 + 15, `W2=${fmt(w2)}`, covStroke, 9.5, bg);
    body += `<text x="315" y="160" text-anchor="end" font-size="9.5" font-family="monospace" fill="${dim}">R${fmt(r)} • H${fmt(h)}</text>`;
  } else if (base === 'CR' || base === 'LR') {
    // Concentric Reducer (CR) or Left/Eccentric Reducer (LR)
    const x1 = 68, x2 = 282, midY = 98;
    const h1 = 76, h2 = Math.max(26, Math.min(66, (w2 / w1) * h1));
    const y1t = midY - h1 / 2, y1b = midY + h1 / 2;
    const y2t = base === 'LR' ? y1t : midY - h2 / 2;
    const y2b = y2t + h2;
    body += `<path d="M ${x1} ${y1t} L ${x1 + 42} ${y1t} L ${x2 - 42} ${y2t} L ${x2} ${y2t} L ${x2} ${y2b} L ${x2 - 42} ${y2b} L ${x1 + 42} ${y1b} L ${x1} ${y1b} Z" fill="${fillBody}" stroke="${fg}" stroke-width="2" stroke-linejoin="round"/>`;
    body += dimLineV(x1 - 24, y1t, y1b, `W1=${fmt(w1)}`, fg, 9.5, bg);
    body += dimLineV(x2 + 26, y2t, y2b, `W2=${fmt(w2)}`, covStroke, 9.5, bg);
    body += `<text x="175" y="156" text-anchor="middle" font-size="10" fill="${dim}">${base === 'LR' ? 'ECCENTRIC / LEFT REDUCER' : 'CONCENTRIC REDUCER'} • H${fmt(h)} • TH${fmt(th)}</text>`;
  } else if (base === 'VOE' || base === 'VIE' || base === 'VT' || base === 'VC') {
    // Side Elevation showing H-axis vertical bend!
    const cx = 132, cy = 144, rIn = 46, bh = 30, rOut = rIn + bh;
    if (base === 'VOE') {
      body += `<path d="M ${cx - rOut} ${cy} L ${cx - rIn} ${cy} A ${rIn} ${rIn} 0 0 1 ${cx} ${cy - rIn} L ${cx} ${cy - rOut} A ${rOut} ${rOut} 0 0 0 ${cx - rOut} ${cy} Z" fill="${fillBody}" stroke="${fg}" stroke-width="2"/>`;
      body += `<text x="192" y="84" font-size="9.5" font-weight="800" fill="${fg}">SIDE ELEVATION (OUTSIDE)</text>`;
    } else if (base === 'VIE') {
      body += `<path d="M ${cx} ${cy - rOut} A ${rOut} ${rOut} 0 0 1 ${cx + rOut} ${cy} L ${cx + rIn} ${cy} A ${rIn} ${rIn} 0 0 0 ${cx} ${cy - rIn} Z" fill="${fillBody}" stroke="${fg}" stroke-width="2"/>`;
      body += `<text x="200" y="84" font-size="9.5" font-weight="800" fill="${fg}">SIDE ELEVATION (INSIDE)</text>`;
    } else {
      body += `<rect x="64" y="82" width="132" height="28" fill="${fillBody}" stroke="${fg}" stroke-width="2"/>`;
      body += `<rect x="116" y="110" width="28" height="44" fill="${fillBody}" stroke="${fg}" stroke-width="2"/>`;
      if (base === 'VC') body += `<rect x="116" y="42" width="28" height="40" fill="${fillBody}" stroke="${fg}" stroke-width="2"/>`;
      body += `<text x="208" y="86" font-size="9.5" font-weight="800" fill="${fg}">SIDE ELEVATION (${base})</text>`;
    }
    body += `<text x="208" y="106" font-size="9.5" font-family="monospace" fill="${covStroke}">Bend axis: H = ${fmt(h)} mm</text>`;
    body += `<text x="208" y="122" font-size="9.5" font-family="monospace" fill="${dim}">R = ${fmt(r)} • ${fmt(ang)}°</text>`;
    body += `<text x="208" y="138" font-size="9.5" font-family="monospace" fill="${dim}">W1 = ${fmt(w1)} mm</text>`;
  } else {
    body += `<rect x="78" y="64" width="204" height="68" rx="6" fill="${fillBody}" stroke="${fg}" stroke-width="2"/>`;
    body += `<text x="180" y="98" text-anchor="middle" font-size="14" font-weight="800" font-family="monospace" fill="${fg}">${esc(typ)}</text>`;
    body += `<text x="180" y="117" text-anchor="middle" font-size="10.5" fill="${dim}">W${fmt(w1)} • H${fmt(h)} • TH${fmt(th)}</text>`;
  }

  const patId = `kgrid_${esc(typ)}_${printMode ? 'p' : 'u'}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 184" width="${width}" height="${height}" role="img" aria-label="${esc(titleTag)}" style="display:block;width:100%;max-width:${width}px;height:auto;border-radius:9px;direction:ltr;unicode-bidi:isolate;background:${bg};border:1px solid ${printMode ? '#CBD5E1' : 'rgba(148,163,184,0.22)'};">
  <defs>
    <pattern id="${patId}" width="18" height="18" patternUnits="userSpaceOnUse">
      <path d="M 18 0 L 0 0 0 18" fill="none" stroke="${grid}" stroke-width="0.7"/>
    </pattern>
  </defs>
  <rect x="0" y="0" width="360" height="184" fill="url(#${patId})"/>
  <text x="12" y="18" font-size="10.5" font-weight="800" font-family="monospace" fill="${labelTitle}">${esc(titleTag)}</text>
  ${body}
</svg>`;
}
