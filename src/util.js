export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const nf4 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 4 });
const nf1 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });

export const num = (v) => nf.format(Math.round(v || 0));
export const grams = (v) => nf4.format(Math.round((v || 0) * 10000) / 10000);
export const rp = (v) => (v < 0 ? '-' : '') + 'Rp ' + nf.format(Math.abs(Math.round(v || 0)));
export const rpSigned = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + 'Rp ' + nf.format(Math.abs(Math.round(v || 0)));

// Ringkas: 1,2 jt / 850 rb / 2,1 M
export function rpShort(v, bare = false) {
  const a = Math.abs(v || 0), s = v < 0 ? '-' : '';
  let out;
  if (a >= 1e12) out = nf1.format(a / 1e12) + ' T';
  else if (a >= 1e9) out = nf1.format(a / 1e9) + ' M';
  else if (a >= 1e6) out = nf1.format(a / 1e6) + ' jt';
  else if (a >= 1e3) out = nf.format(a / 1e3) + ' rb';
  else out = nf.format(a);
  return s + (bare ? '' : 'Rp ') + out;
}

export const pct = (v) => (v > 0 ? '+' : '') + nf1.format(v) + '%';

// Angka dari input: "1.250.000" -> 1250000 ; desimal "2,5" -> 2.5
export const parseMoney = (s) => parseInt(String(s || '').replace(/\D/g, ''), 10) || 0;
export const parseDec = (s) => {
  const v = parseFloat(String(s || '').replace(/\s/g, '').replace(/\./g, '').replace(',', '.'));
  return isFinite(v) ? v : 0;
};
// Untuk input gram: terima titik atau koma sebagai desimal
export const parseGram = (s) => {
  const v = parseFloat(String(s || '').trim().replace(',', '.'));
  return isFinite(v) ? v : 0;
};

export const round6 = (v) => Math.round(v * 1e6) / 1e6;

export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const curMonth = () => todayStr().slice(0, 7);
export function monthAdd(m, n) {
  let [y, mo] = m.split('-').map(Number);
  mo += n;
  while (mo < 1) { mo += 12; y--; }
  while (mo > 12) { mo -= 12; y++; }
  return `${y}-${String(mo).padStart(2, '0')}`;
}
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const monthName = (m) => { const [y, mo] = m.split('-').map(Number); return `${BULAN[mo - 1]} ${y}`; };
export const monthShort = (m) => BULAN[Number(m.split('-')[1]) - 1].slice(0, 3);
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
export function dayLabel(dstr) {
  const t = todayStr();
  if (dstr === t) return 'Hari ini';
  const d = new Date(dstr + 'T00:00:00');
  const y = new Date(); y.setDate(y.getDate() - 1);
  const ys = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
  if (dstr === ys) return 'Kemarin';
  return `${HARI[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()].slice(0, 3)}`;
}
export const timeAgo = (ts) => {
  if (!ts) return '';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'baru saja';
  if (s < 3600) return `${Math.round(s / 60)} menit lalu`;
  if (s < 86400) return `${Math.round(s / 3600)} jam lalu`;
  return `${Math.round(s / 86400)} hari lalu`;
};

// Harga per lembar: "66,54" / "66.54" -> 66.54 ; "9.500" / "9500" -> 9500
export function parsePrice(s) {
  let v = String(s || '').trim().replace(/\s|rp/gi, '');
  if (!v) return 0;
  if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.');
  else if (!/^\d+\.\d{1,2}$/.test(v)) v = v.replace(/\./g, '');
  const n = parseFloat(v);
  return isFinite(n) ? n : 0;
}
