/* Geometrija v metrih (D96/TM, EPSG:3794): obročki so [[e, n], …] */
export const poligoni = g => !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];

const zaprt = r => r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1];
export const odprt = r => zaprt(r) ? r.slice(0, -1) : r;

/* odštejemo prvo točko, sicer pri koordinatah v stotisočih izgubljamo natančnost */
function ploscinaObroca(r) {
  const [x0, y0] = r[0]; let a = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length];
    a += (p[0] - x0) * (q[1] - y0) - (q[0] - x0) * (p[1] - y0);
  }
  return Math.abs(a) / 2;
}
export const ploscina = g => poligoni(g).reduce((s, p) => s + p.reduce((a, r, i) => a + (i ? -1 : 1) * ploscinaObroca(r), 0), 0);

function vObrocu([x, y], r) {
  let v = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) v = !v;
  }
  return v;
}
export const vsebuje = (g, t) => poligoni(g).some(p => vObrocu(t, p[0]) && !p.slice(1).some(l => vObrocu(t, l)));

/* zunanje stranice; vmesne točke na isti premici se združijo, da je dolžina stranice cela */
export function stranice(obroc, prag = 0.02) {
  let t = odprt(obroc).map(p => [p[0], p[1]]);
  const odmik = (a, b, c) => { const d = Math.hypot(c[0] - a[0], c[1] - a[1]); return d ? Math.abs((c[0] - a[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (c[1] - a[1])) / d : Infinity; };
  for (let i = 0; i < t.length && t.length > 3;) {
    if (odmik(t[(i - 1 + t.length) % t.length], t[i], t[(i + 1) % t.length]) < prag) { t.splice(i, 1); i = Math.max(0, i - 1); } else i++;
  }
  return t.map((a, i) => { const b = t[(i + 1) % t.length]; return { a, b, d: Math.hypot(b[0] - a[0], b[1] - a[1]) }; });
}

export function meje(g) {
  const m = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of poligoni(g)) for (const [x, y] of p[0]) { m[0] = Math.min(m[0], x); m[1] = Math.min(m[1], y); m[2] = Math.max(m[2], x); m[3] = Math.max(m[3], y); }
  return m;
}

export function merilo(sirina) {
  const cilj = sirina / 3, e = 10 ** Math.floor(Math.log10(cilj));
  return [5, 2, 1].map(k => k * e).find(v => v <= cilj);
}

const f1 = v => v.toFixed(1).replace('.', ',');

/* Skica z dolžinami stranic (SVG kot niz; vsebuje le števila).
   Dodatno: odmik { m, geom } in stavba, kadar ju določa OPPN. */
export function skica(g, { odmik, stavba, gradbenaMeja } = {}, W = 400, H = 300) {
  const [x1, y1, x2, y2] = meje(g), rob = 40;
  const k = Math.min((W - 2 * rob) / Math.max(x2 - x1, .1), (H - 2 * rob) / Math.max(y2 - y1, .1));
  const ox = (W - (x2 - x1) * k) / 2, oy = (H - (y2 - y1) * k) / 2;
  const T = ([x, y]) => [ox + (x - x1) * k, H - oy - (y - y1) * k];
  const pot = g => poligoni(g).map(p => p.map(r => 'M' + odprt(r).map(t => T(t).map(v => v.toFixed(1)).join(' ')).join('L') + 'Z').join('')).join('');
  let kote = '', mera = '';
  if (odmik) {
    /* koto odmika narišemo na najdaljši stranici, pravokotno v notranjost */
    const s = stranice(poligoni(g)[0][0]).reduce((a, b) => b.d > a.d ? b : a), m = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
    let n = [-(s.b[1] - s.a[1]) / s.d, (s.b[0] - s.a[0]) / s.d];
    if (!vsebuje(g, [m[0] + n[0] * .1, m[1] + n[1] * .1])) n = n.map(v => -v);
    const A = T(m), B = T([m[0] + n[0] * odmik.m, m[1] + n[1] * odmik.m]), v = A[0] === B[0] && A[1] === B[1] ? 1 : Math.hypot(B[0] - A[0], B[1] - A[1]);
    const t = [(B[0] - A[0]) / v * 16, (B[1] - A[1]) / v * 16];
    mera = `<g class="mera"><path d="M${A.map(x => x.toFixed(1)).join(' ')}L${B.map(x => x.toFixed(1)).join(' ')}"/><text x="${(B[0] + t[0]).toFixed(1)}" y="${(B[1] + t[1]).toFixed(1)}">${f1(odmik.m)}</text></g>`;
  }
  for (const p of poligoni(g)) for (const s of stranice(p[0])) {
    const A = T(s.a), B = T(s.b), L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 34) continue;                                   /* na kratko stranico napis ne gre */
    let nx = -(B[1] - A[1]) / L, ny = (B[0] - A[0]) / L;
    const m = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2], e = 1 / k;
    if (vsebuje(g, [m[0] + nx * e, m[1] - ny * e])) { nx = -nx; ny = -ny; }
    let kot = Math.atan2(B[1] - A[1], B[0] - A[0]) * 180 / Math.PI;
    if (kot > 90) kot -= 180; else if (kot <= -90) kot += 180;
    const x = (A[0] + B[0]) / 2 + nx * 13, y = (A[1] + B[1]) / 2 + ny * 13;
    kote += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" transform="rotate(${kot.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})">${f1(s.d)}</text>`;
  }
  const mm = merilo(W / k), mp = mm * k;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Skica parcele z dolžinami stranic v metrih">
<path class="parcela" fill-rule="evenodd" d="${pot(g)}"/>${odmik ? `<path class="odmik" d="${pot(odmik.geom)}"/>` : ''}${gradbenaMeja ? `<path class="odmik" d="${pot(gradbenaMeja.geom)}"/>` : ''}${stavba ? `<path class="stavba" d="${pot(stavba)}"/>` : ''}${mera}<g class="kote">${kote}</g>
<g class="merilo"><path d="M14 ${H - 14}v-6m0 3h${mp.toFixed(1)}m0-3v6"/><text x="${(14 + mp / 2).toFixed(1)}" y="${H - 28}">${String(mm).replace('.', ',')} m</text></g>
<g class="sever"><path d="M${W - 24} 42V16m-5 8 5-9 5 9"/><text x="${W - 24}" y="54">S</text></g></svg>`;
}

/* Presečišča vodoravnih vrstic z robovi: v vsaki vrstici so notranjost odseki med zaporednima parom vrednosti.
   Delo raste s številom robov, zato dolgi potoki in ceste strani ne ustavijo. */
function vrstice(g, y0, korak, n) {
  const v = Array.from({ length: n }, () => []);
  for (const p of poligoni(g)) for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xa, ya] = r[j], [xb, yb] = r[i], lo = Math.min(ya, yb), hi = Math.max(ya, yb);
    for (let k = Math.max(0, Math.ceil((lo - y0) / korak)); k < n; k++) {
      const y = y0 + k * korak;
      if (y >= hi) break;
      v[k].push(xa + (xb - xa) * (y - ya) / (yb - ya));
    }
  }
  for (const x of v) x.sort((a, b) => a - b);
  return v;
}

/* Enakomerna mreža točk znotraj parcele. Pri ozkih parcelah mrežo zgostimo, sicer bi zgrešila celo parcelo. */
export function vzorec(g, cilj = 400) {
  const [x1, y1, , y2] = meje(g);
  let k = Math.sqrt(ploscina(g) / cilj) || 1, t = [];
  for (let i = 0; i < 6; i++, k /= 2) {
    t = [];
    vrstice(g, y1 + k / 2, k, Math.max(1, Math.round((y2 - y1) / k))).forEach((v, r) => {
      for (let j = 0; j + 1 < v.length; j += 2) for (let x = x1 + (Math.ceil((v[j] - x1) / k - .5) + .5) * k; x < v[j + 1]; x += k) t.push([x, y1 + (r + .5) * k]);
    });
    if (t.length >= cilj / 2) break;
  }
  return t;
}

/* Del parcele, ki leži v drugem območju. Dotik ali trak, ožji od »sirina« metrov, ne šteje:
   meje v katastru in v aktih se za nekaj centimetrov razlikujejo. */
export function delez(g, o, sirina = .3, n = 400) {
  const a = meje(g), b = meje(o), y1 = Math.max(a[1], b[1]), y2 = Math.min(a[3], b[3]);
  if (y2 <= y1 || Math.min(a[2], b[2]) <= Math.max(a[0], b[0])) return 0;
  const h = (y2 - y1) / n, A = vrstice(g, y1 + h / 2, h, n), B = vrstice(o, y1 + h / 2, h, n), s = sirina / 2;
  let p = 0, jedro = false;
  for (let k = 0; k < n; k++) for (let i = 0; i + 1 < A[k].length; i += 2) for (let j = 0; j + 1 < B[k].length; j += 2) {
    const l = Math.max(A[k][i], B[k][j]), d = Math.min(A[k][i + 1], B[k][j + 1]);
    if (d <= l) continue;
    p += (d - l) * h;
    if (!jedro && d - l >= sirina) { const x = (l + d) / 2, y = y1 + (k + .5) * h; jedro = [y - s, y + s].every(v => vsebuje(g, [x, v]) && vsebuje(o, [x, v])); }
  }
  return jedro ? Math.min(1, p / ploscina(g)) : 0;
}
