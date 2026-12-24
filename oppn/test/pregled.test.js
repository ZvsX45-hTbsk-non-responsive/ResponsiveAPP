import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { postavke, uporabi, zapisZa, izDatoteke, zdruzi } from '../js/pregled.js';
import { izracun, zahteveHtml } from '../js/zahteve.js';

const beri = f => readFileSync(new URL('../podatki/' + f, import.meta.url), 'utf8');
const d = JSON.parse(beri('selo.json')), l = postavke(d), zap = (x, o) => ({ [x.kljuc]: { odtis: x.odtis, kdo: 'A <b>', cas: '2026-12-23T10:00:00Z', ...o } });
const najdi = p => l.find(x => x.z?.prikaz === p);

test('ključi so enolični, priložena datoteka je veljavna', () => {
  assert.equal(new Set(l.map(x => x.kljuc)).size, l.length);
  izDatoteke(beri('selo-pregled.json'), d.idAkta);
});
test('potrditev zapade, ko se vsebina spremeni', () => {
  const x = najdi('odmik'), z = zap(x, { stanje: 'potrjeno' });
  assert.ok(zapisZa(x, z));
  const n = structuredClone(d); n.zahteve[0].v = 'najmanj 5,0 m';
  assert.equal(uporabi(n, z).pregledanih, 0); assert.equal(uporabi(d, z).pregledanih, 1);
});
test('iz popravljenega pravila se ne računa s staro številko', () => {
  const o = uporabi(d, zap(najdi('odmik'), { stanje: 'popravljeno', v: 'najmanj 5 m' }));
  assert.ok(o.parcele.every(p => !p.odmik)); assert.equal(o.zahteve[0].v, 'najmanj 5 m');
  assert.ok(d.parcele[0].odmik, 'izvirnik ostane');
  const f = uporabi(d, zap(najdi('fz'), { stanje: 'napacno', opomba: 'x' }));
  assert.ok(!izracun(f, f.parcele[0]).zazidano);
  const h = zahteveHtml(f, [{ ...f.parcele[0], delez: 1 }], { ...f.parcele[0], delez: 1 }, 1);
  assert.ok(!h.includes('359 m²') && h.includes('Povzetek je napačen') && !/NaN|undefined/.test(h));
});
test('razveljavitev velja tudi proti priloženemu pregledu', () => {
  const x = l[0], p = zap(x, { stanje: 'potrjeno' }), r = zap(x, { stanje: 'razveljavljeno', cas: '2026-12-24T10:00:00Z' });
  const z = zdruzi(p, izDatoteke(JSON.stringify({ idAkta: d.idAkta, zapisi: r }), d.idAkta));
  assert.equal(zapisZa(x, z), null); assert.equal(uporabi(d, z).pregledanih, 0);
  assert.equal(zapisZa(x, zap(x, { stanje: 'toString' })), null);
});
test('ime pregledovalca se izpiše varno; tuja datoteka je zavrnjena', () => {
  const o = uporabi(d, zap(najdi('odmik'), { stanje: 'potrjeno' }));
  assert.ok(!zahteveHtml(o, [], null, 1).includes('A <b>'));
  assert.throws(() => izDatoteke('{"idAkta":1,"zapisi":{}}', d.idAkta));
  assert.deepEqual(izDatoteke(JSON.stringify({ idAkta: 7359, zapisi: { a: { stanje: 'xx' }, b: null } }), 7359), {});
  assert.equal(zdruzi({ a: { cas: '2026-01-02' } }, { a: { cas: '2026-01-01' } }).a.cas, '2026-01-02');
});
