"""Iz javnega gradiva PIS sestavi podatki/selo.json.

  pip install pymupdf shapely
  python3 selo.py <mapa z razpakiranim gradivom>

Navedke izreže iz besedila odloka po členu in odstavku, gradbene parcele pa
prebere kot vektorje z risbe 8 in jih primerja s površinami, zapisanimi na njej.
"""
import json, re, sys
from pathlib import Path
import pymupdf
from shapely.geometry import Polygon, mapping
from shapely.ops import unary_union

TU = Path(__file__).resolve().parent.parent / 'podatki'
# list je v merilu 1:500; izhodišče je levi zgornji kot georeferenciranega 8_nacrt_parcelacije.tif,
# popravljeno za 5 cm, da se ujema z uradnim območjem obm_oppn.shp
M_NA_PT, E0, N0 = .0254 / 72 * 500, 405962.3672309375 + .05, 83820.21643932124 - .02
NA_RISBI = {'P1': 1195, 'P2': 641, 'P3': 737, 'P4': 849, 'P5': 1238, 'P6': 61, 'P7': 229}
NAMEN = {'P1': 'nova hiša', 'P2': 'nova hiša', 'P3': 'nova hiša', 'P4': 'nova hiša', 'P5': 'obstoječa stavba', 'P6': 'pas ob cesti', 'P7': 'pločnik in cesta'}


def odstavki(besedilo):
    """{člen: {odstavek ali 0: besedilo}} in {člen: naslov}"""
    naslov = {}
    b = re.sub(r'\n\s*Stran \d+ od \d+[ \t]*', '\n', besedilo.replace('\f', ''))
    b = re.sub(r'\n\s*[IVX]+\. POGLAVJE.*?(?=\n\s*\d+\. člen\s*\n)', '\n', b, flags=re.S)
    deli = re.split(r'\n\s*(\d+)\. člen\s*\n', b)
    out = {}
    for st, t in zip(deli[1::2], deli[2::2]):
        m = re.match(r'\s*\((\D[^)]*)\)\s*\n', t)
        naslov[int(st)], t = m[1], t[m.end():]
        kosi = re.split(r'(?:^|\n)\s*\((\d+)\)\s', t)
        cist = lambda s: ' '.join(s.split())
        out[int(st)] = {int(k): cist(v) for k, v in zip(kosi[1::2], kosi[2::2])} if len(kosi) > 1 else {0: cist(t)}
    return out, naslov


def liki(stran, barva):
    for d in stran.get_drawings():
        if not d['fill'] or any(abs(a - b) > .02 for a, b in zip(d['fill'], barva)):
            continue
        t = [d['items'][0][1]] + [i[2] for i in d['items'] if i[0] == 'l']
        if len(t) > 3:
            yield Polygon([(E0 + p.x * M_NA_PT, N0 - p.y * M_NA_PT) for p in t]).buffer(0)


def geo(g):
    g = mapping(g)
    zao = lambda c: [round(c[0], 2), round(c[1], 2)] if isinstance(c[0], float) else [zao(x) for x in c]
    return {'type': g['type'], 'coordinates': zao(g['coordinates'])}


def main(mapa):
    d = json.loads((TU / 'selo-zahteve.json').read_text('utf-8'))
    cl, naslov = odstavki((TU / 'selo-odlok.txt').read_text('utf-8'))
    for z in d['zahteve']:
        z['navedki'] = [cl[z['c']][o] for o in (z['o'] or [0])]
    # česar AI ni povzel, ostane vidno v izvirniku; člena 1–3 in 41–43 nista zahtevi za gradnjo
    zajeto = {(z['c'], o) for z in d['zahteve'] for o in (z['o'] or [0])}
    for c in range(4, 41):
        o = [k for k in cl[c] if (c, k) not in zajeto]
        if o:
            d['zahteve'].append({'p': 'Drugo besedilo odloka', 'n': naslov[c], 'v': '', 'c': c, 'o': [k for k in o if k], 'navedki': [cl[c][k] for k in o]})

    stran = pymupdf.open(Path(mapa) / 'graficni_del/kart_del/8_parc.pdf')[0]
    ploskve = [*liki(stran, (1, 0, 1)), *liki(stran, (1, .4, 1))]
    stavbe = [s for s in liki(stran, (.5, .76, 1)) if 35 < s.area < 37 or 111 < s.area < 113]  # predvidene hiše in pripadajoči objekti
    d['parcele'] = []
    for ime, pov in NA_RISBI.items():
        p = min(ploskve, key=lambda x: abs(x.area - pov))
        assert abs(p.area - pov) <= 1, (ime, pov, p.area)
        nova = {'ime': ime, 'namen': NAMEN[ime], 'povrsina': pov, 'geom': geo(p.simplify(.02))}
        if ime not in ('P6', 'P7'):
            nova['odmik'] = {'m': 4, 'geom': geo(p.buffer(-4, join_style='mitre'))}
        na = [s for s in stavbe if p.contains(s.centroid)]
        if na:
            nova['stavba'] = geo(unary_union([s.buffer(.02, join_style='mitre') for s in na]))
        d['parcele'].append(nova)
        print(ime, round(p.area, 1), 'na risbi', pov)
    (TU / 'selo.json').write_text(json.dumps(d, ensure_ascii=False, indent=1), 'utf-8')


if __name__ == '__main__':
    main(sys.argv[1])
