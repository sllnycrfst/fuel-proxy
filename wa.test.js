const assert = require('assert');
const { fuelDay, keepCurrent, pickTomorrow, tomorrowDue, refreshTomorrow, getTomorrow } = require('./wa');
const H = 60 * 60 * 1000;
const before = Date.parse('2026-12-25T21:59:00Z'); // 5:59am Perth, 26 Dec
const after = Date.parse('2026-12-25T22:00:00Z');  // 6:00am Perth, 26 Dec
assert.equal(fuelDay(before), '2026-12-25');
assert.equal(fuelDay(after), '2026-12-26');
assert.ok(keepCurrent({ failed: 0, feedDate: '2026-12-26' }, H, before));          // too early
assert.equal(keepCurrent({ failed: 0, feedDate: '2026-12-26' }, H, after), null);  // in force
assert.ok(keepCurrent({ failed: 1, feedDate: '2026-12-26' }, H, after));           // partial, cache recent
assert.equal(keepCurrent({ failed: 1, feedDate: '2026-12-26' }, 7 * H, after), null); // partial, cache old

// Tomorrow's prices
const row = [{ SiteId: 'WA_1', FuelId: 2, Price: 1587 }];
const set = { Date: '2026-12-26', SitePrices: row, failed: 0 };
const none = { Date: null, SitePrices: [], failed: 0 };
const at = perth => Date.parse(`${perth}:00+08:00`);
assert.deepEqual(pickTomorrow(none, before), { Date: null, SitePrices: [] });
assert.deepEqual(pickTomorrow(set, at('2026-12-25T15:00')), { Date: '2026-12-26', SitePrices: row });
assert.equal(pickTomorrow(set, before).Date, '2026-12-26'); // past midnight, still not in force
assert.equal(pickTomorrow(set, after).Date, null);          // 6am: it is today's price now
assert.equal(tomorrowDue(none, at('2026-12-25T14:29')), false); // not published
assert.equal(tomorrowDue(none, at('2026-12-25T14:30')), true);
assert.equal(tomorrowDue(set, at('2026-12-25T15:00')), false);  // have it
assert.equal(tomorrowDue({ ...set, failed: 1 }, at('2026-12-25T15:00')), true); // a fuel is missing
assert.equal(tomorrowDue(set, at('2026-12-26T14:30')), true);   // next day's set

console.log('wa.test.js ALL PASS');

// `node wa.test.js live` also asks FuelWatch itself.
if (process.argv[2] === 'live') {
  refreshTomorrow().then(() => {
    const t = getTomorrow();
    assert.ok(!t.Date || (t.Date > fuelDay(Date.now()) && t.SitePrices.length > 1000));
    assert.ok(t.SitePrices.every(p => p.TransactionDateUtc.startsWith(t.Date)));
    console.log('live:', t.Date || 'not published yet', t.SitePrices.length, 'prices');
  });
}
