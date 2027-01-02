// FuelWatch down must never hold up a request. Run: node wa-outage.test.js
const assert = require('assert');
let mode = 'ok', calls = 0;
const xml = '<item><price>170.9</price><brand>BP</brand><location>PERTH</location><latitude>-31.9</latitude><longitude>115.8</longitude><date>2026-01-01</date></item>';
require.cache[require.resolve('node-fetch')] = { exports: () => {
  calls++;
  return mode === 'ok' ? Promise.resolve({ ok: true, text: async () => xml }) : new Promise(() => {}); // hangs
} };
const wa = require('./wa');
const realNow = Date.now;
const H = 60 * 60 * 1000;
const timed = async f => { const t = realNow(); let err; try { await f(); } catch (e) { err = e; } return { ms: realNow() - t, err }; };

(async () => {
  assert.equal((await wa.getSites()).length, 1);
  mode = 'down'; calls = 0;

  Date.now = () => realNow() + 30 * H; // copy is 30h old: serve it at once
  const stale = await timed(async () => assert.equal((await wa.getPrices()).SitePrices.length, 7));
  assert.ok(!stale.err && stale.ms < 200);

  Date.now = () => realNow() + 49 * H; // too old to serve: error, no wait (refresh began long ago)
  const gone = await Promise.all([timed(wa.getSites), timed(wa.getPrices)]);
  assert.ok(gone.every(r => r.err && r.ms < 200));
  assert.equal(calls, 1); // every request shared one refresh

  Date.now = realNow; // fresh boot with FuelWatch down: 10s at most
  delete require.cache[require.resolve('./wa')];
  const boot = await timed(require('./wa').getPrices);
  assert.ok(boot.err && boot.ms < 11000);
  console.log('wa-outage.test.js ALL PASS');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
