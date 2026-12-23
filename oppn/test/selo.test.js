import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ploscina, stranice, vsebuje, poligoni, skica } from '../js/geo.js';
import { izracun, zahteveHtml } from '../js/zahteve.js';
import { uporabi } from '../js/pregled.js';

const beri = f => readFileSync(new URL('../podatki/' + f, import.meta.url), 'utf8');
const cist = s => s.replace(/\n\s*Stran \d+ od \d+[ \t]*/g, '\n').replace(/\f/g, '').split(/\s+/).join(' ');
const d = JSON.parse(beri('selo.json')), odlok = cist(beri('selo-odlok.txt'));

test('vsak navedek je dobesedno v odloku', () => {
  for (const z of d.zahteve) for (const q of z.navedki) assert.ok(q.length > 10 && odlok.includes(q), `${z.c}. člen: ${q.slice(0, 80)}`);
});
test('vsaka številka v povzetku je tudi v navedku', () => {
  for (const z of d.zahteve) {
    const v = z.navedki.join(' ').replace(/–/g, '-');
    for (const n of z.v.match(/\d+(?:[,:]\d+)*/g) || []) assert.ok(new RegExp(`(?<![\\d,])${n}(?![\\d])`).test(v), `${z.n}: ${n}`);
  }
});
test('vsi odstavki členov 4–40 so zajeti natanko enkrat', () => {
  const k = d.zahteve.flatMap(z => (z.o.length ? z.o : [0]).map(o => z.c + '/' + o));
  assert.equal(new Set(k).size, k.length);
  assert.deepEqual([...new Set(d.zahteve.map(z => z.c))].sort((a, b) => a - b), Array.from({ length: 37 }, (_, i) => i + 4));
});
test('površine parcel se ujemajo z risbo, odmik je res 4 m', () => {
  for (const p of d.parcele) {
    assert.ok(Math.abs(ploscina(p.geom) - p.povrsina) <= 1.2, p.ime);
    if (!p.odmik) continue;
    const s = stranice(poligoni(p.geom)[0][0]);
    const r = ([x, y]) => Math.min(...s.map(({ a, b, d }) => { const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / d ** 2)); return Math.hypot(x - a[0] - t * (b[0] - a[0]), y - a[1] - t * (b[1] - a[1])); }));
    for (const t of poligoni(p.odmik.geom)[0][0]) { assert.ok(vsebuje(p.geom, t)); assert.ok(Math.abs(r(t) - 4) < .03, `${p.ime} ${r(t)}`); }
  }
  assert.equal(Math.round(izracun(d, d.parcele[1]).zazidano), 192);
});
test('izris', () => {
  const h = zahteveHtml(uporabi(d, {}), d.parcele.map(p => ({ ...p, delez: .5 })), { ...d.parcele[0], delez: .5 }, .31);
  assert.ok(!/NaN|undefined|null/.test(h)); assert.ok(skica(d.parcele[3].geom, d.parcele[3]).includes('>4,0<'));
});
