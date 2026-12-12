// Grafik ringan tanpa library: HTML + SVG.
// Warna kategori memakai slot tetap (--s1..--s8) yang mengikuti entitas (folder), bukan urutan nilai.
import { esc, rp, rpShort } from './util.js';

const SLOTS = 8;
export const slotVar = (i) => (i == null || i < 0 ? 'var(--s-other)' : `var(--s${(i % SLOTS) + 1})`);

// Tinta label di dalam blok berwarna: putih, kecuali kuning (slot 4) di mode terang.
const inkClass = (i) => (i % SLOTS === 3 ? 'ink-dark-light' : '');

/**
 * Segmented bar (satu keseluruhan dibagi bagian) + legenda.
 * parts: [{name, value, slot}]
 */
export function segmentedBar(parts, { unitTotalLabel = '' } = {}) {
  const items = parts.filter((p) => p.value > 0);
  const total = items.reduce((s, p) => s + p.value, 0);
  if (!total) return `<p class="muted small">Belum ada data.</p>`;
  const blocks = items
    .map((p) => {
      const share = p.value / total;
      const pct = Math.round(share * 100);
      const showLabel = share >= 0.12;
      const tip = `${p.name}: ${rp(p.value)} (${pct}%)`;
      return `<div class="seg ${inkClass(p.slot)}" style="flex:${p.value} 1 0;background:${slotVar(p.slot)}" data-tip="${esc(tip)}" tabindex="0" aria-label="${esc(tip)}">${showLabel ? `<span>${pct}%</span>` : ''}</div>`;
    })
    .join('');
  const legend = items
    .map((p) => {
      const pct = Math.round((p.value / total) * 100);
      return `<li><i class="sw" style="background:${slotVar(p.slot)}"></i><span class="lg-name">${esc(p.name)}</span><span class="lg-val">${rp(p.value)}</span><span class="lg-pct">${pct}%</span></li>`;
    })
    .join('');
  return `<div class="segbar" role="img" aria-label="Komposisi ${esc(unitTotalLabel)}">${blocks}</div><ul class="legend">${legend}</ul>`;
}

/**
 * Bar horizontal satu seri (mis. pengeluaran per kategori), nilai di ujung bar.
 * rows: [{label, value}]
 */
export function hBars(rows) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  if (!max) return `<p class="muted small">Belum ada pengeluaran di bulan ini.</p>`;
  const total = rows.reduce((s, r) => s + r.value, 0);
  return `<div class="hbars">${rows
    .map((r) => {
      const w = Math.max((r.value / max) * 100, 1.5);
      const pct = Math.round((r.value / total) * 100);
      const tip = `${r.label}: ${rp(r.value)} (${pct}%)`;
      return `<div class="hb-row" data-tip="${esc(tip)}" tabindex="0">
        <div class="hb-label">${esc(r.label)}</div>
        <div class="hb-track"><div class="hb-bar" style="width:${w}%"></div><span class="hb-val">${rpShort(r.value)}</span></div>
      </div>`;
    })
    .join('')}</div>`;
}

function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

// Path kolom: ujung data membulat 4px, persegi di garis dasar.
function colPath(x, y, w, h) {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/**
 * Kolom berkelompok: tiap grup (bulan) punya beberapa seri.
 * groups: [{label, values:[..]}], series: [{name, slot}]
 */
export function groupedColumns(groups, series) {
  const W = 340, H = 190, padL = 44, padR = 6, padT = 10, padB = 26;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const maxV = niceMax(Math.max(0, ...groups.flatMap((g) => g.values)));
  const ticks = [0, maxV / 2, maxV];
  const bandW = plotW / groups.length;
  const barW = Math.min(14, (bandW - 10) / series.length - 2);
  const y = (v) => padT + plotH - (v / maxV) * plotH;
  let svg = `<svg viewBox="0 0 ${W} ${H}" class="cols" role="img" aria-label="Pemasukan dan pengeluaran per bulan">`;
  for (const t of ticks) {
    svg += `<line x1="${padL}" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}" class="${t === 0 ? 'axis' : 'grid'}"/>`;
    svg += `<text x="${padL - 6}" y="${y(t) + 4}" text-anchor="end" class="tick">${rpShort(t, true)}</text>`;
  }
  groups.forEach((g, gi) => {
    const groupW = series.length * barW + (series.length - 1) * 2;
    const gx = padL + gi * bandW + (bandW - groupW) / 2;
    g.values.forEach((v, si) => {
      const x = gx + si * (barW + 2);
      const top = y(v);
      const tip = `${g.full || g.label} · ${series[si].name}: ${rp(v)}`;
      svg += `<path d="${colPath(x, top, barW, padT + plotH - top)}" fill="${slotVar(series[si].slot)}"/>`;
      // area sentuh lebih besar dari batang
      svg += `<rect x="${x - 2}" y="${padT}" width="${barW + 4}" height="${plotH}" fill="transparent" data-tip="${esc(tip)}"/>`;
    });
    svg += `<text x="${padL + gi * bandW + bandW / 2}" y="${H - 8}" text-anchor="middle" class="tick">${esc(g.label)}</text>`;
  });
  svg += `</svg>`;
  const legend = `<ul class="legend inline">${series
    .map((s) => `<li><i class="sw" style="background:${slotVar(s.slot)}"></i>${esc(s.name)}</li>`)
    .join('')}</ul>`;
  return legend + svg;
}

/** Tabel sederhana untuk tampilan data. rows: [[...cells]] */
export function table(head, rows) {
  return `<table class="tbl"><thead><tr>${head.map((h, i) => `<th${i ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c, i) => `<td${i ? ' class="num"' : ''}>${esc(c)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;
}
