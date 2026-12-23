"""Iz risbe 5 (GJI) prebere vode in naprave v podatki/selo-vodi.json.

  python3 selo_vodi.py <mapa z razpakiranim gradivom>

Lega lista se določi z zamikom predvidenih hiš med risbo 5 in georeferencirano risbo 8.
"""
import json, math, sys
from pathlib import Path
import pymupdf
from shapely.geometry import LineString, Point, shape

sys.path.insert(0, str(Path(__file__).resolve().parent))
from selo import E0, M_NA_PT, N0, TU, geo, liki

BARVE = {'vodovod': (.06, .94, .92), 'elektrika': (1, 0, 0), 'fekalna kanalizacija': (.64, .32, 0),
         'meteorna kanalizacija': (.05, .07, .88), 'komunikacije': (0, .5, 0), 'razsvetljava': (.95, .79, .05)}
LEGENDA_X = 590  # pt; desno od tod je legenda
STIK, VRZEL, KOT = .15, 7.5, 12  # pt, pt, stopinje; črtica in presledek merita približno 6 pt
CRTICA = 10  # pt; daljši ravni kos je lahko le polna črta


def ista(a, b):
    return a and all(abs(x - y) < .02 for x, y in zip(a, b))


def kot(a, b, c, d):
    k = math.degrees(math.atan2(b.y - a.y, b.x - a.x) - math.atan2(d.y - c.y, d.x - c.x))
    return abs((k + 180) % 360 - 180)


def verige(kosi):
    """Zaporedno narisane kose poveže v vode: (točke, ali ima presledke, najdaljši kos)."""
    out, v = [], None
    for a, b in kosi:
        if v:
            p, q = v['t'][-2:]
            r = abs(a - q)
            sklenjena = len(v['t']) > 4 and abs(v['t'][0] - q) < STIK
            if not sklenjena and (r < STIK or r < VRZEL and kot(p, q, a, b) < KOT and kot(p, q, q, a) < KOT):
                v['t'] += [b] if r < STIK else [a, b]
                v['crtkana'] |= r >= STIK
                v['max'] = max(v['max'], abs(b - a))
                continue
        v = {'t': [a, b], 'crtkana': False, 'max': abs(b - a)}
        out.append(v)
    return out


def main(mapa):
    mapa = Path(mapa) / 'graficni_del/kart_del'
    stran, osma = (pymupdf.open(mapa / f)[0] for f in ('5_gji.pdf', '8_parc.pdf'))
    hise = [sorted((s.centroid for s in liki(x, (.5, .76, 1)) if 111 < s.area < 113), key=lambda c: c.y) for x in (stran, osma)]
    zamiki = [(b.x - a.x, b.y - a.y) for a, b in zip(*hise)]
    assert len(hise[0]) == len(hise[1]) == 4
    dx, dy = (sum(z) / 4 for z in zip(*zamiki))
    assert all(math.hypot(x - dx, y - dy) < .02 for x, y in zamiki), zamiki
    print('zamik lista', round(dx, 3), round(dy, 3), 'm')
    v_e = lambda p: (E0 + p.x * M_NA_PT + dx, N0 - p.y * M_NA_PT + dy)
    parcele = [(p['ime'], shape(p['geom'])) for p in json.loads((TU / 'selo.json').read_text('utf-8'))['parcele']]

    vodi, naprave = [], []

    def naprava(vrsta, p):
        t = Point(v_e(p))
        naprave.append({'vrsta': vrsta, 'parcela': next((i for i, g in parcele if g.contains(t)), None), 'tocka': [round(t.x, 2), round(t.y, 2)]})

    risbe = [d for d in stran.get_drawings() if d['rect'].x1 < LEGENDA_X]
    kosi = {v: [(i[1], i[2]) for d in risbe if d['type'] == 's' and d['width'] > 1.3 and ista(d['color'], b) for i in d['items']] for v, b in BARVE.items()}
    for d in risbe:
        if d['type'] != 'f':
            continue
        r = d['rect']
        sredina = (r.tl + r.br) / 2
        if ista(d['fill'], BARVE['fekalna kanalizacija']):
            naprava('MKČN', sredina)
        elif ista(d['fill'], BARVE['meteorna kanalizacija']):
            rjav_rob = sum(abs(abs(a - sredina) - r.width / 2) < .5 for a, _ in kosi['fekalna kanalizacija']) > 8
            naprava('zadrževalnik' if len(d['items']) < 8 else 'lovilec olj' if rjav_rob else 'ponikovalnica', sredina)
    for vrsta, k in kosi.items():
        for v in verige(k):
            t = v['t']
            if len(t) > 4 and abs(t[0] - t[-1]) < STIK:  # sklenjen obris: črtkan je požiralnik, polni so že prebrani kot ploskve
                if v['crtkana']:
                    xs, ys = [p.x for p in t], [p.y for p in t]
                    naprava('linijski požiralnik', pymupdf.Point((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2))
                continue
            assert not (v['crtkana'] and v['max'] > CRTICA), (vrsta, t)
            g = LineString([v_e(p) for p in t]).simplify(.01)
            # kratek samostojen kos (npr. zadrževalnik–ponikovalnica) je ena sama črtica, torej predviden
            vodi.append({'vrsta': vrsta, 'stanje': 'obstoječe' if v['max'] > CRTICA else 'predvideno', 'geom': geo(g)})
    naprave.sort(key=lambda n: (n['parcela'] or 'Z', n['vrsta']))
    (TU / 'selo-vodi.json').write_text(json.dumps({'idAkta': 7359, 'risba': 5, 'vodi': vodi, 'naprave': naprave}, ensure_ascii=False, indent=1), 'utf-8')
    print(len(vodi), 'vodov,', len(naprave), 'naprav')


if __name__ == '__main__':
    main(sys.argv[1])
