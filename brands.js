// Name-based brand fixes for /sites responses.
//
// The state feeds file some chains under the wrong brand: WA lists OTR sites as
// Shell or Caltex, VIC lists Solo and OOM Energy as plain Independent, NT lists
// FuelXpress as Independent. Logos are looked up by brand id, so those sites
// showed the wrong logo or the generic pump. The station NAME is reliable, so
// match on it here, once, and every consumer (app, website map, social) gets
// the right brand.
//
// A rule only fires when the feed's brand is generic (or listed in `over`), so
// a correctly branded site is never rebranded by a loose name match.

const GENERIC = new Set(['12', 'NSW_Independent']);

const RULES = [
  { re: /^otr\b/i,             B: '169',             name: 'On The Run',        over: ['20', '2', 'VIC_OnTheRun'] },
  { re: /^s24\b/i,             B: '169',             name: 'On The Run',        over: ['VIC_OnTheRun'] },
  { re: /^solo\b/i,            B: 'VIC_Solo',        name: 'Solo' },
  { re: /^fuel\s?xpress\b/i,   B: 'FD_FuelXpress',   name: 'FuelXpress' },
  { re: /^oom\b/i,             B: 'FD_OOM',          name: 'OOM Energy' },
  { re: /^apex\b/i,            B: 'FD_Apex',         name: 'Apex Petroleum' },
  { re: /^riordan/i,           B: 'FD_Riordan',      name: 'Riordan Fuels' },
  { re: /^24\s?xpress/i,       B: 'FD_24Xpress',     name: '24Xpress' },
  { re: /^tas petroleum/i,     B: 'FD_TasPetroleum', name: 'Tas Petroleum' },
  { re: /^hope energy/i,       B: 'FD_HopeEnergy',   name: 'Hope Energy' },
  { re: /^freedom fuels?\b/i,   B: '110',             name: 'Freedom Fuels' },
  // VIC lists some major-brand sites under their operator (Eagle Group, Mildura
  // Servo...) as Independent; the station name still carries the brand.
  { re: /^shell\b/i,           B: '20',              name: 'Shell' },
  { re: /^caltex\b/i,          B: '2',               name: 'Caltex' },
  { re: /^bp\b/i,              B: '5',               name: 'BP' },
  { re: /^mobil\b/i,           B: '16',              name: 'Mobil' },
  { re: /^liberty\b/i,         B: '86',              name: 'Liberty' },
  { re: /^pacific fuel/i,      B: '3421162',         name: 'Pacific Fuel' },
  { re: /^woodham/i,           B: '3421204',         name: 'Woodham Petroleum' },
];

// Same brand arriving under several feed ids; one logo serves them all.
const ALIAS = {
  '3421291': 'FD_24Xpress', 'VIC_24Xpress': 'FD_24Xpress', 'NSW_24Xpresslogo': 'FD_24Xpress',
  'VIC_OnTheRun': '169',
  'VIC_ShellExpress': '20', 'NSW_ShellExpress': '20', 'WA_ShellExpress': '20',
};

// Chains some feeds file as Independent while still naming the chain in
// BrandName, with station names that don't start with the chain name
// ("NK Energy Co Kingston Beach" is Tas Petroleum). Only used on generic ids.
const BRAND_NAME = {
  'Apco Service Stations': 'VIC_ApcoServiceStations',
  'Mogas': 'VIC_Mogas',
  'iOR': 'VIC_iOR',
  'SINOPEC': 'VIC_SINOPEC',
  'Tas Petroleum': 'FD_TasPetroleum',
};

function fixBrand(site) {
  if (!site || site.B == null) return site;
  const b = String(site.B);
  const name = String(site.N || '').trim();
  for (const r of RULES) {
    if (!r.re.test(name)) continue;
    if (!GENERIC.has(b) && !(r.over || []).includes(b)) break;
    return { ...site, B: r.B, BrandName: r.name };
  }
  if (GENERIC.has(b) && BRAND_NAME[site.BrandName]) return { ...site, B: BRAND_NAME[site.BrandName] };
  if (ALIAS[b]) return { ...site, B: ALIAS[b] };
  return site;
}

module.exports = { fixBrand, RULES, ALIAS, BRAND_NAME };
