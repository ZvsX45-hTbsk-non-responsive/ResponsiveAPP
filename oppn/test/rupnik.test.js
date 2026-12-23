import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ploscina, vsebuje, poligoni, skica } from '../js/geo.js';
import { izracun, zahteveHtml, opozorilaZa } from '../js/zahteve.js';
import { uporabi, postavke } from '../js/pregled.js';

const beri = f => readFileSync(new URL('../podatki/' + f, import.meta.url), 'utf8');
const cist = s => s.replace(/\n\s*Stran \d+ od \d+[ \t]*/g, '\n').replace(/\f/g, '').split(/\s+/).join(' ');
const d = JSON.parse(beri('rupnik.json')), odlok = cist(beri('rupnik-odlok.txt')), g = d.parcele[0], l = postavke(d);

test('navedki so dobesedni, številke v povzetkih so iz navedkov', () => {
  for (const z of d.zahteve) {
    for (const q of z.navedki) assert.ok(odlok.includes(cist(q)), `${z.c}. člen: ${q.slice(0, 80)}`);
    for (const n of z.v.match(/\d+(?:[,:]\d+)*/g) || []) assert.ok(z.navedki.join(' ').includes(n), `${z.n}: ${n}`);
  }
  assert.equal(new Set(l.map(x => x.kljuc)).size, l.length);
});
test('gradbena meja je v parceli, hiša v gradbeni meji', () => {
  for (const p of d.parcele) {
    assert.ok(Math.abs(ploscina(p.geom) - p.povrsina) <= 1, p.ime);
    if (!p.gradbenaMeja) continue;
    for (const t of poligoni(p.gradbenaMeja.geom)[0][0]) assert.ok(vsebuje(p.geom, t), p.ime);
  }
  assert.equal(d.parcele.filter(p => p.gradbenaMeja).length, 5);
});
test('izris brez odmika in FZ', () => {
  const i = izracun(d, g); assert.equal(i.fz, null); assert.equal(Math.round(i.pozidanost.m2), Math.round(g.povrsina * .4));
  const h = zahteveHtml(uporabi(d, {}), [{ ...g, delez: 1, pokritost: 1 }], { ...g, delez: 1, pokritost: 1 }, 1, '300/24');
  assert.ok(!/NaN|undefined|null|4,0 m|FZ/.test(h)); assert.ok(h.includes('gradbene meje') && skica(g.geom, g).includes('class="odmik"'));
});
test('zavrnjena gradbena meja se ne riše', () => {
  const x = l.find(x => x.z?.prikaz === 'gradbenaMeja'), o = uporabi(d, { [x.kljuc]: { odtis: x.odtis, stanje: 'napacno', kdo: 'A', cas: '2026-12-23', opomba: 'x' } });
  assert.ok(o.parcele.every(p => !p.gradbenaMeja)); assert.ok(g.gradbenaMeja);
});
test('opozorilo o drugi parceli se ne pokaže', () => {
  const s = JSON.parse(beri('selo.json')), n = p => opozorilaZa(s, s.parcele.find(x => x.ime === p));
  assert.ok(n('P4').some(o => o.includes('na P4'))); assert.ok(!n('P1').some(o => o.includes('na P4')));
  assert.ok(opozorilaZa(d, g).some(o => o.includes('1,45')) && !opozorilaZa(d, d.parcele[1]).some(o => o.includes('1,45')));
});
