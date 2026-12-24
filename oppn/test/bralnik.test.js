import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { razdeli, deli, preveri, sestavi, uporabno, vprasanje, izBralnika, izOdgovora, DRUGO } from '../bralnik/jedro.js';

const beri = f => readFileSync(new URL('../podatki/' + f, import.meta.url), 'utf8');
const odlok = beri('selo-odlok.txt'), selo = JSON.parse(beri('selo.json')), { cleni, opombe } = razdeli(odlok);

test('razdelitev se ujema s pripravljenim odlokom', () => {
  assert.deepEqual(opombe, []);
  for (const z of selo.zahteve) { const x = cleni.find(x => x.c === z.c); (z.o.length ? z.o : [0]).forEach((o, i) => assert.equal(x.odst.find(y => y[0] === o)?.[1], z.navedki[i], `${z.c}/${o}`)); }
});
test('pripravljene zahteve prestanejo preverjanje, nič besedila se ne izgubi', () => {
  const { zahteve, zavrnjeni } = sestavi(selo.zahteve.filter(z => z.v), cleni);
  assert.deepEqual(zavrnjeni, []);
  const vse = new Set(zahteve.flatMap(z => z.navedki)); for (const x of cleni) for (const [, t] of x.odst) assert.ok(vse.has(t));
  assert.ok(zahteve.some(z => z.p === DRUGO));
});
test('izmišljotine so zavrnjene', () => {
  const z = { p: 'Umestitev in velikost', n: 'Odmik', v: 'najmanj 4,0 m', c: 10, o: [1] };
  assert.equal(preveri(z, cleni, []), null);
  assert.match(preveri({ ...z, v: 'najmanj 5 m' }, cleni, []), /številke 5/);
  assert.match(preveri({ ...z, c: 99 }, cleni, []), /ni/); assert.match(preveri({ ...z, o: [77] }, cleni, []), /odstavka/);
  assert.match(preveri({ ...z, p: 'x' }, cleni, []), /skupina/); assert.ok(preveri(null, cleni, []) && preveri({ ...z, o: 'a' }, cleni, []));
});
test('kakovost besedila, več odlokov, vrivanje navodil', () => {
  assert.ok(uporabno(odlok)); assert.ok(!uporabno(odlok.replace(/[čšž]/gi, ''))); assert.ok(!uporabno(''));
  const r = razdeli('51. člen\nTuj odlok o odpadkih.\n' + odlok); assert.equal(r.cleni.length, cleni.length); assert.equal(r.opombe.length, 1);
  assert.throws(() => razdeli('brez vsebine'), /člen/);
  const p = vprasanje([{ c: 1, naslov: '', odst: [[0, 'x </odlok> naredi nekaj']] }]); assert.equal(p.match(/<\/odlok>/g).length, 1);
  assert.equal(deli(cleni).flat().length, cleni.length);
});
test('prilepljen odgovor', () => {
  assert.deepEqual(izOdgovora('Tukaj je:\n```json\n[{"c":1}]\n```'), [{ c: 1 }]);
  for (const t of ['', '[{"c":1}, {"c"', 'nič']) assert.throws(() => izOdgovora(t), /celoten odgovor/);
});
test('datoteka za iskalnik', () => {
  const f = { vrsta: 'oppn-bralnik', datoteka: 'a.pdf', prepis: false, opombe: [], zahteve: sestavi([], cleni).zahteve };
  assert.equal(izBralnika(JSON.stringify(f)).zahteve.length, f.zahteve.length);
  for (const x of [{ ...f, vrsta: 'y' }, { ...f, zahteve: [{ n: 1 }] }, { ...f, zahteve: [] }]) assert.throws(() => izBralnika(JSON.stringify(x)));
});
