const assert = require('assert');
const { fuelDay, keepCurrent } = require('./wa');
const H = 60 * 60 * 1000;
const before = Date.parse('2026-12-25T21:59:00Z'); // 5:59am Perth, 26 Dec
const after = Date.parse('2026-12-25T22:00:00Z');  // 6:00am Perth, 26 Dec
assert.equal(fuelDay(before), '2026-12-25');
assert.equal(fuelDay(after), '2026-12-26');
assert.ok(keepCurrent({ failed: 0, feedDate: '2026-12-26' }, H, before));          // too early
assert.equal(keepCurrent({ failed: 0, feedDate: '2026-12-26' }, H, after), null);  // in force
assert.ok(keepCurrent({ failed: 1, feedDate: '2026-12-26' }, H, after));           // partial, cache recent
assert.equal(keepCurrent({ failed: 1, feedDate: '2026-12-26' }, 7 * H, after), null); // partial, cache old
console.log('wa.test.js ALL PASS');
