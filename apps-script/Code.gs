/**
 * AEIN — penyedia harga saham IDX (dan cadangan harga emas).
 * Cara pasang: lihat README bagian "Harga saham".
 *
 * Panggilan:
 *   .../exec?tickers=BBCA,TLKM   -> { ok, prices: { BBCA: 9500, TLKM: 3100 }, errors: {} }
 *   .../exec?gold=1              -> { ok, gold: { perGram: 2250000, source } }
 *
 * Sumber utama: Yahoo Finance (kode .JK). Cadangan: GOOGLEFINANCE di Google Sheets
 * (dibuat otomatis di Drive-mu bernama "AEIN harga (otomatis)").
 */
var CACHE_SECONDS = 600; // simpan harga 10 menit

function doGet(e) {
  var p = (e && e.parameter) || {};
  var out = { ok: true, time: new Date().toISOString(), prices: {}, errors: {} };
  try {
    if (p.tickers) {
      var tickers = String(p.tickers).toUpperCase().split(',')
        .map(function (s) { return s.trim(); })
        .filter(function (s) { return /^[A-Z0-9]{2,6}$/.test(s); })
        .slice(0, 40);
      var r = getStockPrices_(tickers);
      out.prices = r.prices;
      out.errors = r.errors;
    }
    if (p.gold) out.gold = getGoldPerGram_();
  } catch (err) {
    out.ok = false;
    out.error = String(err);
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function getStockPrices_(tickers) {
  var cache = CacheService.getScriptCache();
  var prices = {}, errors = {}, need = [];
  tickers.forEach(function (t) {
    var c = cache.get('px_' + t);
    if (c) prices[t] = Number(c); else need.push(t);
  });
  if (!need.length) return { prices: prices, errors: errors };

  // 1) Yahoo Finance
  var missing = [];
  var reqs = need.map(function (t) {
    return {
      url: 'https://query1.finance.yahoo.com/v8/finance/chart/' + t + '.JK?range=1d&interval=1d',
      muteHttpExceptions: true,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    };
  });
  var res = [];
  try { res = UrlFetchApp.fetchAll(reqs); } catch (err) { res = []; }
  need.forEach(function (t, i) {
    try {
      var j = JSON.parse(res[i].getContentText());
      var px = j.chart.result[0].meta.regularMarketPrice;
      if (px > 0) { prices[t] = px; cache.put('px_' + t, String(px), CACHE_SECONDS); return; }
    } catch (err) {}
    missing.push(t);
  });

  // 2) Cadangan: GOOGLEFINANCE
  if (missing.length) {
    var g = sheetFormulas_(missing.map(function (t) { return '=IFERROR(GOOGLEFINANCE("IDX:' + t + '","price"),0)'; }));
    missing.forEach(function (t, i) {
      if (g[i] > 0) { prices[t] = g[i]; cache.put('px_' + t, String(g[i]), CACHE_SECONDS); }
      else errors[t] = 'harga tidak ditemukan';
    });
  }
  return { prices: prices, errors: errors };
}

function getGoldPerGram_() {
  var cache = CacheService.getScriptCache();
  var c = cache.get('gold');
  if (c) return JSON.parse(c);
  var OZ = 31.1034768, out = null;
  var urls = [
    'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/xau.min.json',
    'https://latest.currency-api.pages.dev/v1/currencies/xau.min.json',
  ];
  for (var i = 0; i < urls.length && !out; i++) {
    try {
      var j = JSON.parse(UrlFetchApp.fetch(urls[i], { muteHttpExceptions: true }).getContentText());
      if (j.xau && j.xau.idr > 0) out = { perGram: j.xau.idr / OZ, source: 'harga emas dunia' };
    } catch (err) {}
  }
  if (!out) {
    var v = sheetFormulas_(['=IFERROR(GOOGLEFINANCE("CURRENCY:XAUIDR"),0)'])[0];
    if (v > 0) out = { perGram: v / OZ, source: 'Google Finance' };
  }
  if (out) cache.put('gold', JSON.stringify(out), 1800);
  return out || { perGram: 0, source: null };
}

function sheetFormulas_(formulas) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var props = PropertiesService.getScriptProperties();
    var id = props.getProperty('SHEET_ID'), ss = null;
    if (id) { try { ss = SpreadsheetApp.openById(id); } catch (err) { ss = null; } }
    if (!ss) { ss = SpreadsheetApp.create('AEIN harga (otomatis)'); props.setProperty('SHEET_ID', ss.getId()); }
    var sh = ss.getSheets()[0];
    sh.clear();
    sh.getRange(1, 1, formulas.length, 1).setFormulas(formulas.map(function (f) { return [f]; }));
    SpreadsheetApp.flush();
    var vals = [];
    for (var k = 0; k < 5; k++) { // tunggu GOOGLEFINANCE selesai memuat
      vals = sh.getRange(1, 1, formulas.length, 1).getValues().map(function (r) { return Number(r[0]) || 0; });
      if (vals.every(function (v) { return v > 0; })) break;
      Utilities.sleep(1500);
    }
    return vals;
  } finally {
    lock.releaseLock();
  }
}

/** Jalankan sekali dari editor (tombol ▶ Run) untuk memberi izin & mengetes. */
function tesHarga() {
  Logger.log(JSON.stringify(getStockPrices_(['BBCA', 'TLKM'])));
  Logger.log(JSON.stringify(getGoldPerGram_()));
}
