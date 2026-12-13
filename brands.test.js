// node brands.test.js
const assert = require('assert');
const { fixBrand } = require('./brands');
const ok = (l, f) => { f(); console.log('ok - ' + l); };

ok('WA OTR filed as Shell → On The Run', () => assert.strictEqual(fixBrand({ N: 'OTR Maddington', B: 20 }).B, '169'));
ok('VIC Solo filed as Independent → Solo', () => assert.strictEqual(fixBrand({ N: 'Solo Hampton Park', B: 12 }).B, 'VIC_Solo'));
ok('NT FuelXpress → FuelXpress', () => assert.strictEqual(fixBrand({ N: 'FuelXpress Winnellie', B: '12' }).B, 'FD_FuelXpress'));
ok('OOM, case-insensitive', () => assert.strictEqual(fixBrand({ N: 'OOM energy Deer Park', B: 12 }).BrandName, 'OOM Energy'));
ok('NSW generic id counts as generic', () => assert.strictEqual(fixBrand({ N: 'Apex Petroleum Moree', B: 'NSW_Independent' }).B, 'FD_Apex'));
ok('a real BP named "Solo..." is left alone', () => assert.strictEqual(fixBrand({ N: 'Solo BP', B: 5 }).B, 5));
ok('S24 under Shell is NOT rebranded', () => assert.strictEqual(fixBrand({ N: 'S24 Bull Creek', B: 20 }).B, 20));
ok('24Xpress id alias', () => assert.strictEqual(fixBrand({ N: 'Marsden Park', B: 3421291 }).B, 'FD_24Xpress'));
ok('plain independent untouched', () => assert.strictEqual(fixBrand({ N: 'Mole Creek Servo', B: 12 }).B, 12));
ok('input not mutated', () => { const s = { N: 'OTR Como', B: 20 }; fixBrand(s); assert.strictEqual(s.B, 20); });
ok('VIC Shell filed under operator → Shell', () => assert.strictEqual(fixBrand({ N: 'Shell Thornbury', B: '12', BrandName: 'Eagle Group' }).B, '20'));
ok('"Bpm Motors" is not BP', () => assert.strictEqual(fixBrand({ N: 'Bpm Motors', B: '12' }).B, '12'));
ok('VIC Apco filed as Independent → Apco by BrandName', () => assert.strictEqual(fixBrand({ N: 'APCO Warrnambool', B: '12', BrandName: 'Apco Service Stations' }).B, 'VIC_ApcoServiceStations'));
ok('TAS Tas Petroleum under another name → Tas Petroleum', () => assert.strictEqual(fixBrand({ N: 'NK Energy Co Kingston Beach', B: '12', BrandName: 'Tas Petroleum' }).B, 'FD_TasPetroleum'));
ok('BrandName map ignores branded sites', () => assert.strictEqual(fixBrand({ N: 'Mogas Timboon', B: '2', BrandName: 'Mogas' }).B, '2'));
ok('Shell Express ids alias to Shell', () => assert.strictEqual(fixBrand({ N: 'Shell Express Geelong West', B: 'VIC_ShellExpress' }).B, '20'));
ok('NSW Freedom Fuels filed as Independent → Freedom Fuels', () => assert.strictEqual(fixBrand({ N: 'Freedom Fuels Armidale', B: 'NSW_Independent' }).B, '110'));
console.log('brands.test.js: ALL PASS');
