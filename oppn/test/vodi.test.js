import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { izEvidence, pravilo, razdalja, prosto, obris, najblizji, vodiHtml, zRisbe, pasoviVodov } from '../js/vodi.js';
import { vsebuje } from '../js/geo.js';

const g = { type: 'Polygon', coordinates: [[[0, 0], [20, 0], [20, 10], [0, 10], [0, 0]]] };
const vod = (c, o) => ({ vrsta: 'vodovod', vir: 'evidenca', stanje: 'obstoječe', kv: null, lega: null, crte: [c], ...o });
const zapis = (o, geometry = { type: 'LineString', coordinates: [[0, 0], [1, 1]] }) => ({ geometry, properties: { GJI_TEMATIKE_NAZIV_SL: 'Infrastruktura za električno energijo', GJI_VRSTE_OBJEKTOV_NAZIV_SL: 'Kabelski nadzemni vod - daljnovod', GJI_ATR2_NAZIV_SL: '0,4 kV', GJI_OPUSCENOSTI_SIFRA: 1, NATANCNOSTI_DOLOCITVE_POLOZAJA_NAZIV_SL: 'Koordinate so določene s točnostjo do 10 cm ob 95% intervalu', ...o } });

test('zapis iz evidence', () => {
  const v = izEvidence(zapis());
  assert.deepEqual([v.vrsta, v.kv, v.lega, v.natancnost], ['elektrika', .4, 'nadzemni', .1]);
  assert.equal(izEvidence(zapis({ GJI_OPUSCENOSTI_SIFRA: 2, GJI_OPUSCENOSTI_NAZIV_SL: 'opuščeni objekt' })), null);
  assert.equal(izEvidence(zapis({ GJI_ATR2_NAZIV_SL: 'Ni podatka' })).kv, null);
  assert.equal(izEvidence(zapis({ GJI_TEMATIKE_NAZIV_SL: 'Cestna infrastruktura' })), null);
});
test('izbira pravila ne ugiba', () => {
  const P = [{ id: 'nn', vod: 'elektrika', velja: 'drzava', kvOd: 0, kvDo: 1, lega: 'nadzemni', sirina: 1.5 }, { id: 'v', vod: 'vodovod', velja: 'A', kvOd: null, kvDo: null, lega: null, sirina: 1.5 }];
  assert.equal(pravilo({ vrsta: 'elektrika', kv: .4, lega: 'nadzemni' }, P, 'A').id, 'nn');
  assert.equal(pravilo({ vrsta: 'elektrika', kv: null, lega: 'nadzemni' }, P, 'A'), null);
  assert.equal(pravilo({ vrsta: 'elektrika', kv: .4, lega: null }, P, 'A'), null);
  assert.equal(pravilo({ vrsta: 'vodovod', kv: null }, P, 'B'), null);
});
test('razdalje', () => {
  assert.equal(razdalja(g, vod([[-5, 13], [30, 13]])), 3);
  assert.equal(razdalja(g, vod([[-5, 5], [30, 5]])), 0, 'seka brez točke v parceli');
  assert.equal(razdalja(g, vod([[5, 5], [6, 5]])), 0);
  assert.equal(najblizji(g, [vod([[0, 15], [5, 15]]), vod([[0, 12], [5, 12]])])[0].d, 2);
});
test('pas in prosta površina', () => {
  assert.ok(Math.abs(prosto(g, [{ vod: vod([[-5, 5], [30, 5]]), sirina: 1.5 }], 200) - 140) < 6);
  assert.equal(prosto(g, [], 200), 200);
  const o = { type: 'Polygon', coordinates: [obris([[0, 0], [10, 0]], 2)] };
  assert.ok(vsebuje(o, [5, 1.9]) && vsebuje(o, [-1.8, 0]) && !vsebuje(o, [5, 2.1]) && !vsebuje(o, [12.1, 0]));
});

const beri = f => JSON.parse(readFileSync(new URL('../podatki/' + f, import.meta.url), 'utf8'));
const pasovi = beri('pasovi.json'), P = pasovi.pravila;
test('pravila iz zakona in OPN', () => {
  const w = (v, o) => pravilo({ vrsta: v, kv: null, lega: null, podvrsta: null, ...o }, P, 'Ajdovščina')?.sirina;
  assert.deepEqual([.4, 1, 20, 35, 110, 400].map(kv => w('elektrika', { kv, lega: 'nadzemni' })), [1.5, 10, 10, 15, 15, 40]);
  assert.deepEqual([.4, 20, 110].map(kv => w('elektrika', { kv, lega: 'podzemni' })), [1, 1, 3]);
  assert.equal(w('elektrika', { kv: 27, lega: 'nadzemni' }), undefined, 'med razredi zakona ne ugibamo');
  assert.equal(w('vodovod'), 1.5); assert.equal(w('plin'), undefined);
  assert.equal(w('plin', { podvrsta: 'distribucija' }), 5); assert.equal(w('plin', { podvrsta: 'prenos' }), 65);
  for (const p of P) assert.ok(pasovi.viri[p.vir] && p.navedek.length > 10 && p.clen, p.id);
});
test('bližnji šibki vod ne skrije daljšega pasu', () => {
  const e = (y, kv) => vod([[-50, y], [50, y]], { vrsta: 'elektrika', kv, lega: 'nadzemni' });
  const n = najblizji(g, [e(13, .4), e(22, 110)], P, null);
  assert.equal(n.length, 2); assert.ok(n[1].d < n[1].pravilo.sirina);
});
test('izpis vodov loči vira in ne sklepa iz praznine', () => {
  const risba = beri('selo-vodi.json'), selo = beri('selo.json');
  for (const p of selo.parcele) {
    const h = vodiHtml({ cilj: { ime: 'gradbeno parcelo ' + p.ime, od: 'x', mestnik: 'y', oznaka: p.ime, geom: p.geom, crta: p.odmik?.geom }, evidenca: { vodi: [], popolno: true }, risba, pasovi, obcina: 'Ajdovščina', okolica: 70 });
    assert.ok(!/NaN|undefined|null|Infinity/.test(h), p.ime); assert.ok(h.includes('ni vpisan') && h.includes('iskane parcele ni:') && h.includes('lahko vseeno obstaja'));
  }
  const c = { cilj: { ime: 'parcelo', od: 'parcele', mestnik: 'parceli', geom: g }, risba: null, pasovi, obcina: null, okolica: 70 };
  assert.ok(vodiHtml({ ...c, evidenca: 'napaka' }).includes('ni bilo mogoče')); assert.ok(!vodiHtml({ ...c, evidenca: 'napaka' }).includes('ni vpisan'));
  assert.ok(vodiHtml({ ...c, evidenca: null }).includes('prevelika'));
  assert.ok(vodiHtml({ ...c, evidenca: { popolno: true, vodi: [vod([[-5, 5], [30, 5]])] } }).includes('še ni obdelana'));
  assert.ok(vodiHtml({ ...c, obcina: 'Ajdovščina', evidenca: { popolno: true, vodi: [vod([[-5, 12], [30, 12]], { natancnost: 1 })] } }).includes('morda sega'), 'razdalja je znotraj natančnosti');
  assert.equal(pasoviVodov([zRisbe({ vrsta: 'vodovod', stanje: 'predvideno', geom: null })], P, 'Ajdovščina').length, 0);
});
