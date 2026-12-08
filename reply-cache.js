// Ready-made replies for the price and station feeds.
//
// Without this every request re-stringifies the same few MB of JSON and hashes
// it for the ETag, on one Node thread. Here the first request builds the reply,
// gzips it once, and everyone else gets those bytes until the TTL runs out.
//
// The TTL is short on purpose: it adds at most 30 s to how old a price can be.
// Only 200s are kept, so an outage or a "warming up" 503 is never held.
const zlib = require('zlib');

const CACHED = /^\/(?:(?:(?:qld|nsw|vic|sa|wa|nt|tas)\/)?(?:prices|sites)|all\/prices|nsw\/suburbs)$/;

module.exports = function replyCache({ ttlMs = 30 * 1000 } = {}) {
  const replies = new Map();  // path -> { gz, etag, cacheControl, expires }
  const building = new Map(); // path -> promise of a reply, or null if it failed

  function send(req, res, r) {
    res.set('Content-Type', 'application/json; charset=utf-8');
    res.set('ETag', r.etag);
    res.vary('Accept-Encoding');
    if (r.cacheControl) res.set('Cache-Control', r.cacheControl);
    if (req.fresh) return res.status(304).end();
    if (req.acceptsEncodings('gzip')) {
      res.set('Content-Encoding', 'gzip');
      res.set('Content-Length', String(r.gz.length));
      return res.end(r.gz);
    }
    zlib.gunzip(r.gz, (err, raw) => (err ? res.status(500).end() : res.end(raw)));
  }

  return async function (req, res, next) {
    if (req.method !== 'GET' || !CACHED.test(req.path)) return next();
    const key = req.path;

    const hit = replies.get(key);
    if (hit && hit.expires > Date.now()) return send(req, res, hit);

    if (building.has(key)) {
      const r = await building.get(key);
      return r ? send(req, res, r) : next();
    }

    let finish;
    building.set(key, new Promise(resolve => { finish = resolve; }));
    const done = r => { building.delete(key); finish(r); };

    const json = res.json.bind(res);
    res.json = data => {
      res.json = json;
      if (res.statusCode !== 200) { done(null); return json(data); }
      let body;
      try { body = Buffer.from(JSON.stringify(data)); } catch (e) { done(null); throw e; }
      zlib.gzip(body, (err, gz) => {
        if (err) { done(null); return json(data); }
        const r = {
          gz,
          etag: req.app.get('etag fn')(body, 'utf8'),
          cacheControl: res.get('Cache-Control'),
          expires: Date.now() + ttlMs,
        };
        replies.set(key, r);
        done(r);
        send(req, res, r);
      });
      return res;
    };
    next();
  };
};
