import test from 'node:test';
import assert from 'node:assert/strict';
import { razcleni } from '../js/razcleni.js';
import { ploscina, stranice, vsebuje, skica, merilo, vzorec, delez } from '../js/geo.js';

test('razčlenitev vnosa', () => {
  for (const [v, p] of [
    ['1728 100/2', { ko: 1728, st: '100/2' }], ['1728-100/2', { ko: 1728, st: '100/2' }], ['1728 - 100 / 2', { ko: 1728, st: '100/2' }],
    ['k.o. 2636 Bežigrad, parc. št. 100/2', { ko: 2636, st: '100/2' }], ['k. o. 2636, 7', { ko: 2636, st: '7' }], ['2636 Bežigrad *55', { ko: 2636, st: '*55' }],
    ['Bežigrad 100/2', { imeKo: 'Bežigrad', st: '100/2' }], ['Zgornja Šiška parcela 12', { imeKo: 'Zgornja Šiška', st: '12' }],
    ['Kočevje 5', { imeKo: 'Kočevje', st: '5' }], ['Krško 1/1', { imeKo: 'Krško', st: '1/1' }], ['Bežigrad, k.o. 7', { imeKo: 'Bežigrad', st: '7' }],
  ]) if (p) assert.deepEqual(razcleni(v), p, v);
  for (const v of ['', '100/2', 'Bežigrad', "1728 1' OR 1=1", '1728 1/2/3']) assert.ok(razcleni(v).napaka, v);
});

const kv = { type: 'Polygon', coordinates: [[[460000, 100000], [460020, 100000], [460040, 100000], [460040, 100030], [460000, 100030], [460000, 100000]], [[460010, 100010], [460020, 100010], [460020, 100020], [460010, 100020], [460010, 100010]]] };
test('ploščina z luknjo in dolžine stranic', () => {
  assert.equal(ploscina(kv), 1100);
  assert.deepEqual(stranice(kv.coordinates[0]).map(s => s.d), [40, 30, 40, 30]);
  assert.equal(ploscina({ type: 'MultiPolygon', coordinates: [kv.coordinates, kv.coordinates] }), 2200);
});
test('točka v parceli', () => {
  assert.ok(vsebuje(kv, [460005, 100005])); assert.ok(!vsebuje(kv, [460015, 100015])); assert.ok(!vsebuje(kv, [460050, 100005]));
});
test('skica', () => {
  const s = skica(kv);
  assert.equal((s.match(/>40,0</g) || []).length, 2); assert.ok(!/NaN|Infinity/.test(s));
  assert.equal(merilo(100), 20); assert.equal(merilo(16), 5);
});
test('delež parcele v območju akta', () => {
  const q = (x1, x2) => ({ type: 'Polygon', coordinates: [[[x1, 100000], [x2, 100000], [x2, 100030], [x1, 100030], [x1, 100000]]] });
  const t = q(460000, 460040);
  assert.ok(Math.abs(delez(t, q(460020, 460090)) - .5) < .03);
  assert.equal(delez(t, q(460040, 460090)), 0, 'skupna meja ni prekrivanje');
  assert.ok(delez(t, q(459000, 461000)) > .9999);
  assert.equal(delez(t, q(460039.9, 460090)), 0, 'nekaj centimetrov razlike v meji ni prekrivanje');
  assert.ok(delez(t, q(460039.3, 460090)) > 0);
  const velika = { type: 'Polygon', coordinates: [[[0, 0], [2000, 0], [2000, 2000], [0, 2000], [0, 0]]] }, mala = { type: 'Polygon', coordinates: [[[901, 903], [941, 903], [941, 943], [901, 943], [901, 903]]] };
  assert.ok(Math.abs(delez(velika, mala) - 1600 / 4e6) < 1e-6, 'majhen akt v veliki parceli');
});
test('dolga ozka parcela', () => {
  const n = 3000, os = Array.from({ length: n }, (_, i) => [i * 5, 300 * Math.sin(i / 90)]), g = { type: 'Polygon', coordinates: [[...os, ...os.slice().reverse().map(([x, y]) => [x, y + 4]), os[0]]] };
  const z = performance.now(), t = vzorec(g);
  assert.ok(performance.now() - z < 1000); assert.ok(t.length >= 200 && t.every(p => vsebuje(g, p)));
  assert.ok(vzorec({ type: 'Polygon', coordinates: [[[0, 0], [900, 0], [900, 1], [0, 1], [0, 0]]] }).length >= 200);
  assert.ok(vzorec(kv).every(p => vsebuje(kv, p)));
});
