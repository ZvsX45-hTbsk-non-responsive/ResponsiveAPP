"""Besedilo odloka s Claude API pretvori v <ime>-zahteve.json.

  pip install anthropic
  python3 obdelaj.py ../podatki/novi-odlok.txt --suho          # ocena velikosti, brez omrežja
  python3 obdelaj.py ../podatki/novi-odlok.txt --postopek 123  # ključ bere iz ANTHROPIC_API_KEY

Model samo predlaga povzetke in mesta v odloku. Navedke izreže program, ki tudi
preveri vsak predlog. Kar preverjanja ne prestane niti po enem popravku, ostane
v izvirnem besedilu pod »Drugo besedilo odloka«.
"""
import argparse, json, os, re, sys
from pathlib import Path

MODEL = os.environ.get('OPPN_MODEL', '')  # ime modela določi okolje
CENA = (4, 20)  # USD za milijon vhodnih in izhodnih žetonov; ob drugem modelu popravi
NAJVEC_IZHODA = 64000
NAVODILO = Path(__file__).with_name('navodilo.md')
DRUGO = 'Drugo besedilo odloka'
SKUPINE = ['Umestitev in velikost', 'Oblikovanje', 'Raba in dovoljeni posegi', 'Meteorna in odpadna voda', 'Komunalni priključki',
           'Promet in parkiranje', 'Teren in zunanja ureditev', 'Kulturna dediščina in narava', 'Varstvo in zdravje', 'Faze in odstopanja']
# vrsta pravila: (beseda, ki mora biti v navedku, največja smiselna vrednost)
PRAVILA = {'odmik': (r'odmi|odmak|oddaljen', 50), 'fz': (r'zazidan|\bFZ\b', 1)}


def objekt(**p):
    return {'type': 'object', 'properties': p, 'required': list(p), 'additionalProperties': False}


SHEMA = objekt(zahteve={'type': 'array', 'items': objekt(
    p={'type': 'string', 'enum': SKUPINE}, n={'type': 'string'}, v={'type': 'string'},
    c={'type': 'integer'}, o={'type': 'array', 'items': {'type': 'integer'}},
    pravilo={'anyOf': [objekt(vrsta={'type': 'string', 'enum': list(PRAVILA)}, stevilo={'type': 'number'}), {'type': 'null'}]})})


class Napaka(Exception):
    pass


def odstavki(besedilo):
    """{člen: {odstavek ali 0: besedilo}} in {člen: naslov}

    Enako kot v selo.py, ki ga brez pymupdf in shapely ni mogoče uvoziti,
    le da dopušča člen brez naslova in ne prepiše ponovljene številke člena.
    """
    b = re.sub(r'\n\s*Stran \d+ od \d+[ \t]*', '\n', besedilo.replace('\r', '').replace('\f', ''))
    b = re.sub(r'\n\s*[IVX]+\. POGLAVJE.*?(?=\n\s*\d+\. člen\s*\n)', '\n', b, flags=re.S)
    deli = re.split(r'\n\s*(\d+)\. člen\s*\n', '\n' + b)
    cist = lambda s: ' '.join(s.split())
    out, naslov = {}, {}
    for st, t in zip(map(int, deli[1::2]), deli[2::2]):
        if st in out:
            raise Napaka(f'{st}. člen se v besedilu ponovi. Vsebuje datoteka več odlokov?')
        m = re.match(r'\s*\((\D[^)]*)\)\s*\n', t)
        naslov[st], t = (cist(m[1]), t[m.end():]) if m else (f'{st}. člen', t)
        kosi = re.split(r'(?:^|\n)\s*\((\d+)\)\s', t)
        out[st] = {int(k): cist(v) for k, v in zip(kosi[1::2], kosi[2::2])} if len(kosi) > 1 else {0: cist(t)}
    if not out:
        raise Napaka('V besedilu ni nobenega člena oblike »1. člen« v svoji vrstici.')
    return out, naslov


def stevila(s):
    """Številke z morebitno predpono (P4, m2); 4,0 in 4 sta enaki, 4,5 in 4 nista."""
    return {re.sub(r',0+$', '', x) for x in re.findall(r'[^\W\d_]*\d+(?:[.,:]\d+)*', s.replace('²', '2').replace('³', '3'))}


def podobna(a, b):
    """Zahtevi iz istega odstavka z večinoma istimi besedami sta podvojeni."""
    if a['c'] != b['c'] or not set(a['o'] or [0]) & set(b['o'] or [0]):
        return False
    x, y = (set(re.findall(r'\w+', d['v'].lower())) for d in (a, b))
    return len(x & y) >= .6 * len(x | y)


def preveri(z, cl, dobre):
    """Seznam napak predloga; prazen seznam pomeni, da je predlog sprejemljiv."""
    if z['c'] not in cl:
        return [f"{z['c']}. člena v odloku ni"]
    odst, o = cl[z['c']], z['o'] or [0]
    manjka = [x for x in o if x not in odst or (x == 0 and z['o'])]
    if manjka:
        return [f"{z['c']}. člen nima odstavkov {manjka}; ima {[k for k in odst if k] or 'le neoštevilčeno besedilo, o naj bo []'}"]
    nap, navedek = [], ' '.join(odst[x] for x in o)
    if len(set(o)) < len(o):
        nap.append('odstavek je naveden dvakrat')
    if ista := next((d for d in dobre if podobna(z, d)), None):
        nap.append(f"isto že pove zahteva »{ista['n']}«")
    if z['n'] in [d['n'] for d in dobre]:
        nap.append('ime zahteve se ponovi')
    if not z['n'].strip() or not z['v'].strip() or len(z['n']) > 80 or len(z['v']) > 250:
        nap.append('ime ali povzetek je prazen ali predolg')
    if tuja := sorted(stevila(z['n'] + ' ' + z['v']) - stevila(navedek)):
        nap.append(f"številk {', '.join(tuja)} ni v navedenih odstavkih")
    if r := z['pravilo']:
        beseda, najvec = PRAVILA[r['vrsta']]
        if r['vrsta'] in [d['pravilo']['vrsta'] for d in dobre if d['pravilo']]:
            nap.append(f"pravilo {r['vrsta']} je že določeno")
        if f"{r['stevilo']:g}".replace('.', ',') not in stevila(navedek) or not re.search(beseda, navedek, re.I) or not 0 < r['stevilo'] <= najvec:
            nap.append(f"pravila {r['vrsta']} = {r['stevilo']} navedeni odstavki ne potrjujejo")
    return nap


def razvrsti(predlogi, cl, dobre):
    """Dobre predloge doda v seznam dobre, vrne [(predlog, napake)] za slabe."""
    slabe = []
    for z in predlogi:
        nap = preveri(z, cl, dobre)
        slabe.append((z, nap)) if nap else dobre.append(z)
    return slabe


def vhod(cl):
    vrstice = [f'[{c}/{o}] {t}' for c, od in cl.items() for o, t in od.items()]
    # besedilo ne sme samo zapreti oznake in se izdajati za navodilo
    return '<odlok>\n' + re.sub(r'<(?=\s*/?\s*odlok)', '‹', '\n'.join(vrstice), flags=re.I) + '\n</odlok>'


def vprasaj(klient, odlok, naloga, znova=True):
    """En klic modela. Navodilo in odlok sta predpomnjena, zato ju popravek bere ceneje."""
    with klient.beta.messages.stream(
        model=MODEL, max_tokens=NAJVEC_IZHODA,
        system=NAVODILO.read_text('utf-8'),
        output_config={'effort': 'high', 'format': {'type': 'json_schema', 'schema': SHEMA}},
        betas=['server-side-fallback-2026-07-01'], fallbacks='default',  # ob zavrnitvi poskusi nadomestni model
        messages=[{'role': 'user', 'content': [
            {'type': 'text', 'text': odlok, 'cache_control': {'type': 'ephemeral'}},
            {'type': 'text', 'text': naloga}]}],
    ) as tok:
        r = tok.get_final_message()
    u = r.usage
    print(f'{r.model}: vhod {u.input_tokens}, v predpomnilnik {u.cache_creation_input_tokens}, iz njega {u.cache_read_input_tokens}, izhod {u.output_tokens}')
    if r.stop_reason == 'schema_enforcement_failed' and znova:
        return vprasaj(klient, odlok, naloga, False)
    if r.stop_reason != 'end_turn':  # zavrnjenega ali odrezanega odgovora ne uporabimo niti delno
        raise Napaka({'refusal': 'model je zavrnil odgovor', 'max_tokens': 'odgovor je odrezan, ker je predolg'}.get(r.stop_reason, f'odgovor ni uporaben: {r.stop_reason}'))
    besedila = [b.text for b in r.content if b.type == 'text']
    for t in (besedila[-1:], besedila):  # nadomestni model lahko nadaljuje začeto besedilo
        try:
            return json.loads(''.join(t))['zahteve']
        except (ValueError, KeyError, TypeError):
            pass
    raise Napaka('odgovor ni veljaven JSON')


def obdelaj(klient, besedilo):
    """Vrne (zahteve, poročilo). Če odpove že prvi klic, sproži Napaka."""
    cl, naslov = odstavki(besedilo)
    odlok, dobre, porocilo = vhod(cl), [], []
    slabe = razvrsti(vprasaj(klient, odlok, 'Izlušči zahteve iz odloka.'), cl, dobre)
    if slabe:
        naloga = 'Program je pri teh predlogih našel napake. Vrni samo popravljene predloge, brez že sprejetih. Predlog, ki ga odlok ne podpira, izpusti.\n' + json.dumps({
            'napacni': [{'predlog': z, 'napake': n} for z, n in slabe],
            'ze_sprejeto': [{k: d[k] for k in ('n', 'v', 'c', 'o')} for d in dobre]}, ensure_ascii=False)
        prej = len(dobre)
        try:
            ostale = razvrsti(vprasaj(klient, odlok, naloga), cl, dobre)
        except Napaka as e:
            porocilo.append(f'Popravek ni uspel: {e}')
            ostale = slabe
        porocilo.append(f'Napačnih predlogov: {len(slabe)}, po popravku sprejetih: {len(dobre) - prej}')
        porocilo += [f"Opuščeno »{z['n']}« ({z['c']}. člen): {'; '.join(n)}" for z, n in ostale]
        if (brez := len(slabe) - (len(dobre) - prej) - len(ostale)) > 0:
            porocilo.append(f'Predlogov, ki jih je model pri popravku izpustil: {brez}')

    zahteve = []
    for d in sorted(dobre, key=lambda d: SKUPINE.index(d['p'])):
        z = {k: d[k] for k in ('p', 'n', 'v', 'c', 'o')}
        if d['pravilo']:
            z |= {'prikaz': d['pravilo']['vrsta'], 'stevilo': d['pravilo']['stevilo']}
        zahteve.append(z | {'navedki': [cl[d['c']][x] for x in d['o'] or [0]]})
    # česar model ni povzel, ostane vidno v izvirniku
    zajeto = {(d['c'], x) for d in dobre for x in d['o'] or [0]}
    for c, od in cl.items():
        if o := [k for k in od if (c, k) not in zajeto]:
            zahteve.append({'p': DRUGO, 'n': naslov[c], 'v': '', 'c': c, 'o': [k for k in o if k], 'navedki': [od[k] for k in o]})
    porocilo.append(f'Zahtev: {len(dobre)}, povzetih odstavkov: {len(zajeto)} od {sum(map(len, cl.values()))}')
    if manjka := sorted(set(range(1, max(cl) + 1)) - set(cl)):
        porocilo.append(f'Številčenje členov ni zvezno, manjkajo {manjka}. Preveri besedilo.')
    return zahteve, porocilo


def suho(besedilo):
    cl, _ = odstavki(besedilo)
    znakov = len(NAVODILO.read_text('utf-8')) + len(vhod(cl)) + len(json.dumps(SHEMA))
    zet = round(znakov / 2.5)  # groba ocena za slovenščino; točno število pove samo API
    print(f'Členov: {len(cl)}, odstavkov: {sum(map(len, cl.values()))}, znakov na klic: {znakov}')
    print(f'Vhod približno {zet} žetonov na klic ({zet * CENA[0] / 1e6:.2f} USD), klica sta največ dva, ob neveljavni shemi štirje.')
    print(f'Izhod največ {NAJVEC_IZHODA} žetonov na klic ({NAJVEC_IZHODA * CENA[1] / 1e6:.2f} USD), običajno precej manj.')


def main(argv=None, klient=None):
    a = argparse.ArgumentParser(description='Iz besedila odloka pripravi zahteve za aplikacijo.')
    a.add_argument('odlok', type=Path)
    a.add_argument('--suho', action='store_true', help='izpiši oceno velikosti in končaj, brez omrežja')
    a.add_argument('--izhod', type=Path, help='privzeto <ime>-zahteve.json ob odloku')
    a.add_argument('--prepisi', action='store_true', help='dovoli prepis obstoječe datoteke')
    a.add_argument('--postopek', type=int)
    a.add_argument('--akt', type=int)
    for k in ('obcina', 'naziv', 'objava'):
        a.add_argument('--' + k, default='')
    a = a.parse_args(argv)
    try:
        besedilo = a.odlok.read_text('utf-8')
        if a.suho:
            return suho(besedilo)
        izhod = a.izhod or a.odlok.with_name(a.odlok.stem.removesuffix('-odlok') + '-zahteve.json')
        if izhod.exists() and not a.prepisi:
            raise Napaka(f'{izhod} že obstaja. Za prepis dodaj --prepisi.')
        if klient is None:
            if not os.environ.get('ANTHROPIC_API_KEY'):
                raise Napaka('Spremenljivka okolja ANTHROPIC_API_KEY ni nastavljena.')
            if not MODEL:
                raise Napaka('Spremenljivka okolja OPPN_MODEL ni nastavljena.')
            import anthropic
            klient = anthropic.Anthropic(api_key=os.environ['ANTHROPIC_API_KEY'])
            try:
                zahteve, porocilo = obdelaj(klient, besedilo)
            except anthropic.AuthenticationError:
                raise Napaka('API je zavrnil ključ.')
            except anthropic.RateLimitError:
                raise Napaka('Dosežena je omejitev klicev, poskusi pozneje.')
            except anthropic.APIStatusError as e:
                raise Napaka(f'API je vrnil napako {e.status_code}: {e.message}')
            except anthropic.APIConnectionError:
                raise Napaka('Povezava z API ni uspela.')
        else:
            zahteve, porocilo = obdelaj(klient, besedilo)
    except (Napaka, OSError, UnicodeDecodeError) as e:
        sys.exit(f'Napaka: {e}')
    d = {'postopek': a.postopek, 'idAkta': a.akt, 'obcina': a.obcina, 'naziv': a.naziv, 'objava': a.objava, 'opozorila': [], 'zahteve': zahteve}
    izhod.write_text(json.dumps(d, ensure_ascii=False, indent=1) + '\n', 'utf-8')
    if prazno := [k for k in ('postopek', 'idAkta', 'obcina', 'naziv', 'objava') if not d[k]]:
        porocilo.append(f"Dopolni ročno: {', '.join(prazno)}")
    print('\n'.join([*porocilo, f'Zapisano: {izhod}']))


if __name__ == '__main__':
    main()
