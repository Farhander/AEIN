import { initializeApp } from 'firebase/app';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  updateProfile, signOut, sendPasswordResetEmail, connectAuthEmulator,
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
  doc, collection, onSnapshot, writeBatch, increment, serverTimestamp, query, where, orderBy,
  getDocs, getDocFromServer, updateDoc, setDoc, runTransaction,
} from 'firebase/firestore';
import {
  esc, num, grams, rp, rpSigned, rpShort, pct, parseMoney, parseGram, parsePrice, round6, todayStr, curMonth,
  monthAdd, monthName, monthShort, dayLabel, timeAgo,
} from './util.js';
import { segmentedBar, hBars, groupedColumns, slotVar, table } from './charts.js';
import { cachedGold, cachedStocks, fetchGold, fetchStocks, testScript } from './prices.js';

/* ---------------- Inisialisasi ---------------- */
const CFG = window.AEIN_CONFIG || {};
const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
const HH = CFG.householdId || 'aein';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const main = $('#main');

if (!CFG.firebase || !CFG.firebase.apiKey || CFG.firebase.apiKey.startsWith('ISI_')) {
  main.innerHTML = `<div class="auth"><div class="logo">AEIN</div><div class="card"><h2>Belum dikonfigurasi</h2><p>Isi data Firebase di file <b>config.js</b> dulu. Lihat panduan di README.</p></div></div>`;
  throw new Error('AEIN_CONFIG belum diisi');
}

const fbApp = initializeApp(CFG.firebase);
const auth = getAuth(fbApp);
const db = initializeFirestore(fbApp, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  ignoreUndefinedProperties: true,
});
if (CFG.useEmulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
const hhRef = doc(db, 'households', HH);
const foldersCol = collection(hhRef, 'folders');
const txCol = collection(hhRef, 'tx');

const DEFAULTS = {
  expenseCats: [], // diisi sendiri oleh pengguna
  incomeCats: [],
  goldPremiumPct: 0,
  goldManualPrice: 0,
  stockApiUrl: CFG.stockApiUrl || '',
};
const DEFAULT_FOLDERS = [
  { name: 'Uang Bulanan', kind: 'cash', group: 'operasional', emoji: '🛒' },
  { name: 'Dana Darurat', kind: 'cash', group: 'tabungan', emoji: '🛟' },
  { name: 'Rumah AN Sherina', kind: 'cash', group: 'tabungan', emoji: '🏠' },
  { name: 'Pajak Mobil n Motor', kind: 'cash', group: 'tabungan', emoji: '🚗' },
  { name: 'Rekening Sherina', kind: 'cash', group: 'tabungan', emoji: '🏦' },
  { name: 'Emas Digital', kind: 'gold', group: 'aset', emoji: '📱' },
  { name: 'Emas Fisik', kind: 'gold', group: 'aset', emoji: '🪙' },
  { name: 'Saham', kind: 'stock', group: 'aset', emoji: '📈' },
];
// Kategori bawaan versi lama — dihapus sekali lewat migrasi (kategori buatan sendiri tetap disimpan)
const OLD_DEFAULT_CATS = {
  expenseCats: ['Makan & Minum', 'Belanja Dapur', 'Transportasi', 'Tagihan & Listrik', 'Pulsa & Internet', 'Rumah Tangga', 'Kesehatan', 'Pakaian', 'Hiburan', 'Sedekah', 'Lainnya'],
  incomeCats: ['Gaji Ateng', 'Gaji Sherina', 'Bonus', 'Lainnya'],
};
const KIND = { cash: 'Uang', gold: 'Emas', stock: 'Saham' };
// Grup di beranda (dropdown). Slot warna tetap per grup.
const GROUPS = [
  { id: 'operasional', name: 'Operasional', emoji: '💳', icon: 'wallet', slot: 4 },
  { id: 'tabungan', name: 'Tabungan', emoji: '🏦', icon: 'safe', slot: 5 },
  { id: 'aset', name: 'Aset', emoji: '📊', icon: 'chart', slot: 6 },
];
// Ikon garis (SVG) — tampil sama di semua HP, tidak bergantung emoji
const ICON = {
  out: '<path d="M7 17 17 7M9 7h8v8"/>',
  in: '<path d="M17 7 7 17M15 17H7V9"/>',
  swap: '<path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  gold: '<path d="M3 19h18l-2.5-6h-13z"/><path d="M7.5 13 9.5 8h5l2 5"/>',
  stock: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  stockdown: '<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 14.5h2"/>',
  safe: '<rect x="3" y="4" width="18" height="15" rx="3"/><circle cx="12" cy="11.5" r="3"/><path d="M7 19v2M17 19v2"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A16.5 16.5 0 0 0 2 12s3.5 7 10 7a9.700 9.700 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
};
const ic = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[n] || ''}</svg>`;
// Warna & ikon per jenis transaksi
const TXK = {
  expense: ['out', 't-exp'], income: ['in', 't-inc'], transfer: ['swap', 't-xfer'], adjust: ['edit', 't-adj'],
  gold_buy: ['gold', 't-gold'], gold_sell: ['gold', 't-gold'], stock_buy: ['stock', 't-stock'], stock_sell: ['stockdown', 't-stock'],
};
const txIcon = (type, lg = false) => { const [i, c] = TXK[type] || ['edit', 't-adj']; return `<span class="tx-ic ${c}${lg ? ' lg' : ''}">${ic(i)}</span>`; };
const emptyState = (msg, icon = 'receipt') => `<div class="empty card"><span class="empty-ic">${ic(icon)}</span><p>${msg}</p></div>`;
const GROUP_NAME = Object.fromEntries(GROUPS.map((g) => [g.id, g.name]));
const groupOf = (f) => f.group || (f.kind !== 'cash' ? 'aset' : /operasional|bulanan/i.test(f.name) ? 'operasional' : 'tabungan');

const S = {
  user: null,
  settings: { ...DEFAULTS },
  folders: [],
  foldersLoaded: false,
  txs: [],
  txMonthFrom: null,
  month: curMonth(),
  view: 'home',
  folderId: null,
  gold: cachedGold(),
  stocks: cachedStocks(),
  denied: false,
  pending: false,
  online: navigator.onLine,
  chartTable: false,
  open: JSON.parse(localStorage.getItem('aein_open') || '{}'),
  hide: localStorage.getItem('aein_hide') === '1', // sembunyikan nominal di beranda
};

/* ---------------- Auth ---------------- */
const myName = () => S.user?.displayName || (S.user?.email || '').split('@')[0] || 'Saya';
const firstName = (n) => String(n || '').split(' ')[0];

function authErr(e) {
  const c = e?.code || '';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'Email atau password salah.';
  if (c.includes('email-already-in-use')) return 'Email ini sudah terdaftar. Silakan masuk.';
  if (c.includes('weak-password')) return 'Password minimal 6 karakter.';
  if (c.includes('invalid-email')) return 'Format email tidak valid.';
  if (c.includes('network')) return 'Tidak ada koneksi internet.';
  if (c.includes('too-many-requests')) return 'Terlalu banyak percobaan. Coba lagi nanti.';
  if (c.includes('operation-not-allowed') || c.includes('admin-restricted')) return 'Pendaftaran akun baru sedang ditutup.';
  return e?.message || 'Terjadi kesalahan.';
}

function renderAuth(mode = 'login', msg = '') {
  // Pendaftaran ditutup kecuali allowSignup: true di config.js
  const reg = mode === 'register' && !!CFG.allowSignup;
  main.innerHTML = `
  <div class="auth">
    <div class="logo-wrap"><img src="icons/icon-192.png" alt="" class="logo-img"><div class="logo">AEIN</div><div class="muted">Keuangan Ateng &amp; Sherina</div></div>
    <form class="card" id="authForm" autocomplete="on">
      <h2>${reg ? 'Buat akun' : 'Masuk'}</h2>
      ${reg ? `<label>Nama panggilan<input name="name" required placeholder="mis. Ateng" autocomplete="nickname"></label>` : ''}
      <label>Email<input name="email" type="email" required autocomplete="email" inputmode="email"></label>
      <label>Password<input name="password" type="password" required minlength="6" autocomplete="${reg ? 'new-password' : 'current-password'}"></label>
      ${msg ? `<p class="msg">${esc(msg)}</p>` : ''}
      <button class="btn primary block" type="submit">${reg ? 'Daftar' : 'Masuk'}</button>
      <div class="auth-links">
        ${CFG.allowSignup ? `<button type="button" class="link" data-act="authMode" data-mode="${reg ? 'login' : 'register'}">${reg ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar'}</button>` : ''}
        ${reg ? '' : `<button type="button" class="link" data-act="forgot">Lupa password</button>`}
      </div>
    </form>
  </div>`;
  $('#authForm').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const btn = ev.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Memproses…';
    try {
      if (reg) {
        const cred = await createUserWithEmailAndPassword(auth, f.get('email').trim(), f.get('password'));
        await updateProfile(cred.user, { displayName: f.get('name').trim() });
        S.user = auth.currentUser;
        render();
      } else {
        await signInWithEmailAndPassword(auth, f.get('email').trim(), f.get('password'));
      }
    } catch (e) {
      renderAuth(mode, authErr(e));
    }
  };
}

/* ---------------- Data: langganan realtime ---------------- */
let unsubs = [];
let txUnsub = null;

function onErr(e) {
  console.error(e);
  if (e.code === 'permission-denied') { S.denied = true; render(); }
}

async function ensureSeed() {
  let snap;
  try { snap = await getDocFromServer(hhRef); } catch (e) {
    if (e.code === 'permission-denied') { S.denied = true; render(); }
    return; // offline: lewati
  }
  if (snap.exists()) {
    if (!snap.data().layoutV2) await migrateV2().catch((e) => console.warn('migrasi', e));
    if (!snap.data().catsV2) await migrateCats().catch((e) => console.warn('migrasi kategori', e));
    if (!snap.data().goldV2) await migrateGold().catch((e) => console.warn('migrasi emas', e));
    if (!snap.data().rekSherinaV1) await migrateRekSherina().catch((e) => console.warn('migrasi rekening', e));
    return;
  }
  const b = writeBatch(db);
  b.set(hhRef, { settings: DEFAULTS, layoutV2: true, catsV2: true, goldV2: true, rekSherinaV1: true, createdAt: serverTimestamp(), createdBy: S.user.uid });
  DEFAULT_FOLDERS.forEach((f, i) =>
    b.set(doc(foldersCol), { ...f, order: i, color: i, archived: false, balance: 0, grams: 0, goldCost: 0, holdings: {}, createdAt: serverTimestamp() }));
  await b.commit();
}

// Sekali jalan: pecah emas jadi "Emas Digital" dan "Emas Fisik".
// Folder "Emas" yang sudah ada menjadi "Emas Fisik" (isinya tetap), lalu "Emas Digital" ditambahkan.
async function migrateGold() {
  const existing = (await getDocs(foldersCol)).docs.map((d) => ({ id: d.id, ...d.data() }));
  await runTransaction(db, async (tr) => {
    const h = await tr.get(hhRef);
    if (h.data()?.goldV2) return;
    const golds = existing.filter((f) => f.kind === 'gold');
    const has = (re) => golds.some((f) => re.test(f.name));
    const plain = golds.find((f) => /^(investasi )?emas$/i.test(f.name.trim()));
    let fisik = golds.find((f) => /fisik/i.test(f.name));
    if (!fisik && plain) { tr.update(doc(foldersCol, plain.id), { name: 'Emas Fisik' }); fisik = plain; }
    const usedColors = new Set(existing.map((f) => f.color));
    const nextColor = () => { let c = 0; while (usedColors.has(c)) c++; usedColors.add(c); return c; };
    const base = (fisik?.order ?? Math.max(-1, ...existing.map((f) => f.order ?? 0)) + 1);
    const blank = { kind: 'gold', group: 'aset', archived: false, balance: 0, grams: 0, goldCost: 0, holdings: {}, createdAt: serverTimestamp() };
    if (!has(/digital/i)) tr.set(doc(foldersCol), { ...blank, name: 'Emas Digital', emoji: '📱', order: base - 0.5, color: nextColor() });
    if (!fisik) tr.set(doc(foldersCol), { ...blank, name: 'Emas Fisik', emoji: '🪙', order: base + 0.5, color: nextColor() });
    tr.set(hhRef, { goldV2: true }, { merge: true });
  });
}

// Sekali jalan: tambah folder "Rekening Sherina" di grup Tabungan (lewati kalau sudah dibuat manual)
async function migrateRekSherina() {
  const existing = (await getDocs(foldersCol)).docs.map((d) => ({ id: d.id, ...d.data() }));
  await runTransaction(db, async (tr) => {
    const h = await tr.get(hhRef);
    if (h.data()?.rekSherinaV1) return;
    if (!existing.some((f) => /rekening\s*sherina/i.test(f.name || ''))) {
      const tab = existing.filter((f) => groupOf(f) === 'tabungan' && !f.archived);
      const order = Math.max(-1, ...(tab.length ? tab : existing).map((f) => f.order ?? 0)) + 0.5;
      const usedColors = new Set(existing.map((f) => f.color));
      let color = 0; while (usedColors.has(color)) color++;
      tr.set(doc(foldersCol), { name: 'Rekening Sherina', kind: 'cash', group: 'tabungan', emoji: '🏦', order, color, archived: false,
        balance: 0, grams: 0, goldCost: 0, holdings: {}, createdAt: serverTimestamp() });
    }
    tr.set(hhRef, { rekSherinaV1: true }, { merge: true });
  });
}

// Sekali jalan: hapus kategori bawaan lama, sisakan kategori yang ditambah sendiri
async function migrateCats() {
  await runTransaction(db, async (tr) => {
    const h = await tr.get(hhRef);
    const d = h.data() || {};
    if (d.catsV2) return;
    const st = d.settings || {};
    const upd = { catsV2: true };
    for (const k of ['expenseCats', 'incomeCats']) {
      const keep = (st[k] || []).filter((c) => !OLD_DEFAULT_CATS[k].includes(c));
      upd[`settings.${k}`] = keep;
    }
    tr.update(hhRef, upd);
  });
}

// Sekali jalan: susun folder lama ke grup Operasional/Tabungan/Aset, ganti nama bawaan, tambah folder yang belum ada.
async function migrateV2() {
  const existing = (await getDocs(foldersCol)).docs.map((d) => ({ id: d.id, ...d.data() }));
  await runTransaction(db, async (tr) => {
    const h = await tr.get(hhRef);
    if (h.data()?.layoutV2) return; // sudah dikerjakan HP lain
    const rename = { 'Operasional Bulanan': 'Uang Bulanan', 'Uang Darurat': 'Dana Darurat', 'Investasi Emas': 'Emas', 'Investasi Saham': 'Saham' };
    const names = new Set();
    for (const f of existing) {
      const upd = {};
      if (!f.group) upd.group = groupOf(f);
      if (rename[f.name]) upd.name = rename[f.name];
      names.add((upd.name || f.name).toLowerCase());
      if (Object.keys(upd).length) tr.update(doc(foldersCol, f.id), upd);
    }
    const usedColors = new Set(existing.map((f) => f.color));
    let order = Math.max(-1, ...existing.map((f) => f.order ?? 0)) + 1;
    for (const d of DEFAULT_FOLDERS) {
      if (names.has(d.name.toLowerCase())) continue;
      if (d.kind !== 'cash' && existing.some((f) => f.kind === d.kind)) continue;
      let color = 0; while (usedColors.has(color)) color++;
      usedColors.add(color);
      tr.set(doc(foldersCol), { ...d, order: order++, color, archived: false, balance: 0, grams: 0, goldCost: 0, holdings: {}, createdAt: serverTimestamp() });
    }
    tr.set(hhRef, { layoutV2: true }, { merge: true });
  });
}

function subscribe() {
  unsubscribe();
  unsubs.push(onSnapshot(hhRef, (s) => {
    S.settings = { ...DEFAULTS, ...(s.data()?.settings || {}) };
    render();
  }, onErr));
  unsubs.push(onSnapshot(query(foldersCol, orderBy('order')), { includeMetadataChanges: true }, (s) => {
    // Urutkan per grup (Operasional → Tabungan → Aset), lalu urutan di dalam grup
    const gi = (f) => GROUPS.findIndex((g) => g.id === groupOf(f));
    S.folders = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((x, y) => gi(x) - gi(y) || (x.order ?? 0) - (y.order ?? 0));
    S.foldersLoaded = true;
    S.pendingFolders = s.metadata.hasPendingWrites;
    render();
    refreshPrices();
  }, onErr));
  subTx();
  ensureSeed();
}

function subTx() {
  const from = monthAdd(S.month, -5);
  const key = from + '|' + S.month;
  if (S.txMonthFrom === key && txUnsub) return;
  txUnsub?.();
  S.txMonthFrom = key;
  txUnsub = onSnapshot(
    query(txCol, where('month', '>=', from), where('month', '<=', S.month)),
    { includeMetadataChanges: true },
    (s) => {
      S.txs = s.docs.map((d) => ({ id: d.id, ...d.data(), _pending: d.metadata.hasPendingWrites }));
      S.pending = s.metadata.hasPendingWrites;
      render();
    },
    onErr,
  );
}

function unsubscribe() {
  unsubs.forEach((u) => u());
  unsubs = [];
  txUnsub?.(); txUnsub = null; S.txMonthFrom = null;
}

/* ---------------- Data: transaksi & efeknya ke saldo ---------------- */
// Setiap transaksi diterjemahkan jadi perubahan (increment) field di dokumen folder.
function effects(t) {
  const e = [];
  const add = (fid, field, d) => { if (fid && d) e.push([fid, field, d]); };
  const a = t.amount || 0;
  switch (t.type) {
    case 'expense': add(t.folderId, 'balance', -a); break;
    case 'income': add(t.folderId, 'balance', a); break;
    case 'adjust': add(t.folderId, 'balance', a); break; // a boleh negatif
    case 'transfer': add(t.fromId, 'balance', -a); add(t.toId, 'balance', a); break;
    case 'gold_buy': add(t.folderId, 'grams', t.grams); add(t.folderId, 'goldCost', a); add(t.fromId, 'balance', -a); break;
    case 'gold_sell': add(t.folderId, 'grams', -t.grams); add(t.folderId, 'goldCost', -(t.cost || 0)); add(t.toId, 'balance', a); break;
    case 'stock_buy':
      add(t.folderId, `holdings.${t.ticker}.lots`, t.lots); add(t.folderId, `holdings.${t.ticker}.cost`, a); add(t.fromId, 'balance', -a); break;
    case 'stock_sell':
      add(t.folderId, `holdings.${t.ticker}.lots`, -t.lots); add(t.folderId, `holdings.${t.ticker}.cost`, -(t.cost || 0)); add(t.toId, 'balance', a); break;
  }
  return e;
}

// Simpan transaksi baru (bisa lebih dari satu) dan/atau hapus transaksi lama — dalam satu batch atomik.
// Tidak di-await: saat offline, perubahan langsung tampil dan otomatis terkirim begitu online.
function commitTx(newList = [], old = null) {
  const b = writeBatch(db);
  const deltas = {};
  const acc = (list, sign) => list.forEach(([fid, field, d]) => {
    deltas[fid] ||= {};
    deltas[fid][field] = (deltas[fid][field] || 0) + sign * d;
  });
  if (old) { acc(effects(old), -1); b.delete(doc(txCol, old.id)); }
  const groupId = newList.length > 1 ? Math.random().toString(36).slice(2, 10) : undefined;
  for (const t of newList) {
    const data = {
      ...t,
      month: t.date.slice(0, 7),
      by: old?.by || S.user.uid,
      byName: old?.byName || myName(),
      ts: old?.ts || Date.now(),
      groupId: t.groupId || groupId,
      createdAt: serverTimestamp(),
      editedBy: old ? myName() : undefined,
    };
    acc(effects(data), 1);
    b.set(doc(txCol), data);
  }
  for (const [fid, fields] of Object.entries(deltas)) {
    const upd = {};
    for (const [k, v] of Object.entries(fields)) { const r = round6(v); if (r) upd[k] = increment(r); }
    if (Object.keys(upd).length) b.update(doc(foldersCol, fid), upd);
  }
  b.commit().catch((e) => { console.error(e); toast('Gagal menyimpan: ' + (e.code || e.message), true); });
}

/* ---------------- Perhitungan ---------------- */
const folderById = (id) => S.folders.find((f) => f.id === id);
const fname = (id) => folderById(id)?.name || '(folder dihapus)';
const activeFolders = () => S.folders.filter((f) => !f.archived);

function goldPerGram() {
  const st = S.settings;
  if (st.goldManualPrice > 0) return { price: st.goldManualPrice, source: 'harga manual', time: null };
  if (!S.gold?.spot) return { price: 0, source: null, time: null };
  return { price: S.gold.spot * (1 + (st.goldPremiumPct || 0) / 100), source: S.gold.source + (st.goldPremiumPct ? ` ${pct(st.goldPremiumPct)}` : ''), time: S.gold.time };
}
const stockPrice = (t) => S.stocks?.prices?.[t] || 0;

function holdingsList(f) {
  return Object.entries(f.holdings || {})
    .map(([ticker, h]) => ({ ticker, lots: round6(h.lots || 0), cost: h.cost || 0 }))
    .filter((h) => h.lots > 0)
    .sort((a, b) => a.ticker.localeCompare(b.ticker));
}

function folderValue(f) {
  let v = f.balance || 0;
  if (f.kind === 'gold') {
    const g = round6(f.grams || 0);
    const p = goldPerGram().price;
    v += p ? g * p : f.goldCost || 0;
  }
  if (f.kind === 'stock') {
    for (const h of holdingsList(f)) {
      const p = stockPrice(h.ticker);
      v += p ? h.lots * 100 * p : h.cost;
    }
  }
  return v;
}
function folderInvested(f) {
  if (f.kind === 'gold') return f.goldCost || 0;
  if (f.kind === 'stock') return holdingsList(f).reduce((s, h) => s + h.cost, 0);
  return 0;
}

const monthTx = (m = S.month) => S.txs.filter((t) => t.month === m);
const sortTx = (list) => [...list].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.ts || 0) - (a.ts || 0));

function monthStats(m = S.month) {
  let inc = 0, exp = 0;
  for (const t of monthTx(m)) {
    if (t.type === 'income') inc += t.amount;
    if (t.type === 'expense') exp += t.amount;
  }
  return { inc, exp };
}

// Perubahan saldo tunai sebuah folder akibat transaksi t
function balanceDelta(t, fid) {
  return effects(t).filter(([f, k]) => f === fid && k === 'balance').reduce((s, [, , d]) => s + d, 0);
}

/* ---------------- Tampilan ---------------- */
let renderQueued = false;
function render() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; doRender(); });
}

function doRender() {
  if (!S.user) return;
  // Jangan ganggu saat sedang mengetik di halaman utama
  const ae = document.activeElement;
  if (ae && main.contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) {
    ae.addEventListener('blur', render, { once: true });
    return;
  }
  document.body.classList.add('in-app');
  if (S.denied) {
    main.innerHTML = `<div class="auth"><div class="logo">AEIN</div><div class="card">
      <h2>Akses belum diizinkan</h2>
      <p>Akun <b>${esc(S.user.email)}</b> sudah masuk, tapi belum terdaftar sebagai anggota AEIN.</p>
      <p class="muted small">Tambahkan email ini ke daftar di Firestore Rules (lihat README langkah 4), lalu buka ulang aplikasi.</p>
      <button class="btn block" data-act="logout">Keluar</button></div></div>`;
    $('#nav').hidden = true; $('#fab').hidden = true;
    return;
  }
  $('#nav').hidden = false; $('#fab').hidden = false;
  $$('#nav [data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === (S.view === 'folder' ? 'home' : S.view)));
  let html = '';
  if (!S.foldersLoaded) html = `<div class="loading">Memuat…</div>`;
  else if (S.view === 'home') html = viewHome();
  else if (S.view === 'history') html = viewHistory();
  else if (S.view === 'charts') html = viewCharts();
  else if (S.view === 'settings') html = viewSettings();
  else if (S.view === 'folder') html = viewFolder();
  main.innerHTML = syncBar() + html;
}

function syncBar() {
  if (!S.online) return `<div class="sync off">Offline — data tersimpan di HP dan otomatis sinkron saat online</div>`;
  if (S.pending || S.pendingFolders) return `<div class="sync wait">Menyinkronkan…</div>`;
  return '';
}

function monthNav() {
  const next = monthAdd(S.month, 1);
  const canNext = next <= curMonth();
  return `<div class="monthnav">
    <button class="icon-btn" data-act="month" data-d="-1" aria-label="Bulan sebelumnya">‹</button>
    <div class="mn-label">${monthName(S.month)}</div>
    <button class="icon-btn" data-act="month" data-d="1" aria-label="Bulan berikutnya" ${canNext ? '' : 'disabled'}>›</button>
  </div>`;
}

// Sembunyikan nominal di beranda (seperti m-banking)
const HIDDEN = 'Rp ******';
const M = (str) => (S.hide && S.view === 'home' && str ? HIDDEN : str);

function folderCard(f) {
  const v = folderValue(f);
  let sub = KIND[f.kind];
  if (f.kind === 'gold') sub = `${grams(f.grams)} gram`;
  if (f.kind === 'stock') { const h = holdingsList(f); sub = h.length ? h.map((x) => `${x.ticker} ${num(x.lots)} lot`).join(' · ') : 'Belum ada saham'; }
  if (f.kind === 'cash') {
    const out = monthTx().filter((t) => t.type === 'expense' && t.folderId === f.id).reduce((s, t) => s + t.amount, 0);
    const inn = monthTx().reduce((s, t) => s + Math.max(0, balanceDelta(t, f.id)), 0);
    sub = out ? `Keluar ${monthShort(S.month)}: ${M(rp(out))}` : inn ? `Masuk ${monthShort(S.month)}: ${M(rp(inn))}` : '';
  }
  let pl = '';
  if (f.kind !== 'cash') {
    const inv = folderInvested(f), cur = v - (f.balance || 0);
    if (inv > 0 && cur) {
      const d = cur - inv;
      pl = `<div class="pl ${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${pct((d / inv) * 100)}</div>`;
    }
  }
  return `<button class="frow" data-act="openFolder" data-id="${f.id}">
    <span class="femoji">${esc(f.emoji || '📁')}</span>
    <span class="fbody"><span class="fname">${esc(f.name)}</span>${sub ? `<span class="fsub">${esc(sub)}</span>` : ''}</span>
    <span class="fval"><span class="${v < 0 ? 'neg' : ''}">${M(rp(v))}</span>${pl}</span>
  </button>`;
}

function groupTotals(fs) {
  return GROUPS.map((g) => {
    const list = fs.filter((f) => groupOf(f) === g.id);
    const value = list.reduce((a, f) => a + folderValue(f), 0);
    const invested = g.id === 'aset' ? list.reduce((a, f) => a + folderInvested(f), 0) : 0;
    const holdVal = g.id === 'aset' ? list.reduce((a, f) => a + folderValue(f) - (f.balance || 0), 0) : 0;
    return { ...g, list, value, invested, holdVal };
  });
}

function viewHome() {
  const fs = activeFolders();
  const total = fs.reduce((s, f) => s + folderValue(f), 0);
  const { inc, exp } = monthStats();
  const recent = sortTx(monthTx()).slice(0, 5);
  const groups = groupTotals(fs).map((g) => {
    const open = !!S.open[g.id];
    let sub = `${g.list.length} folder`, meter = '';
    if (g.id === 'operasional') {
      const out = monthTx().filter((t) => t.type === 'expense' && g.list.some((f) => f.id === t.folderId)).reduce((a, t) => a + t.amount, 0);
      if (out) sub = `Keluar ${monthShort(S.month)}: ${M(rp(out))}`;
      // Meter: terpakai bulan ini dibanding (terpakai + sisa saldo sekarang)
      const left = Math.max(0, g.value), base = out + left;
      if (out && base > 0 && S.month === curMonth()) {
        const p = Math.min(100, (out / base) * 100);
        meter = `<div class="meter ${p >= 85 ? 'hot' : ''}" role="img" aria-label="Terpakai ${Math.round(p)}%">
          <div class="mt-track"><div class="mt-fill" style="width:${p.toFixed(1)}%"></div></div>
          <div class="mt-txt"><span>Keluar <b>${M(rp(out))}</b> · ${Math.round(p)}%</span><span>Sisa <b>${M(rp(left))}</b></span></div></div>`;
        sub = `${g.list.length} folder · bulan ini`;
      }
    }
    let pl = '';
    if (g.invested > 0 && g.holdVal) {
      const d = g.holdVal - g.invested;
      pl = `<span class="pl ${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${pct((d / g.invested) * 100)}</span>`;
    }
    return `<section class="group card ${open ? 'open' : ''}">
      <button class="ghead" data-act="toggleGroup" data-id="${g.id}" aria-expanded="${open}">
        <span class="gicon" style="--c:${slotVar(g.slot)}">${ic(g.icon)}</span>
        <span class="fbody"><span class="gname">${g.name}</span><span class="fsub">${esc(sub)}</span></span>
        <span class="fval"><span class="${g.value < 0 ? 'neg' : ''}">${M(rp(g.value))}</span>${pl}</span>
        <span class="chev" aria-hidden="true">›</span>
      </button>
      ${meter}
      ${open ? `<div class="gbody">${g.list.map(folderCard).join('') || '<p class="muted small pad">Belum ada folder di grup ini. Tambah lewat menu Atur.</p>'}</div>` : ''}
    </section>`;
  }).join('');
  return `
  <header class="top"><div><div class="hello">Hai, ${esc(firstName(myName()))} 👋</div><div class="brand">AEIN</div></div>${avatar()}</header>
  <section class="hero card brandy">
    <div class="hero-top"><span class="label">Total aset kita</span>
      <button class="eye" data-act="toggleHide" aria-label="${S.hide ? 'Tampilkan nominal' : 'Sembunyikan nominal'}" aria-pressed="${S.hide}">${ic(S.hide ? 'eyeoff' : 'eye')}</button></div>
    <div class="hero-num">${M(rp(total))}</div>
    <div class="hero-mini">
      <div><i>${ic('in')}</i><span>Masuk ${monthShort(S.month)}</span><b>${M(rp(inc))}</b></div>
      <div><i>${ic('out')}</i><span>Keluar ${monthShort(S.month)}</span><b>${M(rp(exp))}</b></div>
    </div>
  </section>
  ${groups}
  <h3 class="sec">Transaksi terbaru <button class="link right" data-act="view" data-view="history">Lihat semua</button></h3>
  ${txList(recent)}
  `;
}

function avatar() {
  const n = firstName(myName());
  return `<button class="avatar" data-act="view" data-view="settings" aria-label="Pengaturan">${esc((n[0] || '?').toUpperCase())}</button>`;
}

function txInfo(t, fid = null) {
  let icon = '•', title = '', sub = [], amt = t.amount || 0, cls = '';
  switch (t.type) {
    case 'expense': icon = '➖'; title = t.category || 'Pengeluaran'; sub.push(fname(t.folderId)); amt = -amt; cls = 'down'; break;
    case 'income': icon = '➕'; title = t.category || 'Pemasukan'; sub.push('→ ' + fname(t.folderId)); cls = 'up'; break;
    case 'transfer': icon = '🔁'; title = 'Pindah saldo'; sub.push(`${fname(t.fromId)} → ${fname(t.toId)}`); break;
    case 'adjust': icon = '✏️'; title = 'Koreksi saldo'; sub.push(fname(t.folderId)); cls = amt >= 0 ? 'up' : 'down'; break;
    case 'gold_buy': icon = '🪙'; title = `${fname(t.folderId)} +${grams(t.grams)} g`; if (t.fromId) sub.push(`dari ${fname(t.fromId)}`); if (!amt) cls = 'none'; break;
    case 'gold_sell': icon = '🪙'; title = `${fname(t.folderId)} −${grams(t.grams)} g`; if (t.toId) sub.push(`ke ${fname(t.toId)}`); if (!amt) cls = 'none'; break;
    case 'stock_buy': icon = '📈'; title = `${t.ticker} +${num(t.lots)} lot`; sub.push(t.fromId ? `dari ${fname(t.fromId)}` : fname(t.folderId)); if (!amt) cls = 'none'; break;
    case 'stock_sell': icon = '📉'; title = `${t.ticker} −${num(t.lots)} lot`; sub.push(t.toId ? `ke ${fname(t.toId)}` : fname(t.folderId)); if (!amt) cls = 'none'; break;
  }
  if (fid) { // tampilan dari sudut pandang satu folder
    const d = balanceDelta(t, fid);
    if (d) { amt = d; cls = d > 0 ? 'up' : 'down'; } else if (cls !== 'none' && t.type !== 'expense' && t.type !== 'income') cls = '';
  }
  if (t.note) sub.push(t.note);
  sub.push(firstName(t.byName));
  const amtStr = cls === 'none' ? '' : cls ? rpSigned(amt) : rp(amt);
  return { icon: txIcon(t.type), title, sub: sub.join(' · '), amtStr, cls };
}

function txList(list, fid = null) {
  if (!list.length) return emptyState('Belum ada transaksi bulan ini.<br><small>Tekan tombol <b>+</b> di bawah untuk mencatat.</small>');
  let html = '', lastDay = '';
  for (const t of list) {
    if (t.date !== lastDay) { html += `<div class="day">${dayLabel(t.date)}</div>`; lastDay = t.date; }
    const i = txInfo(t, fid);
    html += `<button class="tx" data-act="txDetail" data-id="${t.id}">
      ${i.icon}
      <span class="tx-body"><span class="tx-title">${esc(i.title)}${t._pending ? ' <span class="pend" title="Belum tersinkron">⏳</span>' : ''}</span><span class="tx-sub">${esc(i.sub)}</span></span>
      <span class="tx-amt ${i.cls}">${M(i.amtStr)}</span></button>`;
  }
  return `<div class="txlist card">${html}</div>`;
}

function viewHistory() {
  const filt = S.histFilter || 'all';
  let list = sortTx(monthTx());
  if (filt !== 'all') list = list.filter((t) => t.folderId === filt || t.fromId === filt || t.toId === filt);
  const opts = [`<option value="all">Semua folder</option>`, ...S.folders.map((f) => `<option value="${f.id}" ${filt === f.id ? 'selected' : ''}>${esc(f.name)}${f.archived ? ' (arsip)' : ''}</option>`)];
  let sIn = 0, sOut = 0;
  if (filt === 'all') list.forEach((t) => { if (t.type === 'income') sIn += t.amount; else if (t.type === 'expense') sOut += t.amount; });
  else list.forEach((t) => { const d = balanceDelta(t, filt); if (d > 0) sIn += d; else sOut -= d; });
  return `<header class="top"><div class="brand">Riwayat</div></header>
  ${monthNav()}
  <div class="filter"><select id="histFilter" aria-label="Filter folder">${opts.join('')}</select></div>
  ${list.length ? `<div class="sumrow"><div><span class="tx-ic t-inc sm">${ic('in')}</span><div><small>Masuk</small><b class="up">${rp(sIn)}</b></div></div><div><span class="tx-ic t-exp sm">${ic('out')}</span><div><small>Keluar</small><b class="down">${rp(sOut)}</b></div></div></div>` : ''}
  ${txList(list, filt !== 'all' ? filt : null)}`;
}

function viewCharts() {
  const fs = activeFolders();
  const shown = groupTotals(fs).map((g) => ({ name: g.name, value: g.value, slot: g.slot })).filter((p) => p.value > 0);
  const total = shown.reduce((s, p) => s + p.value, 0);

  const byCat = {};
  monthTx().filter((t) => t.type === 'expense').forEach((t) => { const c = t.category || 'Tanpa kategori'; byCat[c] = (byCat[c] || 0) + t.amount; });
  let cats = Object.entries(byCat).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  if (cats.length > 8) cats = [...cats.slice(0, 7), { label: 'Lainnya (gabungan)', value: cats.slice(7).reduce((s, c) => s + c.value, 0) }];
  const expTotal = cats.reduce((s, c) => s + c.value, 0);

  const months = Array.from({ length: 6 }, (_, i) => monthAdd(S.month, i - 5));
  const groups = months.map((m) => { const st = monthStats(m); return { label: monthShort(m), full: monthName(m), values: [st.inc, st.exp] }; });

  const byPerson = {};
  monthTx().filter((t) => t.type === 'expense').forEach((t) => { const n = firstName(t.byName) || '?'; byPerson[n] = (byPerson[n] || 0) + t.amount; });
  // warna mengikuti orang (urut nama), bukan peringkat
  const persons = Object.entries(byPerson).sort((a, b) => a[0].localeCompare(b[0]));

  const tbl = S.chartTable;
  return `<header class="top"><div class="brand">Grafik</div><button class="chip small" data-act="toggleTable">${tbl ? 'Tampilkan grafik' : 'Tampilkan tabel'}</button></header>
  <section class="card chart">
    <h3>Komposisi aset</h3><div class="sub">${rp(total)} · nilai hari ini</div>
    ${tbl ? table(['Folder', 'Nilai', '%'], shown.map((p) => [p.name, rp(p.value), total ? Math.round((p.value / total) * 100) + '%' : '-'])) : segmentedBar(shown, { unitTotalLabel: 'aset' })}
  </section>
  ${monthNav()}
  <section class="card chart">
    <h3>Pengeluaran per kategori</h3><div class="sub">Total ${rp(expTotal)} · ${monthName(S.month)}</div>
    ${tbl ? table(['Kategori', 'Jumlah'], cats.map((c) => [c.label, rp(c.value)])) : hBars(cats)}
  </section>
  <section class="card chart">
    <h3>Pemasukan vs pengeluaran</h3><div class="sub">6 bulan terakhir</div>
    ${tbl ? table(['Bulan', 'Pemasukan', 'Pengeluaran'], groups.map((g) => [g.full, rp(g.values[0]), rp(g.values[1])])) : groupedColumns(groups, [{ name: 'Pemasukan', slot: 0 }, { name: 'Pengeluaran', slot: 1 }])}
  </section>
  <section class="card chart">
    <h3>Siapa yang belanja</h3><div class="sub">${monthName(S.month)}</div>
    ${persons.length ? (tbl ? table(['Nama', 'Pengeluaran'], persons.map(([n, v]) => [n, rp(v)])) : segmentedBar(persons.map(([n, v], i) => ({ name: n, value: v, slot: i < 2 ? 2 + i : -1 })))) : '<p class="muted small">Belum ada pengeluaran.</p>'}
  </section>`;
}

function viewFolder() {
  const f = folderById(S.folderId);
  if (!f) { S.view = 'home'; return viewHome(); }
  const v = folderValue(f);
  const list = sortTx(monthTx().filter((t) => t.folderId === f.id || t.fromId === f.id || t.toId === f.id));
  const stats = list.reduce((a, t) => { const d = balanceDelta(t, f.id); if (d > 0) a.in += d; else a.out -= d; return a; }, { in: 0, out: 0 });
  let body = '';
  if (f.kind === 'gold') {
    const g = goldPerGram();
    const gr = round6(f.grams || 0);
    const cur = g.price * gr, inv = f.goldCost || 0;
    body = `<section class="card">
      <div class="kv"><span>Emas dimiliki</span><b>${grams(gr)} gram</b></div>
      <div class="kv"><span>Harga per gram</span><b>${g.price ? rp(g.price) : '—'}</b></div>
      <div class="kv"><span>Nilai sekarang</span><b>${g.price ? rp(cur) : '—'}</b></div>
      ${inv ? `<div class="kv"><span>Modal</span><b>${rp(inv)}</b></div>` : ''}
      ${g.price && inv ? `<div class="kv"><span>Untung / rugi</span><b class="${cur - inv >= 0 ? 'up' : 'down'}">${rpSigned(cur - inv)} (${pct(((cur - inv) / inv) * 100)})</b></div>` : ''}
      <div class="note">${g.source ? `Sumber: ${esc(g.source)}${g.time ? ` · ${timeAgo(g.time)}` : ''}` : 'Harga belum didapat.'} <button class="link" data-act="refreshPrices">Perbarui</button></div>
    </section>
    <div class="quick two"><button class="qbtn" data-act="form" data-form="gold" data-mode="buy" data-folder="${f.id}"><span class="qi t-inc">${ic('plus')}</span>Tambah emas</button><button class="qbtn" data-act="form" data-form="gold" data-mode="sell" data-folder="${f.id}"><span class="qi t-exp">${ic('minus')}</span>Kurangi emas</button></div>`;
  } else if (f.kind === 'stock') {
    const hs = holdingsList(f);
    const rows = hs.map((h) => {
      const p = stockPrice(h.ticker), val = p ? h.lots * 100 * p : 0, d = val - h.cost;
      return `<button class="hold" data-act="form" data-form="stock" data-mode="buy" data-folder="${f.id}" data-ticker="${esc(h.ticker)}"><span class="tk">${esc(h.ticker)}</span><div class="hl"><b>${num(h.lots)} lot</b><div class="muted small">${p ? `@${num(p)}` : 'harga belum ada'}${h.cost ? ` · modal ${rp(h.cost)}` : ''}</div></div>
        <div class="r"><b>${p ? rp(val) : '—'}</b>${p && h.cost ? `<div class="small ${d >= 0 ? 'up' : 'down'}">${rpSigned(d)} (${pct((d / h.cost) * 100)})</div>` : ''}</div></button>`;
    }).join('');
    const st = S.stocks;
    body = `<section class="card">${rows || '<p class="muted">Belum ada saham. Tekan "Tambah saham" untuk mencatat saham yang kamu punya.</p>'}
      <div class="note">${S.settings.stockApiUrl ? (st.time ? `Harga diperbarui ${timeAgo(st.time)}${st.failed ? ' (gagal memperbarui)' : ''}` : 'Harga belum didapat.') : 'Atur sumber harga saham di menu Atur.'} <button class="link" data-act="refreshPrices">Perbarui</button></div>
    </section>
    <div class="quick two"><button class="qbtn" data-act="form" data-form="stock" data-mode="buy" data-folder="${f.id}"><span class="qi t-inc">${ic('plus')}</span>Tambah saham</button><button class="qbtn" data-act="form" data-form="stock" data-mode="sell" data-folder="${f.id}"><span class="qi t-exp">${ic('minus')}</span>Kurangi saham</button></div>`;
  }
  const showCash = f.kind === 'cash' || (f.balance || 0) !== 0;
  return `<header class="top"><button class="icon-btn" data-act="view" data-view="home" aria-label="Kembali">‹</button><div class="brand sm">${esc(f.emoji || '')} ${esc(f.name)}</div><button class="icon-btn" data-act="editFolder" data-id="${f.id}" aria-label="Ubah folder">⋯</button></header>
  <section class="hero card"><div class="label">${f.kind === 'cash' ? 'Saldo' : 'Nilai folder'}</div><div class="hero-num ${v < 0 ? 'neg' : ''}">${rp(v)}</div>
    ${showCash && f.kind !== 'cash' ? `<div class="hero-sub"><span>Uang tunai di folder <b>${rp(f.balance || 0)}</b></span></div>` : ''}</section>
  ${body}
  ${f.kind === 'cash' ? `<div class="quick two">
    <button class="qbtn" data-act="form" data-form="income" data-folder="${f.id}"><span class="qi t-inc">${ic('in')}</span>Pemasukan</button>
    <button class="qbtn" data-act="form" data-form="expense" data-folder="${f.id}"><span class="qi t-exp">${ic('out')}</span>Pengeluaran</button></div>` : f.kind !== 'cash' && !(f.balance || 0) ? '' : `<div class="quick two"><button class="qbtn" data-act="form" data-form="transfer" data-folder="${f.id}"><span class="qi t-xfer">${ic('swap')}</span>Pindah uang</button><button class="qbtn" data-act="form" data-form="adjust" data-folder="${f.id}"><span class="qi t-adj">${ic('edit')}</span>Koreksi tunai</button></div>`}
  ${monthNav()}
  ${f.kind !== 'cash' && !(f.balance || 0) ? '' : `<div class="stats"><div class="stat card"><div class="label">Masuk</div><div class="v up">${rp(stats.in)}</div></div><div class="stat card"><div class="label">Keluar</div><div class="v down">${rp(stats.out)}</div></div></div>`}
  ${txList(list, f.id)}`;
}

function viewSettings() {
  const st = S.settings;
  const g = goldPerGram();
  return `<header class="top"><div class="brand">Atur</div></header>
  <section class="card">
    <div class="kv"><span>Masuk sebagai</span><b>${esc(myName())}</b></div>
    <div class="muted small">${esc(S.user.email)}</div>
    <div class="row-btns"><button class="btn" data-act="rename">Ganti nama</button><button class="btn" data-act="logout">Keluar</button></div>
  </section>
  <h3 class="sec">Folder <button class="link right" data-act="newFolder">+ Tambah</button></h3>
  <div class="card list">${S.folders.map((f, i) => `<div class="li ${f.archived ? 'dim' : ''}">
      <span class="fdot" style="background:${slotVar(f.color)}"></span><span class="femoji">${esc(f.emoji || '📁')}</span>
      <span class="grow">${esc(f.name)}<span class="muted small"> · ${GROUP_NAME[groupOf(f)]} · ${KIND[f.kind]}${f.archived ? ' · diarsipkan' : ''}</span></span>
      <button class="icon-btn sm" data-act="moveFolder" data-id="${f.id}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Naik">↑</button>
      <button class="icon-btn sm" data-act="moveFolder" data-id="${f.id}" data-d="1" ${i === S.folders.length - 1 ? 'disabled' : ''} aria-label="Turun">↓</button>
      <button class="icon-btn sm" data-act="editFolder" data-id="${f.id}" aria-label="Ubah">✎</button></div>`).join('')}</div>

  <h3 class="sec">Kategori pengeluaran</h3>
  <div class="card">${catEditor('expenseCats', st.expenseCats)}</div>
  <h3 class="sec">Kategori pemasukan</h3>
  <div class="card">${catEditor('incomeCats', st.incomeCats)}</div>

  <h3 class="sec">Harga emas</h3>
  <form class="card" data-form-settings="gold">
    <p class="small muted">Otomatis dari harga emas dunia (spot), dikonversi ke Rupiah per gram. Harga emas batangan di Indonesia (mis. Antam) biasanya sedikit di atas harga dunia, jadi kamu bisa menambah selisih persen. Atau isi harga manual per gram.</p>
    <div class="kv"><span>Harga dunia/gram</span><b>${S.gold?.spot ? rp(S.gold.spot) : '—'}</b></div>
    <label>Selisih dari harga dunia (%)<input name="goldPremiumPct" inputmode="decimal" value="${esc(String(st.goldPremiumPct || 0).replace('.', ','))}"></label>
    <label>Harga manual per gram (kosongkan = otomatis)<input name="goldManualPrice" class="money" inputmode="numeric" value="${st.goldManualPrice ? num(st.goldManualPrice) : ''}" placeholder="mis. 2.450.000"></label>
    <div class="kv"><span>Harga dipakai</span><b>${g.price ? rp(g.price) : '—'}</b></div>
    <button class="btn primary block" type="submit">Simpan</button>
  </form>

  <h3 class="sec">Harga saham</h3>
  <form class="card" data-form-settings="stock">
    <p class="small muted">Harga saham IDX diambil lewat Google Apps Script milikmu sendiri (gratis). Tempel URL web app-nya di sini — cukup sekali, otomatis berlaku di HP pasangan juga. Panduan ada di README.</p>
    <label>URL Apps Script<input name="stockApiUrl" type="url" value="${esc(st.stockApiUrl || '')}" placeholder="https://script.google.com/macros/s/…/exec"></label>
    <div class="row-btns"><button class="btn primary" type="submit">Simpan</button><button class="btn" type="button" data-act="testScript">Tes</button></div>
  </form>

  <h3 class="sec">Data</h3>
  <div class="card"><button class="btn block" data-act="exportCsv">Unduh semua transaksi (CSV)</button>
  <p class="small muted">Tips: di iPhone, buka lewat Safari → tombol Bagikan → "Tambah ke Layar Utama".</p></div>
  <div class="card"><button class="btn block" data-act="forceUpdate">Perbarui aplikasi</button>
  <p class="small muted">Biasanya pembaruan masuk otomatis. Tekan ini kalau tampilan belum berubah.</p></div>
  <p class="muted small center">AEIN · versi ${esc(verLabel(APP_VERSION))}</p>`;
}
function verLabel(v) {
  const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/.exec(v || '');
  return m ? `${+m[3]}/${+m[2]}/${m[1]} ${m[4]}.${m[5]}` : v;
}

function catEditor(key, cats) {
  return `<div class="chips">${cats.map((c) => `<span class="chip">${esc(c)}<button type="button" class="x" data-act="delCat" data-key="${key}" data-val="${esc(c)}" aria-label="Hapus ${esc(c)}">×</button></span>`).join('')}
    <button class="chip add" data-act="addCat" data-key="${key}">+ Tambah</button></div>`;
}

/* ---------------- Sheet (form bawah) ---------------- */
const sheetEl = $('#sheet');
function openSheet(title, inner, onSubmit, { submitLabel = 'Simpan', extra = '' } = {}) {
  sheetEl.innerHTML = `<div class="backdrop" data-act="closeSheet"></div>
  <form class="panel" novalidate>
    <div class="grab"></div>
    <div class="ph"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-act="closeSheet" aria-label="Tutup">✕</button></div>
    <div class="pb">${inner}</div>
    <div class="pf">${extra}${onSubmit ? `<button class="btn primary block" type="submit">${esc(submitLabel)}</button>` : ''}</div>
  </form>`;
  sheetEl.hidden = false;
  document.body.classList.add('noscroll');
  const form = $('form', sheetEl);
  form.onsubmit = (e) => {
    e.preventDefault();
    try {
      const ok = onSubmit?.(form);
      if (ok !== false) closeSheet();
    } catch (err) { toast(err.message, true); }
  };
  requestAnimationFrame(() => sheetEl.classList.add('open'));
  dragToClose(form);
  const first = $('[autofocus]', form);
  if (first) setTimeout(() => first.focus(), 60);
  return form;
}
// Geser panel ke bawah (dari pegangan/judul, atau saat isi sudah di paling atas) untuk menutup
function dragToClose(panel) {
  const body = $('.pb', panel);
  let y0 = null, dy = 0;
  panel.addEventListener('touchstart', (e) => {
    const onHead = e.target.closest('.grab, .ph');
    if (!onHead && (body.scrollTop > 0 || e.target.closest('input, textarea, select, .chips.scroll'))) { y0 = null; return; }
    y0 = e.touches[0].clientY; dy = 0;
  }, { passive: true });
  panel.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (dy > 0) { panel.style.transition = 'none'; panel.style.transform = `translateY(${dy}px)`; }
  }, { passive: true });
  panel.addEventListener('touchend', () => {
    if (y0 == null) return;
    panel.style.transition = ''; panel.style.transform = '';
    if (dy > 110) closeSheet();
    y0 = null;
  });
}
function closeSheet() {
  sheetEl.classList.remove('open');
  document.body.classList.remove('noscroll');
  setTimeout(() => { if (!sheetEl.classList.contains('open')) { sheetEl.hidden = true; sheetEl.innerHTML = ''; } }, 220);
  if (S.updateReady) reloadSoon();
}

const val = (form, name) => form.querySelector(`.chips[data-name="${name}"] .chip.on`)?.dataset.val ?? form.elements[name]?.value ?? '';
const fail = (m) => { throw new Error(m); };

function moneyInput(name, value, { label = 'Jumlah', big = false, autofocus = false } = {}) {
  return `<label class="${big ? 'big' : ''}">${esc(label)}<div class="money-wrap"><span>Rp</span><input name="${name}" class="money" inputmode="numeric" autocomplete="off" value="${value ? num(value) : ''}" placeholder="0" ${autofocus ? 'autofocus' : ''}></div></label>`;
}
function chips(name, options, selected, { label = '', scroll = false, grid = false } = {}) {
  return `${label ? `<div class="flabel">${esc(label)}</div>` : ''}<div class="chips ${scroll ? 'scroll' : ''} ${grid ? 'grid' : ''}" data-name="${name}">${options
    .map((o) => `<button type="button" class="chip ${o.val === selected ? 'on' : ''}" data-val="${esc(o.val)}">${o.html ?? esc(o.label)}</button>`).join('')}</div>`;
}
const folderOpts = (list, withBal = true) => list.map((f) => ({ val: f.id, html: `<span class="cn">${esc(f.emoji || '')} ${esc(f.name)}</span>${withBal ? `<small>${rp(f.balance || 0)}</small>` : ''}` }));
const dateNote = (t) => `<div class="two-col"><label>Tanggal<input type="date" name="date" value="${t?.date || todayStr()}" max="${todayStr()}"></label><label>Catatan<input name="note" value="${esc(t?.note || '')}" placeholder="opsional" maxlength="80"></label></div>`;
function catPicker(key, selected, label) {
  const list = S.settings[key] || [];
  return `<div class="flabel">${esc(label)}</div><div class="chips" data-name="category">${list
    .map((c) => `<button type="button" class="chip ${c === selected ? 'on' : ''}" data-val="${esc(c)}">${esc(c)}</button>`).join('')}
    <button type="button" class="addchip" data-act="addCatInline" data-key="${key}">+ Kategori</button></div>
    ${list.length ? '' : '<div class="small muted">Belum ada kategori. Tekan "+ Kategori" untuk menambah (opsional).</div>'}`;
}
const lastKey = (k) => localStorage.getItem('aein_last_' + k);
const setLast = (k, v) => localStorage.setItem('aein_last_' + k, v);

function editButtons(old) {
  return old ? `<button type="button" class="btn danger" data-act="deleteTx" data-id="${old.id}">Hapus</button>` : '';
}

function formExpense(old, preset = {}) {
  const cashF = activeFolders().filter((f) => f.kind === 'cash' || f.id === old?.folderId || f.id === preset.folder);
  const fs = cashF.length ? cashF : activeFolders();
  const fid = old?.folderId || preset.folder || lastKey('expFolder') || fs.find((f) => f.kind === 'cash')?.id || fs[0]?.id;
  const cat = old?.category || '';
  openSheet(old ? 'Ubah pengeluaran' : 'Pengeluaran', `
    ${moneyInput('amount', old?.amount, { big: true, autofocus: !old })}
    ${chips('folderId', folderOpts(fs), folderById(fid) && !folderById(fid).archived ? fid : fs[0]?.id, { label: 'Dari folder', grid: true })}
    ${catPicker('expenseCats', cat, 'Kategori')}
    ${dateNote(old)}`, (form) => {
    const amount = parseMoney(val(form, 'amount'));
    if (amount <= 0) fail('Isi jumlah pengeluaran.');
    const folderId = val(form, 'folderId') || fail('Pilih folder.');
    const category = val(form, 'category');
    setLast('expFolder', folderId);
    commitTx([{ type: 'expense', amount, folderId, category, note: val(form, 'note').trim(), date: val(form, 'date') || todayStr() }], old);
    toast(old ? 'Pengeluaran diubah' : `Tercatat: ${rp(amount)}`);
  }, { extra: editButtons(old) });
}

function formIncome(old, preset = {}) {
  let fs = activeFolders();
  if (!old && preset.folder) fs = [...fs.filter((f) => f.id === preset.folder), ...fs.filter((f) => f.id !== preset.folder)];
  const rows = fs.map((f) => {
    const v = old && old.folderId === f.id ? old.amount : '';
    return `<div class="inc-row"><span class="inc-name"><span class="fdot" style="background:${slotVar(f.color)}"></span>${esc(f.emoji || '')} ${esc(f.name)}</span>
      <div class="money-wrap sm"><span>Rp</span><input name="inc_${f.id}" class="money" inputmode="numeric" value="${v ? num(v) : ''}" placeholder="0"></div></div>`;
  }).join('');
  const form = openSheet(old ? 'Ubah pemasukan' : 'Pemasukan', `
    ${catPicker('incomeCats', old?.category || '', 'Sumber')}
    <div class="flabel">Masukkan ke folder <span class="muted small">(bisa dibagi ke beberapa folder)</span></div>
    <div class="inc-rows">${rows}</div>
    <div class="kv total"><span>Total</span><b id="incTotal">${rp(old?.amount || 0)}</b></div>
    ${dateNote(old)}`, (form) => {
    const list = [];
    const base = { type: 'income', category: val(form, 'category'), note: val(form, 'note').trim(), date: val(form, 'date') || todayStr() };
    for (const f of fs) { const a = parseMoney(form.elements['inc_' + f.id].value); if (a > 0) list.push({ ...base, amount: a, folderId: f.id }); }
    if (!list.length) fail('Isi jumlah di minimal satu folder.');
    commitTx(list, old);
    toast(`Pemasukan ${rp(list.reduce((s, t) => s + t.amount, 0))} tercatat`);
  }, { extra: editButtons(old) });
  form.addEventListener('input', () => {
    const tot = fs.reduce((s, f) => s + parseMoney(form.elements['inc_' + f.id].value), 0);
    $('#incTotal', form).textContent = rp(tot);
  });
  if (!old && preset.folder) form.elements['inc_' + preset.folder]?.focus();
}

function formTransfer(old, preset = {}) {
  const fs = activeFolders();
  const from = old?.fromId || preset.folder || fs[0]?.id;
  const to = old?.toId || fs.find((f) => f.id !== from)?.id;
  openSheet(old ? 'Ubah pindah saldo' : 'Pindah saldo', `
    ${moneyInput('amount', old?.amount, { big: true, autofocus: !old })}
    ${chips('fromId', folderOpts(fs), from, { label: 'Dari', grid: true })}
    ${chips('toId', folderOpts(fs), to, { label: 'Ke', grid: true })}
    ${dateNote(old)}`, (form) => {
    const amount = parseMoney(val(form, 'amount'));
    if (amount <= 0) fail('Isi jumlah.');
    const fromId = val(form, 'fromId'), toId = val(form, 'toId');
    if (!fromId || !toId) fail('Pilih folder asal dan tujuan.');
    if (fromId === toId) fail('Folder asal dan tujuan harus berbeda.');
    commitTx([{ type: 'transfer', amount, fromId, toId, note: val(form, 'note').trim(), date: val(form, 'date') || todayStr() }], old);
    toast(`Dipindahkan ${rp(amount)}`);
  }, { extra: editButtons(old) });
}

function formAdjust(old, preset = {}) {
  const fs = activeFolders();
  const fid = old?.folderId || preset.folder || fs[0]?.id;
  const balOf = (id) => (folderById(id)?.balance || 0) - (old && old.folderId === id ? old.amount : 0);
  const form = openSheet('Koreksi saldo', `
    <p class="small muted">Pakai ini untuk mengisi saldo awal atau menyamakan saldo dengan uang sebenarnya. Selisihnya akan dicatat.</p>
    ${chips('folderId', folderOpts(fs), fid, { label: 'Folder', grid: true })}
    <div class="kv"><span>Saldo tercatat</span><b id="adjCur">${rp(balOf(fid))}</b></div>
    ${moneyInput('target', old ? balOf(fid) + old.amount : '', { label: 'Saldo sebenarnya sekarang', big: true })}
    <label class="check"><input type="checkbox" name="neg"> Saldo minus</label>
    ${dateNote(old)}`, (form) => {
    const folderId = val(form, 'folderId');
    let target = parseMoney(val(form, 'target'));
    if (form.elements.neg.checked) target = -target;
    const delta = target - balOf(folderId);
    if (!delta && !old) fail('Saldo sudah sama, tidak ada yang dikoreksi.');
    commitTx(delta ? [{ type: 'adjust', amount: delta, folderId, note: val(form, 'note').trim(), date: val(form, 'date') || todayStr() }] : [], old);
    toast('Saldo dikoreksi');
  }, { extra: editButtons(old) });
  form.addEventListener('chip', () => { $('#adjCur', form).textContent = rp(balOf(val(form, 'folderId'))); });
}

// Kondisi folder investasi "seandainya transaksi lama dibatalkan" (untuk edit)
function stateWithout(f, old, ticker) {
  let g = f.grams || 0, gc = f.goldCost || 0;
  const h = { ...((f.holdings || {})[ticker] || { lots: 0, cost: 0 }) };
  if (old && old.folderId === f.id) {
    for (const [, field, d] of effects(old)) {
      if (field === 'grams') g -= d;
      if (field === 'goldCost') gc -= d;
      if (field === `holdings.${ticker}.lots`) h.lots -= d;
      if (field === `holdings.${ticker}.cost`) h.cost -= d;
    }
  }
  return { grams: round6(g), goldCost: gc, lots: round6(h.lots || 0), cost: h.cost || 0 };
}

function formGold(old, preset = {}) {
  const mode = old ? (old.type === 'gold_sell' ? 'sell' : 'buy') : preset.mode || 'buy';
  const golds = activeFolders().filter((f) => f.kind === 'gold');
  if (!golds.length) return toast('Buat folder jenis Emas dulu di menu Atur.', true);
  const last = lastKey('goldFolder');
  const fid = old?.folderId || preset.folder || (golds.some((f) => f.id === last) ? last : golds[0].id);
  const sell = mode === 'sell';
  const gp = goldPerGram().price;
  const gOpts = golds.map((f) => ({ val: f.id, html: `<span class="cn">${esc(f.emoji || '')} ${esc(f.name)}</span><small>${grams(f.grams)} g</small>` }));
  const form = openSheet(old ? 'Ubah emas' : sell ? 'Kurangi emas' : 'Tambah emas', `
    ${chips('mode', [{ val: 'buy', label: '+ Tambah' }, { val: 'sell', label: '− Kurangi / jual' }], mode)}
    ${golds.length > 1 ? chips('folderId', gOpts, fid, { label: 'Jenis emas', grid: true }) : `<input type="hidden" name="folderId" value="${fid}">`}
    <label class="big">Berat (gram)<div class="money-wrap"><input name="grams" inputmode="decimal" autocomplete="off" value="${old ? String(old.grams).replace('.', ',') : ''}" placeholder="0" ${old ? '' : 'autofocus'}><span>g</span></div></label>
    <div class="small muted" id="goldOwn"></div>
    <div class="live" id="goldHint"></div>
    ${dateNote(old)}`, (form) => {
    const folderId = val(form, 'folderId');
    const g = round6(parseGram(form.elements.grams.value));
    if (g <= 0) fail('Isi berat emas.');
    setLast('goldFolder', folderId);
    const base = { folderId, grams: g, note: val(form, 'note').trim(), date: val(form, 'date') || todayStr() };
    if (sell) {
      const st = stateWithout(folderById(folderId), old, '');
      if (g > st.grams + 1e-9) fail(`Emas tidak cukup (punya ${grams(st.grams)} g).`);
      const cost = st.grams ? Math.round((st.goldCost / st.grams) * g) : 0;
      // transaksi lama yang mencatat uang tetap dipertahankan saat diubah
      commitTx([{ ...base, type: 'gold_sell', cost, amount: old?.amount || 0, toId: old?.toId }], old);
    } else {
      commitTx([{ ...base, type: 'gold_buy', amount: old?.amount || 0, fromId: old?.fromId }], old);
    }
    toast(`${fname(folderId)} ${sell ? '−' : '+'}${grams(g)} g tersimpan`);
  }, { extra: editButtons(old) });
  const update = () => {
    const f = folderById(val(form, 'folderId'));
    const own = stateWithout(f, old, '').grams;
    $('#goldOwn', form).textContent = `Dimiliki di ${f.name}: ${grams(own)} g`;
    const g = parseGram(form.elements.grams.value);
    $('#goldHint', form).innerHTML = gp
      ? `<div class="live-row"><span>Harga emas sekarang</span><b>${rp(gp)}/gram</b></div>${g > 0 ? `<div class="live-row big"><span>Nilai ${grams(g)} g</span><b>${rp(g * gp)}</b></div>` : ''}`
      : `<div class="small muted">Harga emas belum tersedia, nilai akan dihitung begitu online.</div>`;
  };
  update();
  form.addEventListener('input', update);
  form.addEventListener('chip', (e) => {
    if (e.detail === 'mode' && val(form, 'mode') !== mode) { closeSheet(); setTimeout(() => formGold(old, { ...preset, mode: val(form, 'mode'), folder: val(form, 'folderId') }), 230); return; }
    update();
  });
}

function formStock(old, preset = {}) {
  const mode = old ? (old.type === 'stock_sell' ? 'sell' : 'buy') : preset.mode || 'buy';
  const stocksF = activeFolders().filter((f) => f.kind === 'stock');
  if (!stocksF.length) return toast('Buat folder jenis Saham dulu di menu Atur.', true);
  const fid = old?.folderId || preset.folder || stocksF[0].id;
  const sell = mode === 'sell';
  const owned = holdingsList(folderById(fid));
  // Harga rata-rata lama (untuk edit) = modal / (lot × 100)
  const oldPrice = old && !sell && old.amount && old.lots ? Math.round((old.amount / (old.lots * 100)) * 100) / 100 : '';
  const form = openSheet(old ? `Ubah saham` : sell ? 'Kurangi saham' : 'Tambah saham', `
    ${chips('mode', [{ val: 'buy', label: '+ Tambah' }, { val: 'sell', label: '− Kurangi / jual' }], mode)}
    ${stocksF.length > 1 ? chips('folderId', folderOpts(stocksF, false), fid, { label: 'Folder saham', grid: true }) : `<input type="hidden" name="folderId" value="${fid}">`}
    <label>Kode saham<input name="ticker" value="${esc(old?.ticker || preset.ticker || '')}" placeholder="mis. BBCA" autocapitalize="characters" autocomplete="off" maxlength="6" ${old || preset.ticker ? '' : 'autofocus'}></label>
    ${owned.length ? `<div class="chips small" id="ownedChips">${owned.map((h) => `<button type="button" class="chip" data-act="pickTicker" data-val="${h.ticker}">${h.ticker} · ${num(h.lots)} lot</button>`).join('')}</div>` : ''}
    ${sell ? `<label>Jumlah lot yang dikurangi<input name="lots" inputmode="numeric" value="${old?.lots || ''}" placeholder="0" ${preset.ticker ? 'autofocus' : ''}></label>`
      : `<div class="two-col">
      <label>Jumlah lot<input name="lots" inputmode="numeric" value="${old?.lots || ''}" placeholder="0" ${preset.ticker ? 'autofocus' : ''}></label>
      <label>Harga rata-rata <span class="muted">(opsional)</span><input name="price" inputmode="decimal" autocomplete="off" value="${oldPrice ? String(oldPrice).replace('.', ',') : ''}" placeholder="mis. 66,54"></label>
    </div>
    <div class="small muted">1 lot = 100 lembar. Isi harga rata-rata kalau mau melihat untung/rugi.</div>`}
    <div class="live" id="stockHint"></div>
    ${dateNote(old)}`, (form) => {
    const folderId = val(form, 'folderId');
    const ticker = form.elements.ticker.value.trim().toUpperCase();
    if (!/^[A-Z0-9]{2,6}$/.test(ticker)) fail('Kode saham tidak valid (contoh: BBCA).');
    const lots = parseInt(form.elements.lots.value.replace(/\D/g, ''), 10) || 0;
    if (lots <= 0) fail('Isi jumlah lot.');
    const base = { folderId, ticker, lots, note: val(form, 'note').trim(), date: val(form, 'date') || todayStr() };
    if (sell) {
      const st = stateWithout(folderById(folderId), old, ticker);
      if (lots > st.lots) fail(`Lot ${ticker} tidak cukup (punya ${num(st.lots)} lot).`);
      const cost = st.lots ? Math.round((st.cost / st.lots) * lots) : 0;
      // transaksi lama yang mencatat uang tetap dipertahankan saat diubah
      commitTx([{ ...base, type: 'stock_sell', cost, amount: old?.amount || 0, toId: old?.toId }], old);
    } else {
      const price = parsePrice(form.elements.price.value);
      commitTx([{ ...base, type: 'stock_buy', amount: price > 0 ? Math.round(lots * 100 * price) : 0, fromId: old?.fromId }], old);
    }
    toast(`${ticker} ${sell ? '−' : '+'}${num(lots)} lot tersimpan`);
    if (!stockPrice(ticker)) setTimeout(() => refreshPrices(true), 800);
  }, { extra: editButtons(old) });
  const hint = (e) => {
    const t = form.elements.ticker.value.trim().toUpperCase();
    const l = parseInt(form.elements.lots.value, 10) || 0;
    const pr = form.elements.price ? parsePrice(form.elements.price.value) : 0;
    const p = stockPrice(t);
    const box = $('#stockHint', form);
    if (!/^[A-Z0-9]{2,6}$/.test(t)) { box.innerHTML = ''; return; }
    if (p) {
      const modal = pr > 0 && l > 0 ? l * 100 * pr : 0;
      const d = modal ? l * 100 * p - modal : 0;
      box.innerHTML = `<div class="live-row"><span>Harga ${esc(t)} sekarang</span><b>${rp(p)}/lembar</b></div>${l ? `<div class="live-row big"><span>Nilai ${num(l)} lot</span><b>${rp(l * 100 * p)}</b></div>` : ''}${modal ? `<div class="live-row"><span>Modal ${rp(modal)}</span><b class="${d >= 0 ? 'up' : 'down'}">${rpSigned(d)} (${pct((d / modal) * 100)})</b></div>` : ''}`;
    } else if (!S.settings.stockApiUrl) {
      box.innerHTML = `<div class="small muted">Nilai otomatis muncul setelah sumber harga saham dipasang (menu Atur → Harga saham).</div>`;
    } else {
      box.innerHTML = `<div class="small muted">${lookupBusy === t ? `Mencari harga ${esc(t)}…` : `Harga ${esc(t)} belum ditemukan.`}</div>`;
    }
  };
  // Cari harga saham begitu kode selesai diketik
  let lookupT, lookupBusy = '';
  const lookup = () => {
    clearTimeout(lookupT);
    const t = form.elements.ticker.value.trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(t) || stockPrice(t) || !S.settings.stockApiUrl || !navigator.onLine) return;
    lookupT = setTimeout(async () => {
      lookupBusy = t; hint();
      const st = await fetchStocks([t], { scriptUrl: S.settings.stockApiUrl });
      lookupBusy = '';
      if (st) S.stocks = st;
      hint();
    }, 500);
  };
  form.addEventListener('input', (e) => { hint(e); if (e.target.name === 'ticker') lookup(); });
  if (form.elements.ticker.value) lookup();
  form.addEventListener('chip', (e) => {
    if (e.detail === 'mode' && val(form, 'mode') !== mode) { closeSheet(); setTimeout(() => formStock(old, { ...preset, mode: val(form, 'mode'), folder: val(form, 'folderId'), ticker: form.elements.ticker.value }), 230); }
  });
  hint();
}

const FORMS = { expense: formExpense, income: formIncome, transfer: formTransfer, adjust: formAdjust, gold: formGold, stock: formStock };
const FORM_OF = { expense: 'expense', income: 'income', transfer: 'transfer', adjust: 'adjust', gold_buy: 'gold', gold_sell: 'gold', stock_buy: 'stock', stock_sell: 'stock' };

function openActions() {
  openSheet('Catat', `<div class="actions">
    <button type="button" class="act" data-act="form" data-form="expense">${txIcon('expense', true)}Pengeluaran</button>
    <button type="button" class="act" data-act="form" data-form="income">${txIcon('income', true)}Pemasukan</button>
    <button type="button" class="act" data-act="form" data-form="transfer">${txIcon('transfer', true)}Pindah saldo</button>
    <button type="button" class="act" data-act="form" data-form="gold">${txIcon('gold_buy', true)}Emas</button>
    <button type="button" class="act" data-act="form" data-form="stock">${txIcon('stock_buy', true)}Saham</button>
    <button type="button" class="act" data-act="form" data-form="adjust">${txIcon('adjust', true)}Koreksi saldo</button>
  </div>`, null);
}

function formFolder(f) {
  const used = new Set(S.folders.filter((x) => x !== f).map((x) => x.color));
  const hasData = f && ((f.balance || 0) !== 0 || (f.grams || 0) > 0 || holdingsList(f).length);
  const form = openSheet(f ? 'Ubah folder' : 'Folder baru', `
    <label>Nama folder<input name="name" value="${esc(f?.name || '')}" required maxlength="40" placeholder="mis. Tabungan Liburan" ${f ? '' : 'autofocus'}></label>
    <label>Emoji<input name="emoji" value="${esc(f?.emoji || '📁')}" maxlength="4" class="emoji-in"></label>
    ${f ? `<div class="kv"><span>Jenis</span><b>${KIND[f.kind]}</b></div>` : chips('kind', [{ val: 'cash', label: '💵 Uang' }, { val: 'gold', label: '🪙 Emas' }, { val: 'stock', label: '📈 Saham' }], 'cash', { label: 'Jenis' })}
    ${chips('group', GROUPS.map((g) => ({ val: g.id, label: `${g.emoji} ${g.name}` })), f ? groupOf(f) : 'tabungan', { label: 'Masuk grup' })}
    ${f ? `<label class="check"><input type="checkbox" name="archived" ${f.archived ? 'checked' : ''}> Arsipkan (sembunyikan dari beranda)</label>${hasData && !f.archived ? '<p class="small muted">Folder ini masih punya saldo. Pindahkan dulu saldonya sebelum diarsipkan agar total aset tetap benar.</p>' : ''}` : ''}`,
  (form) => {
    const name = form.elements.name.value.trim();
    if (!name) fail('Isi nama folder.');
    const emoji = form.elements.emoji.value.trim() || '📁';
    if (f) {
      updateDoc(doc(foldersCol, f.id), { name, emoji, group: val(form, 'group') || groupOf(f), archived: form.elements.archived.checked }).catch((e) => toast(e.message, true));
    } else {
      let color = 0; while (used.has(color) && color < 64) color++;
      const order = Math.max(-1, ...S.folders.map((x) => x.order ?? 0)) + 1;
      setDoc(doc(foldersCol), { name, emoji, kind: val(form, 'kind') || 'cash', group: val(form, 'group') || 'tabungan', order, color, archived: false, balance: 0, grams: 0, goldCost: 0, holdings: {}, createdAt: serverTimestamp() }).catch((e) => toast(e.message, true));
    }
    toast(f ? 'Folder disimpan' : 'Folder dibuat');
  });
  // Emas/Saham otomatis masuk grup Aset
  form.addEventListener('chip', (e) => {
    if (e.detail !== 'kind') return;
    const k = val(form, 'kind');
    const target = k === 'cash' ? 'tabungan' : 'aset';
    $$('.chips[data-name=group] .chip', form).forEach((c) => c.classList.toggle('on', c.dataset.val === target));
  });
}

function txDetail(id) {
  const t = S.txs.find((x) => x.id === id);
  if (!t) return;
  const i = txInfo(t);
  openSheet('Detail transaksi', `
    <div class="detail-head">${txIcon(t.type, true)}<div><div class="tx-title">${esc(i.title)}</div><div class="tx-amt ${i.cls} lg">${i.amtStr}</div></div></div>
    <div class="kv"><span>Tanggal</span><b>${dayLabel(t.date)} · ${esc(t.date)}</b></div>
    ${t.folderId ? `<div class="kv"><span>Folder</span><b>${esc(fname(t.folderId))}</b></div>` : ''}
    ${t.fromId ? `<div class="kv"><span>Dari</span><b>${esc(fname(t.fromId))}</b></div>` : ''}
    ${t.toId ? `<div class="kv"><span>Ke</span><b>${esc(fname(t.toId))}</b></div>` : ''}
    ${t.category ? `<div class="kv"><span>Kategori</span><b>${esc(t.category)}</b></div>` : ''}
    ${t.note ? `<div class="kv"><span>Catatan</span><b>${esc(t.note)}</b></div>` : ''}
    <div class="kv"><span>Dicatat oleh</span><b>${esc(t.byName)}${t.editedBy ? ` (diubah ${esc(t.editedBy)})` : ''}</b></div>
    ${t._pending ? '<p class="small muted">⏳ Belum tersinkron ke server.</p>' : ''}`,
  null, { extra: `<div class="row-btns"><button type="button" class="btn danger" data-act="deleteTx" data-id="${t.id}">Hapus</button><button type="button" class="btn primary" data-act="editTx" data-id="${t.id}">Ubah</button></div>` });
}

/* ---------------- Toast & tooltip ---------------- */
let toastT;
function toast(msg, err = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(toastT);
  toastT = setTimeout(() => { el.className = 'toast'; }, err ? 3500 : 2000);
}
function showTip(el) {
  const tip = $('#tip');
  tip.textContent = el.dataset.tip;
  tip.hidden = false;
  const r = el.getBoundingClientRect();
  const tw = tip.offsetWidth;
  tip.style.left = Math.max(8, Math.min(window.innerWidth - tw - 8, r.left + r.width / 2 - tw / 2)) + 'px';
  tip.style.top = Math.max(8, r.top - tip.offsetHeight - 8) + 'px';
  clearTimeout(showTip.t);
  showTip.t = setTimeout(() => { tip.hidden = true; }, 2600);
}

/* ---------------- Harga ---------------- */
let priceBusy = false;
async function refreshPrices(force = false) {
  if (priceBusy || !navigator.onLine) return;
  priceBusy = true;
  try {
    const hasGold = S.folders.some((f) => f.kind === 'gold');
    const tickers = S.folders.filter((f) => f.kind === 'stock').flatMap((f) => holdingsList(f).map((h) => h.ticker));
    const url = S.settings.stockApiUrl;
    const [g, st] = await Promise.all([
      hasGold || S.view === 'settings' ? fetchGold({ force, scriptUrl: url }) : S.gold,
      tickers.length ? fetchStocks(tickers, { force, scriptUrl: url }) : S.stocks,
    ]);
    const changed = g !== S.gold || st !== S.stocks;
    S.gold = g; S.stocks = st;
    if (changed) render();
    if (force) toast(st?.failed ? 'Gagal mengambil harga saham' : 'Harga diperbarui', !!st?.failed);
  } finally { priceBusy = false; }
}

/* ---------------- Aksi (event delegation) ---------------- */
const ACTIONS = {
  authMode: (el) => renderAuth(el.dataset.mode),
  forgot: async () => {
    const email = $('#authForm [name=email]').value.trim();
    if (!email) return renderAuth('login', 'Isi email dulu, lalu tekan "Lupa password".');
    try { await sendPasswordResetEmail(auth, email); renderAuth('login', 'Link reset password sudah dikirim ke email.'); } catch (e) { renderAuth('login', authErr(e)); }
  },
  logout: async () => { if (confirm('Keluar dari AEIN?')) { unsubscribe(); await signOut(auth); } },
  rename: async () => {
    const n = prompt('Nama panggilan', myName());
    if (n && n.trim()) { await updateProfile(auth.currentUser, { displayName: n.trim() }); S.user = auth.currentUser; render(); }
  },
  view: (el) => { S.view = el.dataset.view; closeSheet(); render(); window.scrollTo(0, 0); },
  toggleHide: () => {
    S.hide = !S.hide;
    localStorage.setItem('aein_hide', S.hide ? '1' : '0');
    render();
  },
  toggleGroup: (el) => {
    S.open[el.dataset.id] = !S.open[el.dataset.id];
    localStorage.setItem('aein_open', JSON.stringify(S.open));
    render();
  },
  openFolder: (el) => { S.view = 'folder'; S.folderId = el.dataset.id; render(); window.scrollTo(0, 0); },
  month: (el) => { const m = monthAdd(S.month, +el.dataset.d); if (m <= curMonth()) { S.month = m; subTx(); render(); } },
  fab: () => openActions(),
  form: (el) => {
    const fn = FORMS[el.dataset.form];
    const preset = { folder: el.dataset.folder || (S.view === 'folder' ? S.folderId : undefined), mode: el.dataset.mode, ticker: el.dataset.ticker };
    if (sheetEl.classList.contains('open')) { closeSheet(); setTimeout(() => fn(null, preset), 230); } else fn(null, preset);
  },
  closeSheet: () => closeSheet(),
  forceUpdate: () => forceUpdate(),
  txDetail: (el) => txDetail(el.dataset.id),
  editTx: (el) => {
    const t = S.txs.find((x) => x.id === el.dataset.id);
    closeSheet();
    if (t) setTimeout(() => FORMS[FORM_OF[t.type]](t), 230);
  },
  deleteTx: (el) => {
    const t = S.txs.find((x) => x.id === el.dataset.id);
    if (!t || !confirm('Hapus transaksi ini? Saldo akan dikembalikan.')) return;
    commitTx([], t);
    closeSheet();
    toast('Transaksi dihapus');
  },
  newFolder: () => formFolder(null),
  editFolder: (el) => formFolder(folderById(el.dataset.id)),
  moveFolder: (el) => {
    const i = S.folders.findIndex((f) => f.id === el.dataset.id), j = i + +el.dataset.d;
    if (j < 0 || j >= S.folders.length) return;
    const b = writeBatch(db);
    b.update(doc(foldersCol, S.folders[i].id), { order: j });
    b.update(doc(foldersCol, S.folders[j].id), { order: i });
    S.folders.forEach((f, k) => { if (f.order !== k && k !== i && k !== j) b.update(doc(foldersCol, f.id), { order: k }); });
    b.commit().catch((e) => toast(e.message, true));
  },
  addCat: (el) => {
    const n = prompt('Nama kategori baru');
    if (!n || !n.trim()) return;
    const key = el.dataset.key, list = [...S.settings[key]];
    if (!list.includes(n.trim())) list.push(n.trim());
    saveSettings({ [key]: list });
  },
  addCatInline: (el) => {
    const n = (prompt('Nama kategori baru') || '').trim();
    if (!n) return;
    const key = el.dataset.key, list = [...(S.settings[key] || [])];
    if (!list.includes(n)) { list.push(n); saveSettings({ [key]: list }); }
    const grp = el.parentElement;
    $$('.chip', grp).forEach((c) => c.classList.remove('on'));
    let chip = $$('.chip', grp).find((c) => c.dataset.val === n);
    if (!chip) {
      chip = document.createElement('button');
      chip.type = 'button'; chip.className = 'chip'; chip.dataset.val = n; chip.textContent = n;
      grp.insertBefore(chip, el);
    }
    chip.classList.add('on');
    grp.nextElementSibling?.classList.contains('small') && grp.nextElementSibling.remove();
  },
  delCat: (el) => {
    const key = el.dataset.key;
    if (!confirm(`Hapus kategori "${el.dataset.val}"? Transaksi lama tetap aman.`)) return;
    saveSettings({ [key]: S.settings[key].filter((c) => c !== el.dataset.val) });
  },
  refreshPrices: () => refreshPrices(true),
  testScript: async () => {
    const url = $('[name=stockApiUrl]').value.trim();
    if (!url) return toast('Isi URL dulu.', true);
    toast('Mengetes…');
    try {
      const j = await testScript(url);
      if (j?.prices?.BBCA) toast(`Berhasil! BBCA = ${rp(j.prices.BBCA)}`);
      else toast('Terhubung, tapi harga tidak ditemukan: ' + JSON.stringify(j?.errors || j).slice(0, 80), true);
    } catch (e) { toast('Gagal: ' + e.message + '. Cek URL & akses "Anyone".', true); }
  },
  toggleTable: () => { S.chartTable = !S.chartTable; render(); },
  pickTicker: (el) => { const f = el.closest('form'); f.elements.ticker.value = el.dataset.val; f.dispatchEvent(new Event('input')); },
  exportCsv: async () => {
    toast('Menyiapkan data…');
    try {
      const snap = await getDocs(txCol);
      const rows = sortTx(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      const head = ['tanggal', 'jenis', 'jumlah', 'folder', 'dari', 'ke', 'kategori', 'gram', 'kode', 'lot', 'catatan', 'oleh'];
      const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const csv = [head.join(','), ...rows.map((t) => [t.date, t.type, t.amount, t.folderId && fname(t.folderId), t.fromId && fname(t.fromId), t.toId && fname(t.toId), t.category, t.grams, t.ticker, t.lots, t.note, t.byName].map(q).join(','))].join('\n');
      const file = new File(['﻿' + csv], `aein-${todayStr()}.csv`, { type: 'text/csv' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Data AEIN' });
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); }
    } catch (e) { if (e.name !== 'AbortError') toast('Gagal: ' + e.message, true); }
  },
};

function saveSettings(patch) {
  const settings = { ...S.settings, ...patch };
  S.settings = settings;
  render();
  setDoc(hhRef, { settings }, { merge: true }).catch((e) => toast(e.message, true));
}

document.addEventListener('click', (e) => {
  const chip = e.target.closest('.chips[data-name] .chip');
  if (chip) {
    const grp = chip.parentElement;
    $$('.chip', grp).forEach((c) => c.classList.toggle('on', c === chip));
    chip.closest('form')?.dispatchEvent(new CustomEvent('chip', { detail: grp.dataset.name }));
    return;
  }
  const el = e.target.closest('[data-act]');
  if (el) { e.preventDefault(); ACTIONS[el.dataset.act]?.(el); return; }
  const tipEl = e.target.closest('[data-tip]');
  if (tipEl) showTip(tipEl);
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.classList?.contains('money')) {
    const n = parseMoney(t.value);
    t.value = n ? num(n) : '';
  }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'histFilter') { S.histFilter = e.target.value; e.target.blur(); render(); }
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-form-settings]');
  if (!f) return;
  e.preventDefault();
  if (f.dataset.formSettings === 'gold') {
    const p = parseFloat(String(f.elements.goldPremiumPct.value).replace(',', '.')) || 0;
    saveSettings({ goldPremiumPct: p, goldManualPrice: parseMoney(f.elements.goldManualPrice.value) });
  } else {
    saveSettings({ stockApiUrl: f.elements.stockApiUrl.value.trim() });
    setTimeout(() => refreshPrices(true), 300);
  }
  document.activeElement?.blur();
  toast('Pengaturan disimpan');
});

$('#nav').addEventListener('click', (e) => {
  const b = e.target.closest('[data-view]');
  if (b) { S.view = b.dataset.view; render(); window.scrollTo(0, 0); if (S.view === 'settings') refreshPrices(); }
});
$('#fab').addEventListener('click', openActions);

window.addEventListener('online', () => { S.online = true; render(); refreshPrices(); });
window.addEventListener('offline', () => { S.online = false; render(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    refreshPrices();
    swReg?.update().catch(() => {});
  }
});

onAuthStateChanged(auth, (u) => {
  S.user = u;
  S.denied = false;
  if (!u) {
    unsubscribe();
    document.body.classList.remove('in-app');
    $('#nav').hidden = true; $('#fab').hidden = true;
    closeSheet();
    renderAuth('login');
    return;
  }
  subscribe();
  render();
});

// Pembaruan otomatis: cek versi baru tiap aplikasi dibuka/kembali ke depan, lalu muat ulang sendiri
let swReg = null;
if ('serviceWorker' in navigator && !CFG.useEmulator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || S.updateReady) return;
    S.updateReady = true;
    if (!sheetEl.classList.contains('open')) reloadSoon();
  });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').then((r) => { swReg = r; }).catch(() => {}));
}
function reloadSoon() {
  toast('Memasang versi terbaru…');
  setTimeout(() => location.reload(), 1200); // beri waktu data tersimpan dulu
}
async function forceUpdate() {
  if (!navigator.onLine) return toast('Sedang offline. Coba lagi saat ada internet.', true);
  toast('Mengambil versi terbaru…');
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
    await Promise.all(regs.map((r) => r.unregister()));
    await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  } catch (e) { console.warn(e); }
  setTimeout(() => location.reload(), 800);
}
