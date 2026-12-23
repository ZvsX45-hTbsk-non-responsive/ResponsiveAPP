"""Iz javnega gradiva PIS (idAkta 3596) sestavi podatki/rupnik-odlok.txt in podatki/rupnik.json.

  pip install pymupdf shapely pyshp
  python3 rupnik.py <mapa z razpakiranim gradivom>

Besedilo odloka: PDF nima pravih kod za č, š, ž, –, °, ima pa vsak znak svojo številko
glifa, zato je branje enolično. PDF je usklajeni predlog, ne objavljeno besedilo.
Risbi 4 in 7: vektorji, umeščeni z mejo območja iz obm_oppn_npg.zip.
"""
import json, re, sys, zipfile, io
from collections import defaultdict
from pathlib import Path
import numpy as np
import pymupdf, shapefile, shapely
from shapely.geometry import LineString, Point, Polygon, mapping, shape
from shapely.ops import polygonize

TU = Path(__file__).resolve().parent.parent / 'podatki'
S = .0254 / 72 * 500  # merilo 1:500
GLIF = {254: 'č', 253: 'Č', 227: 'š', 226: 'Š', 229: 'ž', 228: 'Ž', 177: '–', 131: '°'}
VIJOLICNA, ROZA, MODRA, RUMENA, SIVA = (.5, 0, .5), (1, 0, .5), (0, 0, 1), (.89, .68, .17), (.67, .67, .67)


# --- besedilo ---
def preberi_odlok(pot):
    out = []
    for p in pymupdf.open(pot):
        zn = []
        for s in p.get_texttrace():
            if 'Italic' in s['font'] or s['font'] == 'Calibri':  # glava strani
                continue
            for _, g, (x, y), bb in s['chars']:
                if s['size'] < 9 and y > p.rect.height - 70:  # številka strani
                    continue
                zn.append((y, x, bb[2], chr(g + 29) if g < 98 else GLIF[g], s['size']))
        osnovne = sorted({round(z[0], 1) for z in zn if z[4] > 9})
        vrste = defaultdict(list)
        for z in zn:  # nadpisana številka (m2) spada v najbližjo vrsto
            vrste[min(osnovne, key=lambda o: abs(o - z[0]))].append(z)
        for y in sorted(vrste):
            t, k = '', None
            for _, x, x2, c, _ in sorted(vrste[y], key=lambda z: z[1]):
                t += ' ' * (k is not None and x - k > 1.5 and not t.endswith(' ')) + c
                k = x2
            out.append(t.rstrip())
        out.append('')
    return '\n'.join(out)


cist = lambda s: ' '.join(s.split())


def odstavki(b):
    """{člen: {odstavek ali 0: [kosi]}}, {člen: naslov}. Kos 0 je uvod odstavka, naprej alineje oziroma podnaslovi."""
    b = re.sub(r'\n[IVX]+\. (?=[A-ZČŠŽ]{2})[^a-zčšž]*?(?=\n\d+\. člen\n)', '\n', b)
    deli = re.split(r'\n(\d+)\. člen\n', b)
    out, naslov = {}, {}
    for st, t in zip(deli[1::2], deli[2::2]):
        m = re.match(r'\s*\((\D[^)]*)\)\s*\n', t)
        naslov[int(st)], t = cist(m[1]), t[m.end():]
        k = re.split(r'(?:^|\n)\((\d+)\)\s', t)
        o = dict(zip(map(int, k[1::2]), k[2::2])) if len(k) > 1 else {0: t}
        out[int(st)] = {n: [cist(x) for x in re.split(r'\n(?=- )|\n\s*\n(?!- )', v) if x.strip()] for n, v in o.items()}
    return out, naslov


def navedki(cl, z):
    if 'kosi' in z:
        k = cl[z['c']][z['o'][0]]
        uvod = [k[0]] if k[0].endswith(':') and len(k[0]) > 10 and 0 not in z['kosi'] else []
        return uvod + [k[i] for i in z['kosi']]
    return [' '.join(cl[z['c']][o]) for o in (z['o'] or [0])]


# --- risbe ---
def enaka(a, b):
    return a and all(abs(x - y) < .02 for x, y in zip(a, b))


def crte(stran, barva, w):
    return [(i[1], i[2]) for d in stran.get_drawings() if enaka(d['color'], barva) and abs(d['width'] - w) < .02 for i in d['items'] if i[0] == 'l']


def umesti(tocke, V):
    """premik (merilo je znano, zasuka ni), da se oglišča meje na risbi pokrijejo z oglišči SHP"""
    P = np.array(tocke) * [S, -S]
    o = V[V[:, 1].argmax()] - P[P[:, 1].argmax()]
    for _ in range(5):
        D = np.linalg.norm((P + o)[:, None] - V[None], axis=2)
        j, m = D.argmin(1), D.min(1) < 1
        o = o + (V[j[m]] - P[m] - o).mean(0)
    r = np.linalg.norm(V[j[m]] - P[m] - o, axis=1)
    a, b = P[m] - P[m].mean(0), V[j[m]] - V[j[m]].mean(0)
    z = (np.conj(a @ [1, 1j]) * (b @ [1, 1j])).sum() / (a ** 2).sum()
    print(f'  ujetih oglišč {m.sum()}/{len(P)}, rms {np.sqrt((r**2).mean()):.4f} m, največ {r.max():.4f} m; prosti izračun: merilo {abs(z):.6f}, zasuk {np.degrees(np.angle(z)):.5f}°')
    assert m.sum() >= 20 and r.max() < .02 and abs(abs(z) - 1) < 1e-4
    return o


def geo(g):
    zao = lambda c: [round(c[0], 2), round(c[1], 2)] if isinstance(c[0], float) else [zao(x) for x in c]
    g = mapping(g)
    return {'type': g['type'], 'coordinates': zao(g['coordinates'])}


def gradbene_meje(stran, xy):
    """Črtkana modra črta: na vogalu se stikata dve črtici, zato so vogali točke, kjer se srečata dve smeri."""
    c = [LineString([xy(a), xy(b)]) for a, b in crte(stran, MODRA, .99) if 1 < abs(a - b) < 3.7]
    konci = defaultdict(list)
    for l in c:
        for t in l.coords:
            konci[tuple(np.round(t, 2))].append(np.subtract(l.coords[1], l.coords[0]) / l.length)
    vogali = [Point(t) for t, s in konci.items() if len(s) == 2 and abs(np.dot(*s)) < .1]
    return c, vogali


def main(mapa):
    mapa = Path(mapa)
    besedilo = preberi_odlok(mapa / 'tekstualni_del/odlok.pdf')
    (TU / 'rupnik-odlok.txt').write_text(besedilo, 'utf-8')
    cl, naslov = odstavki(besedilo)
    if '--kosi' in sys.argv:
        for c in cl:
            for o, k in cl[c].items():
                print(*(f'{c}/{o}/{i} {x[:90]}' for i, x in enumerate(k)), sep='\n')
        return
    d = json.loads((TU / 'rupnik-zahteve.json').read_text('utf-8'))
    zajeto = set()
    for z in d['zahteve']:
        z['navedki'] = navedki(cl, z)
        for o in z['o'] or [0]:
            for k in z.get('kosi', range(len(cl[z['c']][o]))):
                assert (z['c'], o, k) not in zajeto, z
                zajeto.add((z['c'], o, k))
    # česar AI ni povzel, ostane vidno v izvirniku; členi 1–3 in 24–27 niso zahteve za gradnjo
    for c in range(4, 24):
        for o, k in cl[c].items():
            manjka = [i for i in range(len(k)) if (c, o, i) not in zajeto]
            if manjka == [0] and k[0].endswith(':') and len(k) > 1:
                continue  # sam uvod, prikazan ob alinejah
            if manjka:
                z = {'p': 'Drugo besedilo odloka', 'n': naslov[c], 'v': '', 'c': c, 'o': [o] if o else []}
                if len(manjka) < len(k):
                    z['kosi'] = manjka
                d['zahteve'].append({**z, 'navedki': navedki(cl, z)})

    z = zipfile.ZipFile(mapa / 'graficni_del/vektorski_podatki/obm_oppn_npg.zip')
    f = {n[-3:]: io.BytesIO(z.read(n)) for n in z.namelist() if n[-4:] in ('.shp', '.shx', '.dbf')}
    obm = shape(shapefile.Reader(**f).shape(0))
    V = np.array(obm.exterior.coords[:-1])
    r4, r7 = (pymupdf.open(mapa / f'graficni_del/kart_del/0{n}.pdf')[0] for n in (4, 7))
    print('risba 4')
    meja = [(a.x, a.y) for a, _ in crte(r4, VIJOLICNA, .99) if a.y < 1000]
    o4 = umesti(meja, V)
    m4 = Polygon(np.array(meja) * [S, -S] + o4)
    print(f'  območje: risba {m4.area:.2f}, SHP {obm.area:.2f}, odlok 5506,39 m2')
    assert abs(m4.area - 5506.39) < .5
    # neodvisna kontrola: križci koordinatne mreže so na okroglih 25 m
    kr = defaultdict(int)
    for l in crte(r4, SIVA, .51):
        for t in l:
            kr[round(t.x * S + o4[0], 3), round(-t.y * S + o4[1], 3)] += 1
    kr = [np.array(k) for k, n in kr.items() if n == max(kr.values())]  # sredina križca, kjer se stikajo kraki
    print(f'  križci mreže: {len(kr)}, odstopanje od 25 m mreže največ {max(np.linalg.norm(k - np.round(k / 25) * 25) for k in kr):.3f} m')
    print('risba 7')
    c7 = [(a, b) for a, b in crte(r7, ROZA, .71) if a.y < 1000]
    o7 = umesti(sorted({(round(a.x, 2), round(a.y, 2)) for a, _ in c7}), V)
    xy4 = lambda p: (p.x * S + o4[0], -p.y * S + o4[1])
    xy7 = lambda p: (p.x * S + o7[0], -p.y * S + o7[1])

    mreza = shapely.set_precision(np.array([LineString([xy7(a), xy7(b)]) for a, b in c7]), .01)
    ploskve = [p for p in polygonize(shapely.unary_union(mreza, grid_size=.01)) if p.within(m4.buffer(.05))]
    print(f'parcel {len(ploskve)}, vsota {sum(p.area for p in ploskve):.2f} m2')
    assert len(ploskve) == 7 and abs(sum(p.area for p in ploskve) - 5506.39) < .5

    stavbe = [Polygon([xy4(i[1]) for i in q['items'] if i[0] == 'l']) for q in r4.get_drawings() if enaka(q['fill'], RUMENA) and len(q['items']) == 4 and q['rect'].y1 < 1000]
    oznake = {w[4]: Point(xy4(pymupdf.Point((w[0] + w[2]) / 2, (w[1] + w[3]) / 2))) for w in r4.get_text('words') if re.fullmatch(r'0[1-5]', w[4]) and w[3] < 1000}
    crtice, vogali = gradbene_meje(r4, xy4)
    print('stavb', len(stavbe), 'oznak', sorted(oznake), 'vogalov gradbene meje', len(vogali))
    assert len(stavbe) == 5 and len(oznake) == 5 and len(vogali) == 20
    nove = [LineString([xy4(a), xy4(b)]) for a, b in crte(r4, ROZA, .71) if abs(a - b) * S < 2.5]  # črtkane nove meje na risbi 4; polne črte iste barve so obstoječe meje

    d['parcele'] = []
    for ime in sorted(oznake):
        p = next(p for p in ploskve if p.contains(oznake[ime]))
        s = next(s for s in stavbe if s.contains(oznake[ime]))
        g = shapely.MultiPoint([v for v in vogali if v.distance(s) < 5]).convex_hull
        rob = [c for c in crtice if c.distance(g.exterior) < .05]
        najdlje = max(Point(t).distance(g.exterior) for c in rob for t in c.coords)
        strn = lambda q: sorted({round(LineString(x).length, 2) for x in zip(q.exterior.coords, q.exterior.coords[1:])})
        print(f'{ime}: parcela {p.area:.1f} m2; stavba {strn(s)} {s.area:.1f} m2; gradbena meja {strn(g)} {g.area:.1f} m2, črtic {len(rob)}, od roba največ {najdlje:.3f} m; '
              f'izven parcele {g.difference(p).area:.2f} m2, do meje parcele {g.distance(p.exterior):.2f} m, stavba izven gm {s.difference(g).area:.2f} m2')
        assert len(g.exterior.coords) == 5 and len(rob) > 40 and najdlje < .02 and s.within(g.buffer(.01)) and g.within(p.buffer(.01))
        d['parcele'].append({'ime': ime, 'namen': 'nova hiša', 'povrsina': round(p.area), 'geom': geo(p), 'stavba': geo(s), 'gradbenaMeja': {'risba': 4, 'geom': geo(g)}})
        ploskve.remove(p)
    ploskve.sort(key=lambda p: -p.area)
    for p, ime, namen in zip(ploskve, ('Cesta', 'Pas'), ('dostopna cesta', 'pas ob cesti')):
        print(f'{ime}: {p.area:.1f} m2')
        d['parcele'].append({'ime': ime, 'namen': namen, 'povrsina': round(p.area), 'geom': geo(p)})
    robovi = shapely.unary_union([shape(q['geom']).boundary for q in d['parcele']])
    print(f"nove meje na risbi 4 in 7: razlika največ {max(max(robovi.distance(Point(t)) for t in l.coords) for l in nove if l.within(m4.buffer(-.5))):.3f} m")
    (TU / 'rupnik.json').write_text(json.dumps(d, ensure_ascii=False, indent=1), 'utf-8')


if __name__ == '__main__':
    main(sys.argv[1])
