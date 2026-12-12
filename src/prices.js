// Harga emas & saham. Disimpan sementara di localStorage supaya hemat kuota dan tetap tampil saat offline.
const OZ = 31.1034768; // gram per troy ounce
const GOLD_KEY = 'aein_gold_v1';
const STOCK_KEY = 'aein_stock_v1';
const GOLD_TTL = 30 * 60 * 1000;
const STOCK_TTL = 15 * 60 * 1000;

const load = (k) => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export const cachedGold = () => load(GOLD_KEY); // {spot, time, source}
export const cachedStocks = () => load(STOCK_KEY) || { prices: {}, time: 0 }; // {prices:{BBCA:..}, time}

async function getJSON(url, ms = 9000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

// Harga spot emas dunia dalam Rupiah per gram.
export async function fetchGold({ force = false, scriptUrl = '' } = {}) {
  const c = cachedGold();
  if (!force && c && Date.now() - c.time < GOLD_TTL) return c;
  const sources = [
    'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/xau.min.json',
    'https://latest.currency-api.pages.dev/v1/currencies/xau.min.json',
  ];
  for (const url of sources) {
    try {
      const j = await getJSON(url);
      const idrPerOz = j?.xau?.idr;
      if (idrPerOz > 0) {
        const out = { spot: idrPerOz / OZ, time: Date.now(), date: j.date, source: 'harga emas dunia' };
        save(GOLD_KEY, out);
        return out;
      }
    } catch {}
  }
  if (scriptUrl) {
    try {
      const j = await getJSON(scriptUrl + (scriptUrl.includes('?') ? '&' : '?') + 'gold=1', 15000);
      if (j?.gold?.perGram > 0) {
        const out = { spot: j.gold.perGram, time: Date.now(), source: j.gold.source || 'Apps Script' };
        save(GOLD_KEY, out);
        return out;
      }
    } catch {}
  }
  return c; // pakai yang lama kalau gagal
}

export async function fetchStocks(tickers, { force = false, scriptUrl = '' } = {}) {
  const c = cachedStocks();
  const list = [...new Set(tickers)].filter(Boolean).sort();
  if (!list.length || !scriptUrl) return c;
  const missing = list.filter((t) => !(t in c.prices));
  if (!force && !missing.length && Date.now() - c.time < STOCK_TTL) return c;
  try {
    const j = await getJSON(scriptUrl + (scriptUrl.includes('?') ? '&' : '?') + 'tickers=' + encodeURIComponent(list.join(',')), 25000);
    if (j && j.prices) {
      const out = { prices: { ...c.prices, ...j.prices }, time: Date.now(), errors: j.errors || {} };
      save(STOCK_KEY, out);
      return out;
    }
  } catch (e) {
    return { ...c, failed: String(e.message || e) };
  }
  return c;
}

export async function testScript(scriptUrl) {
  const j = await getJSON(scriptUrl + (scriptUrl.includes('?') ? '&' : '?') + 'tickers=BBCA', 25000);
  return j;
}
