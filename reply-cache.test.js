// node reply-cache.test.js
const assert = require('assert');
const http = require('http');
const express = require('express');
const replyCache = require('./reply-cache');

let builds = 0, fail = false;
const app = express();
app.use(replyCache({ ttlMs: 200 }));
app.get('/prices', async (req, res) => {
  builds++;
  await new Promise(r => setTimeout(r, 30));
  if (fail) return res.status(502).json({ error: 'down' });
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ SitePrices: [{ n: builds, s: 'café' }] });
});
app.get('/health', (req, res) => { builds++; res.json({ ok: true }); });

const server = app.listen(0, async () => {
  const get = (path, headers = {}) => new Promise((ok, bad) => http.get(
    { port: server.address().port, path, headers }, res => {
      const c = []; res.on('data', d => c.push(d));
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c) }));
    }).on('error', bad));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  try {
    // 20 at once build the reply once, and all get the same thing
    const all = await Promise.all(Array.from({ length: 20 }, () => get('/prices', { 'accept-encoding': 'gzip' })));
    assert.equal(builds, 1);
    assert(all.every(r => r.status === 200 && r.headers['content-encoding'] === 'gzip' && r.body.equals(all[0].body)));
    assert.equal(all[0].headers['cache-control'], 'public, max-age=300');
    // no gzip support still gets plain JSON, query strings can't dodge the cache
    const plain = await get('/prices?x=1');
    assert.deepEqual(JSON.parse(plain.body), { SitePrices: [{ n: 1, s: 'café' }] });
    assert.equal(builds, 1);
    // matching ETag gives an empty 304
    const same = await get('/prices', { 'if-none-match': all[0].headers.etag });
    assert.equal(same.status, 304); assert.equal(same.body.length, 0);
    // rebuilt after the TTL
    await wait(250); await get('/prices'); assert.equal(builds, 2);
    // failures reach everyone waiting and are never kept
    await wait(250); fail = true;
    const bad = await Promise.all([get('/prices'), get('/prices')]);
    assert(bad.every(r => r.status === 502));
    fail = false; assert.equal((await get('/prices')).status, 200);
    // other routes are untouched
    const b = builds; await get('/health'); await get('/health'); assert.equal(builds, b + 2);
    console.log('reply-cache: all checks pass');
  } catch (e) { console.error(e); process.exitCode = 1; }
  server.close();
});
