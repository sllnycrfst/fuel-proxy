// ─── WA FuelWatch (Department of Mines, Industry Regulation & Safety) ─
// FuelWatch publishes an RSS feed — no auth, no key. A query with just a
// Product (no Region) returns ALL WA stations for that fuel type. We loop the
// 7 product codes and merge by station (keyed on lat/lng, since the feed has
// no station id) to build per-station multi-fuel records, normalised to the
// app shapes used for NSW/VIC/SA:
//   getSites()  -> [ { S, N, A, B, BrandName, P, Sub, Pcode, Lat, Lng, State:'WA' } ]
//   getPrices() -> { SitePrices: [ { SiteId, FuelId, Price, TransactionDateUtc, CollectionMethod:'W' } ] }
//   getTomorrow() -> { Date: 'YYYY-MM-DD' | null, SitePrices: [ same rows ] }, empty until published
//
// WA runs a 24-hour rule: one price per day, set in advance (tomorrow's prices
// publish after 2:30pm WST), changing at 6am WST. server.js re-checks hourly;
// CACHE_MS is only the age at which a request forces a refresh. No key needed,
// so WA is always enabled.

const fetch = require('node-fetch');

const WA_RSS = 'https://www.fuelwatch.wa.gov.au/fuelwatch/fuelWatchRSS';

// FuelWatch product code -> QLD numeric FuelId.
const PRODUCT_TO_QLD_ID = {
  1: 2,   // Unleaded Petrol (ULP 91)
  2: 5,   // Premium Unleaded (95)
  6: 8,   // 98 RON
  4: 3,   // Diesel
  11: 14, // Brand diesel (premium diesel)
  5: 6,   // LPG
  10: 19, // E85
};

const CACHE_MS   = 24 * 60 * 60 * 1000;
const STALE_MS   = 48 * 60 * 60 * 1000;
const TIMEOUT_MS = 30000;
const ATTEMPTS   = 3;

// Brand NAME (normalised) -> icon id. Shared national chains reuse existing
// QLD/NSW/VIC PNGs; WA-only brands get a WA_<Name> placeholder.
const SHARED_BRANDS = {
  bp: '5', caltex: '2', caltexwoolworths: '2',
  shell: '20', ampol: '3421066', egampol: '3421073',
  united: '23', liberty: '86', mobil: '16',
  '7eleven': '113', colesexpress: '111', costco: '2031031',
  reddyexpress: '3421193', metropetroleum: '57', metrofuel: '57',
  ugo: 'NSW_U-Go', independent: '12',
  // national brands that already have a VIC_ placeholder — reuse it:
  atlas: 'VIC_Atlas', astron: 'VIC_ASTRON', betterchoice: 'VIC_BetterChoice',
  burk: 'VIC_Burk', mogas: 'VIC_Mogas', otr: 'VIC_OnTheRun', perrys: 'VIC_Perrys',
  ior: 'VIC_iOR', solo: 'VIC_Solo',
};

const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function resolveBrand(name) {
  const n = norm(name);
  if (!n) return ['12', 'Independent'];
  if (SHARED_BRANDS[n]) return [SHARED_BRANDS[n], String(name).trim()];
  return ['WA_' + String(name).replace(/[^A-Za-z0-9]/g, ''), String(name).trim()];
}

function decode(s) {
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .trim();
}

const tag = (block, name) => {
  const m = block.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? decode(m[1]) : '';
};

function titleCase(s) {
  return String(s || '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

// lat/lng -> stable station key (feed has no station id).
function stationId(lat, lng) {
  const a = Math.round(lat * 1e5);
  const b = Math.round(lng * 1e5);
  return ('WA_' + a + '_' + b).replace(/-/g, 'n');
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchProduct(product, day) {
  let lastErr;
  for (let i = 0; i < ATTEMPTS; i++) {
    try {
      const res = await fetch(`${WA_RSS}?Product=${product}${day ? `&Day=${day}` : ''}`, {
        method: 'GET',
        timeout: TIMEOUT_MS,
        headers: {
          'Accept': 'application/rss+xml, application/xml, text/xml',
          'User-Agent': 'FuelDaddy/1.0 (+https://fueldaddy.com.au)',
          'Connection': 'close',
        },
      });
      if (!res.ok) throw new Error(`FuelWatch HTTP ${res.status} (product ${product})`);
      return await res.text();
    } catch (e) {
      lastErr = e;
      if (i < ATTEMPTS - 1) await sleep(600 * (i + 1));
    }
  }
  throw lastErr;
}

async function buildAll(day) {
  const sitesByKey = new Map();
  const SitePrices = [];
  let failed = 0;
  let feedDate = '';

  for (const [product, fuelId] of Object.entries(PRODUCT_TO_QLD_ID)) {
    let xml;
    try {
      xml = await fetchProduct(product, day);
    } catch (e) {
      console.warn(`[WA] product ${product} fetch failed:`, e.message);
      failed++;
      continue; // partial data better than none
    }
    const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
    for (const it of items) {
      const lat = parseFloat(tag(it, 'latitude'));
      const lng = parseFloat(tag(it, 'longitude'));
      if (!isFinite(lat) || !isFinite(lng)) continue;
      const priceC = parseFloat(tag(it, 'price'));
      if (!isFinite(priceC) || priceC <= 0) continue;

      const sid = stationId(lat, lng);
      if (!sitesByKey.has(sid)) {
        const brandName = tag(it, 'brand');
        const [iconId, bName] = resolveBrand(brandName);
        sitesByKey.set(sid, {
          S: sid,
          N: tag(it, 'trading-name') || bName,
          A: tag(it, 'address'),
          B: iconId,
          BrandName: bName,
          P: '',
          Sub: titleCase(tag(it, 'location')),
          Pcode: '',
          Lat: Math.round(lat * 1e6) / 1e6,
          Lng: Math.round(lng * 1e6) / 1e6,
          State: 'WA',
        });
      }
      const dateStr = tag(it, 'date'); // YYYY-MM-DD
      if (dateStr > feedDate) feedDate = dateStr;
      SitePrices.push({
        SiteId: sid,
        FuelId: fuelId,
        Price: Math.round(priceC * 10), // tenths of cents
        TransactionDateUtc: dateStr ? `${dateStr}T00:00:00Z` : null,
        CollectionMethod: 'W',
      });
    }
  }

  return { sites: Array.from(sitesByKey.values()), prices: { SitePrices }, failed, feedDate };
}

// The date whose prices are in force: it rolls over at 6am Perth (UTC+8) = UTC+2 midnight.
const fuelDay = now => new Date(now + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);

// Should an hourly refresh keep the current cache instead of taking this build?
function keepCurrent(built, cacheAgeMs, now) {
  if (built.feedDate > fuelDay(now)) return 'feed has prices not in force until 6am Perth';
  if (built.failed && cacheAgeMs < 6 * 60 * 60 * 1000) return `${built.failed} fuel(s) missing`;
  return null;
}

// ─── Tomorrow's prices ───────────────────────────────────────────────
// Kept apart from today's: `/wa/prices` must never carry a price that isn't in force.
const NO_TOMORROW = { Date: null, SitePrices: [] };
let tomorrow = { Date: null, SitePrices: [], failed: 0 };

// Only a set dated after the prices in force counts, so it empties itself at 6am Perth.
const pickTomorrow = (set, now) =>
  set.Date && set.Date > fuelDay(now) ? { Date: set.Date, SitePrices: set.SitePrices } : NO_TOMORROW;

// Worth asking FuelWatch? Published from 2:30pm Perth and then locked, so one full copy a day is enough.
function tomorrowDue(set, now) {
  if (pickTomorrow(set, now).Date && !set.failed) return false;
  return new Date(now + 8 * 60 * 60 * 1000).toISOString().slice(11, 16) >= '14:30';
}

async function refreshTomorrow() {
  if (!tomorrowDue(tomorrow, Date.now())) return;
  const built = await buildAll('tomorrow');
  const set = { Date: built.feedDate, SitePrices: built.prices.SitePrices, failed: built.failed };
  const now = Date.now();
  if (!pickTomorrow(set, now).Date) return; // not out yet
  if (pickTomorrow(tomorrow, now).Date && set.failed >= tomorrow.failed) return; // no better than what we have
  tomorrow = set;
  console.log(`[WA] tomorrow (${set.Date}): ${set.SitePrices.length} prices, ${set.failed} fuel(s) missing`);
}

const getTomorrow = () => pickTomorrow(tomorrow, Date.now());

let cache = { sites: null, prices: null, fetchedAt: 0, lastError: null };

function isEnabled() {
  return true; // no key required
}

async function refresh() {
  const built = await buildAll();
  if (!built.sites.length) throw new Error('FuelWatch returned no stations');
  if (cache.sites) {
    const now = Date.now();
    const why = keepCurrent(built, now - cache.fetchedAt, now);
    if (why) { console.warn(`[WA] keeping current prices: ${why}`); return cache; }
  }
  cache = { sites: built.sites, prices: built.prices, fetchedAt: Date.now(), lastError: null };
  console.log(`[WA] refresh ok: ${built.sites.length} sites, ${built.prices.SitePrices.length} prices`);
  return cache;
}

// One refresh at a time, shared by the timer, the manual route and requests.
let inflight = null;
let startedAt = 0;
function refreshOnce() {
  if (!inflight) {
    startedAt = Date.now();
    inflight = refresh()
      .catch(e => { cache.lastError = e.message; throw e; })
      .finally(() => { inflight = null; });
    inflight.catch(() => {}); // callers that don't wait must not crash the process
  }
  return inflight;
}

// A full refresh takes over 10 minutes to give up when FuelWatch is down, and
// /all/prices waits on this. So requests get the saved copy straight away, or
// wait MAX_WAIT_MS at most when there isn't one.
const MAX_WAIT_MS = 10000;
async function ensureFresh() {
  const age = Date.now() - cache.fetchedAt;
  if (cache.sites && age < CACHE_MS) return cache;
  const pending = refreshOnce();
  if (cache.sites && age < STALE_MS) return cache;
  let timer;
  const giveUp = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(cache.lastError || 'FuelWatch not responding')),
      Math.max(0, startedAt + MAX_WAIT_MS - Date.now()));
  });
  try {
    return await Promise.race([pending, giveUp]);
  } finally {
    clearTimeout(timer);
  }
}

async function getSites() {
  await ensureFresh();
  return cache.sites || [];
}

async function getPrices() {
  await ensureFresh();
  return cache.prices || { SitePrices: [] };
}

function state() {
  return {
    enabled: true,
    sites: cache.sites ? cache.sites.length : 0,
    prices: cache.prices ? cache.prices.SitePrices.length : 0,
    updatedAt: cache.fetchedAt ? new Date(cache.fetchedAt).toISOString() : null,
    lastError: cache.lastError,
    tomorrow: getTomorrow().Date,
  };
}

module.exports = { isEnabled, refresh: refreshOnce, getSites, getPrices, state, fuelDay, keepCurrent, refreshTomorrow, getTomorrow, pickTomorrow, tomorrowDue };
