// Uji end-to-end: 2 HP (Ateng & Sherina) memakai emulator Firebase.
// Jalankan: emulator aktif + ./test/serve.sh + python http.server di test/www:5173, lalu `node test/e2e.cjs`
const { chromium, devices } = require('playwright');
const assert = require('assert');
const fs = require('fs');

const APP = 'http://localhost:5173/';
const SHOTS = __dirname + '/../test-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const SCRIPT = 'https://script.google.com/macros/s/TEST/exec';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function newPhone(browser, name) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 });
  // Harga dipalsukan supaya uji tidak bergantung internet
  await ctx.route(/currency-api/, (r) => r.fulfill({ json: { date: '2026-12-12', xau: { idr: 70000000 } }, headers: { 'access-control-allow-origin': '*' } }));
  await ctx.route(/script\.google\.com/, (r) => {
    const u = new URL(r.request().url());
    const t = (u.searchParams.get('tickers') || '').split(',').filter(Boolean);
    const px = { BBCA: 9500, TLKM: 3100, TRUE: 27, ELPI: 422 };
    r.fulfill({ json: { ok: true, prices: Object.fromEntries(t.map((x) => [x, px[x] || 1000])) }, headers: { 'access-control-allow-origin': '*' } });
  });
  const page = await ctx.newPage();
  const phone = { ctx, page, name, nextPrompt: '' };
  page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? phone.nextPrompt : undefined));
  page.on('pageerror', (e) => console.log(`[${name}] pageerror`, e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log(`[${name}] console`, m.text().slice(0, 200)); });
  await page.goto(APP);
  return phone;
}
async function register(p, name, email) {
  await p.page.click('[data-act=authMode][data-mode=register]');
  await p.page.fill('[name=name]', name);
  await p.page.fill('[name=email]', email);
  await p.page.fill('[name=password]', 'rahasia123');
  await p.page.click('#authForm button[type=submit]');
}
const folderVal = (p, name) => p.page.locator('.frow', { hasText: name }).locator('.fval > span').first().innerText();
async function waitVal(p, name, expected, ms = 8000) {
  const t0 = Date.now();
  let v;
  while (Date.now() - t0 < ms) {
    v = await folderVal(p, name).catch(() => null);
    if (v === expected) return;
    await sleep(150);
  }
  throw new Error(`[${p.name}] ${name}: harap "${expected}", dapat "${v}"`);
}
async function seedOldLayout() {
  const base = 'http://127.0.0.1:8080/v1/projects/demo-aein/databases/(default)/documents/households';
  const h = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
  const st = (v) => ({ stringValue: v }), int = (v) => ({ integerValue: String(v) });
  let r = await fetch(`${base}?documentId=aein`, { method: 'POST', headers: h, body: JSON.stringify({ fields: { createdBy: st('lama'), settings: { mapValue: { fields: {
    expenseCats: { arrayValue: { values: ['Makan & Minum', 'Belanja Dapur', 'Zakat', 'Lainnya'].map(st) } },
    incomeCats: { arrayValue: { values: ['Gaji Ateng', 'Bonus'].map(st) } } } } } } }) });
  if (!r.ok) throw new Error('seed hh ' + (await r.text()));
  const old = [['Operasional Bulanan', 'cash', '🛒'], ['Uang Darurat', 'cash', '🛟'], ['Investasi Emas', 'gold', '🪙'], ['Investasi Saham', 'stock', '📈']];
  for (const [i, [name, kind, emoji]] of old.entries()) {
    r = await fetch(`${base}/aein/folders`, { method: 'POST', headers: h, body: JSON.stringify({ fields: {
      name: st(name), kind: st(kind), emoji: st(emoji), order: int(i), color: int(i), archived: { booleanValue: false },
      balance: int(0), grams: int(0), goldCost: int(0), holdings: { mapValue: {} } } }) });
    if (!r.ok) throw new Error('seed folder ' + (await r.text()));
  }
}
async function openGroups(p) {
  for (const id of ['operasional', 'tabungan', 'aset']) {
    if (!(await p.page.$(`.group.open .ghead[data-id=${id}]`))) await p.page.click(`.ghead[data-id=${id}]`);
  }
}
const groupVal = (p, id) => p.page.locator(`.ghead[data-id=${id}] .fval > span`).first().innerText();
async function openForm(p, form) {
  await p.page.click('#fab');
  await p.page.click(`#sheet [data-act=form][data-form=${form}]`);
  await p.page.waitForSelector('#sheet.open form .pb');
  await sleep(300);
}
async function pickCat(p, cat) {
  const sel = `#sheet .chips[data-name=category] .chip[data-val="${cat}"]`;
  if (await p.page.$(sel)) return p.page.click(sel);
  p.nextPrompt = cat;
  await p.page.click('#sheet [data-act=addCatInline]');
  await p.page.waitForSelector(sel + '.on');
}
const chip = (p, group, v) => p.page.click(`#sheet .chips[data-name=${group}] .chip[data-val="${v}"]`);
const chipByText = (p, group, text) => p.page.locator(`#sheet .chips[data-name=${group}] .chip`, { hasText: text }).first().click();
async function submit(p) { await p.page.click('#sheet button[type=submit]'); await sleep(400); }
const nav = (p, v) => p.page.click(`#nav [data-view=${v}]`);
const shot = (p, n) => p.page.screenshot({ path: `${SHOTS}/${n}.png` });

(async () => {
  const browser = await chromium.launch();
  const A = await newPhone(browser, 'Ateng');
  await shot(A, '01-login');
  // Siapkan data versi lama (4 folder bawaan lama, tanpa grup) — seperti Firebase yang sudah dipakai
  await seedOldLayout();
  await register(A, 'Ateng', 'ateng@test.com');
  await A.page.waitForSelector('.ghead', { timeout: 15000 });
  await openGroups(A);
  await A.page.waitForFunction(() => document.querySelectorAll('.frow').length === 8, null, { timeout: 15000 });
  const names = await A.page.$$eval('.frow .fname', (els) => els.map((e) => e.textContent));
  assert.deepEqual(names, ['Uang Bulanan', 'Dana Darurat', 'Rumah AN Sherina', 'Pajak Mobil n Motor', 'Rekening Sherina', 'Emas Digital', 'Emas Fisik', 'Saham'], 'hasil migrasi: ' + names);
  await shot(A, '00-beranda-grup-kosong');
  await openForm(A, 'expense');
  const cats0 = await A.page.$$eval('#sheet .chips[data-name=category] .chip', (els) => els.map((e) => e.dataset.val));
  assert.deepEqual(cats0, ['Zakat'], 'kategori bawaan dihapus, buatan sendiri tetap: ' + cats0);
  await shot(A, '15-kategori-kosong');
  await A.page.click('#sheet .ph [data-act=closeSheet]');
  await sleep(300);
  console.log('✔ Kategori bawaan dihapus, kategori buatan sendiri ("Zakat") tetap');
  console.log('✔ Data lama (4 folder) dimigrasi ke grup Operasional/Tabungan/Aset → 8 folder (emas dipecah Digital & Fisik, + Rekening Sherina), tanpa duplikat');

  // Saldo awal operasional 1jt lewat koreksi
  await openForm(A, 'adjust');
  await chipByText(A, 'folderId', 'Uang Bulanan');
  await A.page.fill('#sheet [name=target]', '1000000');
  await submit(A);
  await waitVal(A, 'Uang Bulanan', 'Rp 1.000.000');
  console.log('✔ Koreksi saldo awal 1 jt');

  const B = await newPhone(browser, 'Sherina');
  await register(B, 'Sherina', 'sherina@test.com');
  await B.page.waitForSelector('.ghead', { timeout: 15000 });
  await openGroups(B);
  await waitVal(B, 'Uang Bulanan', 'Rp 1.000.000');
  console.log('✔ Sherina daftar & melihat saldo yang sama');

  // Sherina belanja 200rb -> Ateng langsung lihat 800rb
  await openForm(B, 'expense');
  await B.page.fill('#sheet [name=amount]', '200000');
  assert.equal(await B.page.inputValue('#sheet [name=amount]'), '200.000', 'format ribuan otomatis');
  await chipByText(B, 'folderId', 'Uang Bulanan');
  await pickCat(B, 'Belanja Dapur');
  await B.page.fill('#sheet [name=note]', 'Pasar pagi');
  await shot(B, '03-form-pengeluaran');
  await submit(B);
  await waitVal(B, 'Uang Bulanan', 'Rp 800.000');
  const t0 = Date.now();
  await waitVal(A, 'Uang Bulanan', 'Rp 800.000');
  console.log(`✔ Pengeluaran Sherina 200rb muncul di HP Ateng (${Date.now() - t0} ms)`);

  // Gaji dibagi ke beberapa folder
  await openForm(A, 'income');
  await pickCat(A, 'Gaji Ateng');
  const ids = await A.page.$$eval('#sheet .inc-rows input', (els) => els.map((e) => e.name));
  await A.page.fill(`#sheet [name=${ids[0]}]`, '5000000');
  await A.page.fill(`#sheet [name=${ids[1]}]`, '3000000');
  await A.page.fill(`#sheet [name=${ids[2]}]`, '6000000');
  assert.equal(await A.page.innerText('#incTotal'), 'Rp 14.000.000');
  await shot(A, '04-form-gaji');
  await submit(A);
  await waitVal(B, 'Uang Bulanan', 'Rp 5.800.000');
  await waitVal(B, 'Dana Darurat', 'Rp 3.000.000');
  console.log('✔ Gaji 14 jt dibagi ke 3 folder, tersinkron');

  // Pindah saldo
  await openForm(B, 'transfer');
  await B.page.fill('#sheet [name=amount]', '500000');
  await chipByText(B, 'fromId', 'Uang Bulanan');
  await chipByText(B, 'toId', 'Darurat');
  await submit(B);
  await waitVal(A, 'Uang Bulanan', 'Rp 5.300.000');
  await waitVal(A, 'Dana Darurat', 'Rp 3.500.000');
  console.log('✔ Pindah saldo 500rb Operasional → Darurat');

  // Di dalam folder uang hanya ada tombol Pemasukan & Pengeluaran
  await A.page.locator('.frow', { hasText: 'Rekening Sherina' }).click();
  await A.page.waitForSelector('.quick .qbtn');
  const qb = await A.page.$$eval('.quick .qbtn', (els) => els.map((e) => e.textContent.trim()));
  assert.deepEqual(qb, ['Pemasukan', 'Pengeluaran'], 'tombol folder: ' + qb);
  await A.page.click('.quick .qbtn[data-form=income]');
  await A.page.waitForSelector('#sheet.open .inc-rows');
  const first = await A.page.locator('#sheet .inc-row').first().innerText();
  assert.ok(first.includes('Rekening Sherina'), 'folder yang dibuka tampil paling atas: ' + first);
  await A.page.locator('#sheet .inc-row').first().locator('input').fill('2000000');
  await shot(A, '06b-folder-pemasukan');
  await submit(A);
  await A.page.waitForFunction(() => document.querySelector('.hero-num')?.textContent === 'Rp 2.000.000', null, { timeout: 5000 });
  await shot(A, '06c-folder-rekening');
  await nav(A, 'home');
  await waitVal(B, 'Rekening Sherina', 'Rp 2.000.000');
  console.log('✔ Folder uang: tombol Pemasukan & Pengeluaran saja; pemasukan dari folder Rekening Sherina tersinkron');

  // Emas: cukup isi gram — harga palsu 70jt/oz ≈ 2.250.552/g
  await openForm(A, 'gold');
  await chipByText(A, 'folderId', 'Emas Fisik');
  await A.page.fill('#sheet [name=grams]', '2,5');
  await A.page.waitForFunction(() => document.querySelector('#goldHint')?.textContent.includes('Rp 5.626.381'), null, { timeout: 4000 });
  assert.equal(await A.page.$('#sheet [name=amount]'), null, 'tidak ada kolom uang');
  assert.equal(await A.page.$('#sheet .chips[data-name=fromId]'), null, 'tidak ada pilihan sumber uang');
  await shot(A, '05b-form-emas');
  await submit(A);
  await waitVal(B, 'Emas Fisik', 'Rp 5.626.381');
  await openForm(A, 'gold');
  await chipByText(A, 'folderId', 'Emas Digital');
  await A.page.fill('#sheet [name=grams]', '2');
  await submit(A);
  await waitVal(B, 'Emas Digital', 'Rp 4.501.105');
  assert.equal(await folderVal(A, 'Uang Bulanan'), 'Rp 5.300.000', 'saldo uang tidak terpotong');
  console.log('✔ Emas Fisik 2,5 g & Emas Digital 2 g → nilai sesuai harga terkini, tanpa memotong uang');

  // Saham: set URL Apps Script, tambah BBCA 5 lot (cukup kode + lot, tanpa sumber uang)
  await nav(A, 'settings');
  await A.page.fill('[name=stockApiUrl]', SCRIPT);
  await A.page.click('[data-form-settings=stock] button[type=submit]');
  await sleep(500);
  await nav(A, 'home');
  await openForm(A, 'stock');
  await A.page.fill('#sheet [name=ticker]', 'bbca');
  await A.page.fill('#sheet [name=lots]', '5');
  await A.page.fill('#sheet [name=price]', '9.000');
  await A.page.waitForFunction(() => document.querySelector('#stockHint')?.textContent.includes('Modal Rp 4.500.000'), null, { timeout: 8000 });
  assert.equal(await A.page.$('#sheet [name=amount]'), null, 'tidak ada kolom uang');
  assert.equal(await A.page.$('#sheet .chips[data-name=fromId]'), null, 'tidak ada pilihan sumber uang');
  await submit(A);
  await waitVal(A, 'Saham', 'Rp 4.750.000', 12000);
  await waitVal(B, 'Saham', 'Rp 4.750.000', 12000);
  assert.equal(await folderVal(A, 'Uang Bulanan'), 'Rp 5.300.000', 'saldo uang lain tidak terpotong');
  console.log('✔ Tambah BBCA 5 lot → nilai 5 × 100 × 9.500 = Rp 4.750.000, tidak memotong uang folder lain');

  // Beberapa pengeluaran lagi untuk grafik
  for (const [amt, cat, who] of [['75000', 'Makan & Minum', A], ['150000', 'Transportasi', B], ['320000', 'Tagihan & Listrik', A], ['45000', 'Makan & Minum', B]]) {
    await openForm(who, 'expense');
    await who.page.fill('#sheet [name=amount]', amt);
    await pickCat(who, cat);
    await submit(who);
  }
  await waitVal(A, 'Uang Bulanan', 'Rp 4.710.000');
  console.log('✔ Pengeluaran tambahan tercatat');

  // Offline: Sherina belanja tanpa sinyal, lalu online lagi
  await B.ctx.setOffline(true);
  await B.page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await openForm(B, 'expense');
  await B.page.fill('#sheet [name=amount]', '10000');
  await pickCat(B, 'Lainnya');
  await submit(B);
  await waitVal(B, 'Uang Bulanan', 'Rp 4.700.000');
  await shot(B, '08-offline');
  await sleep(1000);
  assert.equal(await folderVal(A, 'Uang Bulanan'), 'Rp 4.710.000', 'Ateng belum lihat saat Sherina offline');
  await B.ctx.setOffline(false);
  await B.page.evaluate(() => window.dispatchEvent(new Event('online')));
  await waitVal(A, 'Uang Bulanan', 'Rp 4.700.000', 30000);
  console.log('✔ Input saat offline tersimpan & tersinkron setelah online');

  // Hapus transaksi (yang 10rb) → saldo kembali
  await nav(A, 'history');
  await A.page.locator('.tx', { hasText: 'Lainnya' }).first().click();
  await shot(A, '09-detail');
  await A.page.click('#sheet [data-act=deleteTx]');
  await nav(A, 'home');
  await waitVal(B, 'Uang Bulanan', 'Rp 4.710.000');
  console.log('✔ Hapus transaksi → saldo dikembalikan di kedua HP');

  // Ubah transaksi: makan 75rb → 100rb
  await nav(B, 'history');
  await B.page.locator('.tx', { hasText: 'Makan & Minum' }).filter({ hasText: '75.000' }).click();
  await B.page.click('#sheet [data-act=editTx]');
  await sleep(400);
  await B.page.fill('#sheet [name=amount]', '100000');
  await submit(B);
  await nav(B, 'home');
  await waitVal(A, 'Uang Bulanan', 'Rp 4.685.000');
  console.log('✔ Ubah transaksi 75rb → 100rb, saldo menyesuaikan');

  // Kurangi Emas Fisik 1 gram
  await A.page.locator('.frow', { hasText: 'Emas Fisik' }).click();
  await A.page.click('[data-act=form][data-form=gold][data-mode=sell]');
  await A.page.waitForSelector('#sheet.open');
  await sleep(300);
  await A.page.fill('#sheet [name=grams]', '1');
  await submit(A);
  await sleep(500);
  await shot(A, '06-folder-emas');
  await nav(A, 'home');
  await waitVal(B, 'Emas Fisik', 'Rp 3.375.828');
  assert.equal(await folderVal(B, 'Dana Darurat'), 'Rp 3.500.000');
  console.log('✔ Kurangi Emas Fisik 1 g → 1,5 g (Rp 3.375.828), Emas Digital tidak berubah');

  // Folder saham detail & tambah folder baru
  await A.page.locator('.frow', { hasText: 'Saham' }).click();
  await sleep(300);
  await shot(A, '07-folder-saham');
  await nav(A, 'settings');
  await A.page.click('[data-act=newFolder]');
  await A.page.waitForSelector('#sheet.open');
  await A.page.fill('#sheet [name=name]', 'Tabungan Liburan');
  await A.page.fill('#sheet [name=emoji]', '🏖️');
  await submit(A);
  await nav(B, 'home');
  await B.page.waitForSelector('.frow:has-text("Tabungan Liburan")', { timeout: 8000 });
  console.log('✔ Folder baru "Tabungan Liburan" muncul di HP Sherina');

  // Total per grup: Operasional = Uang Bulanan; Aset = emas 1,5 g + saham
  await nav(A, 'home');
  await sleep(400);
  assert.equal(await groupVal(A, 'operasional'), await folderVal(A, 'Uang Bulanan'));
  assert.equal(await groupVal(A, 'aset'), 'Rp 12.626.933');
  console.log('✔ Total per grup benar (Aset = emas + saham)');

  // Sembunyikan nominal (seperti m-banking), tersimpan setelah dibuka ulang, tidak mempengaruhi HP lain
  const total0 = await A.page.innerText('.hero-num');
  await A.page.click('.hero [data-act=toggleHide]');
  await A.page.waitForFunction(() => document.querySelector('.hero-num')?.textContent === 'Rp ******');
  assert.equal(await folderVal(A, 'Uang Bulanan'), 'Rp ******');
  assert.equal(await groupVal(A, 'aset'), 'Rp ******');
  assert.ok(!/Rp \d/.test(await A.page.innerText('#main')), 'tidak ada nominal yang terlihat di beranda');
  await shot(A, '02c-beranda-disembunyikan');
  await A.page.reload();
  await A.page.waitForSelector('.hero-num');
  assert.equal(await A.page.innerText('.hero-num'), 'Rp ******', 'pilihan sembunyi tetap setelah dibuka ulang');
  assert.notEqual(await B.page.innerText('.hero-num'), 'Rp ******', 'HP Sherina tidak ikut tersembunyi');
  await A.page.click('.hero [data-act=toggleHide]');
  await A.page.waitForFunction((t) => document.querySelector('.hero-num')?.textContent === t, total0);
  console.log('✔ Tombol mata: nominal beranda jadi Rp ****** dan bisa ditampilkan lagi');
  // Saham dengan harga rata-rata desimal (seperti TRUE @66,54)
  await openForm(A, 'stock');
  await A.page.fill('#sheet [name=ticker]', 'TRUE');
  await A.page.fill('#sheet [name=lots]', '713');
  await A.page.waitForFunction(() => document.querySelector('#stockHint')?.textContent.includes('Rp 1.925.100'), null, { timeout: 8000 });
  await shot(A, '14-saham-nilai-langsung');
  console.log('✔ Ketik TRUE + 713 lot → nilai langsung tampil Rp 1.925.100');
  await A.page.fill('#sheet [name=price]', '66,54');
  await A.page.waitForFunction(() => document.querySelector('#stockHint')?.textContent.includes('Modal Rp 4.744.302'), null, { timeout: 4000 });
  assert.ok((await A.page.innerText('#stockHint')).includes('−Rp 2.819.202'), 'untung/rugi TRUE');
  await shot(A, '16-saham-untung-rugi');
  await A.page.click('#sheet .ph [data-act=closeSheet]');
  await sleep(300);
  console.log('✔ Harga rata-rata desimal (713 lot × 66,54 = Rp 4.744.302)');

  await openForm(A, 'stock');
  await A.page.fill('#sheet [name=ticker]', 'ELPI');
  await A.page.fill('#sheet [name=lots]', '119');
  await A.page.waitForFunction(() => document.querySelector('#stockHint')?.textContent.includes('Rp 5.021.800'), null, { timeout: 8000 });
  await submit(A);
  await nav(A, 'home');
  await waitVal(A, 'Saham', 'Rp 9.771.800', 12000);
  console.log('✔ Simpan ELPI 119 lot tanpa modal → nilai folder Saham bertambah Rp 5.021.800');

  // Kurangi ELPI 19 lot lewat halaman folder Saham (ketuk baris ELPI → ganti ke Kurangi)
  await A.page.locator('.frow', { hasText: 'Saham' }).click();
  await A.page.click('button.hold:has-text("ELPI")');
  await A.page.waitForSelector('#sheet.open');
  await sleep(300);
  assert.equal(await A.page.inputValue('#sheet [name=ticker]'), 'ELPI', 'kode terisi dari baris yang diketuk');
  await chip(A, 'mode', 'sell');
  await sleep(600);
  await A.page.waitForSelector('#sheet.open [name=lots]');
  assert.equal(await A.page.inputValue('#sheet [name=ticker]'), 'ELPI');
  await A.page.fill('#sheet [name=lots]', '19');
  await submit(A);
  await sleep(500);
  await shot(A, '07b-folder-saham');
  await nav(A, 'home');
  await waitVal(B, 'Saham', 'Rp 8.970.000', 12000);
  console.log('✔ Kurangi ELPI 19 lot → nilai Saham turun Rp 801.800 di kedua HP');

  // Screenshot utama
  await nav(A, 'home');
  await sleep(500);
  await shot(A, '02-beranda');
  await A.page.screenshot({ path: `${SHOTS}/02b-beranda-full.png`, fullPage: true });
  await nav(A, 'charts');
  await sleep(500);
  await A.page.screenshot({ path: `${SHOTS}/05-grafik.png`, fullPage: true });
  await nav(A, 'history');
  await sleep(300);
  await A.page.screenshot({ path: `${SHOTS}/10-riwayat.png`, fullPage: true });
  await nav(A, 'settings');
  await sleep(300);
  await A.page.screenshot({ path: `${SHOTS}/11-atur.png`, fullPage: true });

  // Akun asing ditolak
  const C = await newPhone(browser, 'Asing');
  await register(C, 'Orang Lain', 'asing@test.com');
  await C.page.waitForSelector('text=Akses belum diizinkan', { timeout: 10000 });
  console.log('✔ Akun di luar daftar email ditolak');

  // Mode gelap
  const D = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2, colorScheme: 'dark' });
  await D.route(/currency-api/, (r) => r.fulfill({ json: { xau: { idr: 70000000 } }, headers: { 'access-control-allow-origin': '*' } }));
  await D.route(/script\.google\.com/, (r) => r.fulfill({ json: { prices: { BBCA: 9500 } }, headers: { 'access-control-allow-origin': '*' } }));
  const dp = await D.newPage();
  await dp.goto(APP);
  await dp.fill('[name=email]', 'sherina@test.com');
  await dp.fill('[name=password]', 'rahasia123');
  await dp.click('#authForm button[type=submit]');
  await dp.waitForSelector('.ghead');
  await sleep(800);
  await dp.screenshot({ path: `${SHOTS}/12-gelap.png` });
  await dp.click('#nav [data-view=charts]');
  await sleep(500);
  await dp.screenshot({ path: `${SHOTS}/13-grafik-gelap.png`, fullPage: true });
  console.log('✔ Login ulang (Sherina) & mode gelap');

  await browser.close();
  console.log('\nSEMUA UJI LULUS');
})().catch((e) => { console.error('GAGAL:', e.message); process.exit(1); });
