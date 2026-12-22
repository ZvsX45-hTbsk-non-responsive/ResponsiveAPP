# QI pregledi – zgradba projekta (zip / mapa) in Excel predlog

Ta datoteka opisuje, kako aplikacija izvaža in uvaža projekte, da jih lahko pripraviš ali urejaš tudi brez aplikacije (npr. v Excelu).

## 1. Zip projekta

»Izvozi projekt« naredi en zip. »Uvozi projekt« sprejme enak zip; mapa z enako vsebino deluje enako (če jo stisneš v zip).

```
<Ime projekta>/
  Projekt.xlsx                     podatki projekta (glej 2)
  Tlorisi/
    01 Pritličje.jpg               en tloris (tehnični prikaz) na etažo; številka določa vrstni red
    02 1. nadstropje.jpg           (pri uvozu so dovoljeni tudi PDF – vsaka stran postane etaža)
  Predloge/
    Predloga <naziv>.xlsx          ena predloga (kontrolni seznam) na datoteko (glej 3)
  Cone/
    Cone.xlsx                      vse cone z obliko na tlorisu (glej 4)
  Pregledi/
    <cona> <QAC|PRIM>/
      pregled.json                 vsi podatki pregleda (odgovori, opravila, lokacije, podpisi …)
      Fotografije/*.jpg            fotografije opravil (z označbami)
      Fotografije/Izvirniki/*.jpg  iste fotografije brez oznak (samo kjer so oznake narisane)
      Podpisi/*.jpg                podpisi
      <cona>_..._zapisnik.pdf      PDF zapisnik (samo pri zaključenih pregledih)
  _aplikacija/projekt.json         notranji zapis projekta (časovni žigi za združevanje) – ne urejaj
  PREBERI.txt
```

Pri uvozu zipa projekta, ki na napravi že obstaja (isto ime), aplikacija ponudi **Združi**: za vsak podatek obvelja zadnja sprememba (časovni žig), ne glede na to, s katere naprave je prišla.

Najmanjši projekt, ki ga aplikacija sprejme: `Projekt.xlsx` + mapa `Tlorisi` z vsaj eno sliko ali PDF. Predloge in cone lahko dodaš kasneje.

## 2. Projekt.xlsx

En list, stolpca **Polje** | **Vrednost** (naslovna vrstica v 4. vrstici). Prepoznana polja (stolpec A):

| Polje | Primer |
|---|---|
| Kratko ime projekta | Blok B2 |
| Polni naziv projekta | Stanovanjska soseska … |
| Investitor | … |
| Izvajalec | … |
| Kraj | … |
| Podpisniki na zapisniku | Naročnik; Gradbeni nadzor; Izvajalec |
| Tipi con | ST = Stanovanja; SK = Skupni deli; FA = Fasada |

Podpisniki in tipi so ločeni s podpičjem. Tip je `koda = naziv`.

## 3. Predloga (kontrolni seznam) – Predloge/*.xlsx

Zgoraj tri vrstice z vrednostjo v stolpcu B, nato prazna vrstica in tabela:

| A | B |
|---|---|
| Naziv predloge | Kvalitativni pregled: Stanovanja |
| Tip | Stanovanja *(naziv ali koda tipa con)* |
| Uvodno besedilo | Besedilo na začetku zapisnika. Ograde: {PROJEKT} {INVESTITOR} {IZVAJALEC} {KRAJ} {DATUM} {CONA} {NAZIV} {VRSTA} |

Tabela (vrstica z naslovi mora vsebovati vsaj **Točka** in **Besedilo**):

| Sklop | Točka | Besedilo | Obvezno |
|---|---|---|---|
| 1. OČIŠČENOST STANOVANJA | 1.1 | Tla, stene, strop | DA |
|  | 1.2 | Okna in vrata | DA |
| 2. VHODNA VRATA | 2.1 | Zapiranje | NE |

Pod »Uvodno besedilo« so lahko poljubne vrstice **Splošni komentar** | besedilo | številka točke (prazno = »Druge opombe«). Ob uvozu se dodajo, enakih ne podvoji.

- Prazen *Sklop* pomeni isti sklop kot vrstica nad njo.
- Številke sklopov (1., 2. …) in točk (1.1, 1.2, 2.3 …) določi aplikacija po vrstnem redu vrstic. Novi točki pusti stolpec *Točka* prazen; pri obstoječih ga ne spreminjaj.
- *Obvezno*: DA ali NE (privzeto DA).
- Vrstice brez besedila se preskočijo.

## 4. Cone.xlsx

Naslovna vrstica v 5. vrstici: **ID | Etaža | Cona | Tip | Opis | Oblika**

- **ID** – notranja oznaka cone (ne spreminjaj; pri novi coni pusti prazno).
- **Etaža** – ime etaže, kot je v aplikaciji (npr. Pritličje).
- **Cona** – oznaka cone (npr. B2-0001).
- **Tip** – naziv ali koda tipa con.
- **Opis** – naziv cone (npr. Stanovanje B2-0001).
- **Oblika** – oglišča na tlorisu v deležih širine/višine (0–1), npr. `0.12,0.30; 0.25,0.30; 0.25,0.48; 0.12,0.48`. Ne spreminjaj ročno; obliko nariši v aplikaciji.

Če vrstico podvojiš, vpišeš drugo etažo in pustiš ID prazen, se cona z enako obliko skopira na to etažo.

## 5. pregled.json (za razvijalce)

Glavna polja: `cona`, `tip`, `faza` (id faze projekta), `vrsta` (`PRVI` = faza z ocenjevanjem točk, `KONČNI` = samo preverjanje opravil), `izvor` (id prejšnje faze cone, iz katere so prevzeta opravila – prevzeta opravila imajo `izvor` = id opravila v prejšnji fazi), `stanje` (Odprto / Zaključeno; starejši »Ni začeto« in »Začeto« pomenita Odprto), `datum`, `prisotni` {podpisnik: ime}, `odg` {točka: {o: Ustrezno|Neustrezno, k: komentar}}, `opombe` (opravila: `oznaka`, `st` točka, `opis`, `datum`, `x`,`y` + `tocke` [dodatne točke], `foto` [datoteke], `stanje` v PRIM), `splosno`, `ts` (časovni žigi polj za združevanje).

Točke v `predloga.postavke`: `st` je stalen ključ točke (nanj so vezani `odg`, `opombe` in splošni komentarji; ne spreminjaj), `oz` vidna številka (sklop.točka), `si` ime sklopa brez številke. Ob uvozu predloge iz Excela obdržijo ključ točke, ki se ujemajo po oznaki ali besedilu. `predlogaTs` je čas zadnje uskladitve odprtega seznama s predlogo.

Točka s `sp: 1` je samodejna točka »Drugo«: vsak sklop ima natanko eno, vedno zadnjo in neobvezno. Če je v Excelu ni, jo aplikacija doda sama.

Zadnji sklop vsake predloge je samodejni sklop »Drugo« z eno točko »Druge opombe« (`sz: 1`). `skomZ` so splošni komentarji, kakršni so bili ob zaključku seznama.

`opombe[].komentarji`: `t` besedilo, `d` čas, `avtor`, `vloga`, `foto` (v mapi Fotografije kot `<oznaka>_komentar <n>_…`), `po` = oddan po zaključku seznama. Pri združevanju se ohranijo komentarji z vseh naprav. `sp` je zadnja sprememba opravila.

`foto[].k` je stalen ključ fotografije, po katerem jo združevanje prepozna na vseh napravah (starejši zapisi brez `k` uporabljajo `o`). `fotoFiles` poveže fotografije z datotekami v mapi Fotografije, tudi izvirnike.

Pri združevanju se opravilo združi po delih (opis, lokacija, stanje, točka, datum, komentar ob preverjanju, vsaka fotografija): za vsak del obvelja zadnja sprememba (`ts` ključi `d.<del>.<id>`). `etaze[].ver` je čas zadnje zamenjave tlorisa.

## Dopolnitev projekta (samo spremembe)

`projekt.json` s `"format": "qi-dopolnitev"` vsebuje le spremembe obstoječega projekta. Aplikacija ga uvozi samo, če je projekt že na napravi.
`povzetek` je besedilo, ki se pokaže pred uvozom. `zdruzeni: [{ iz, v, cas }]` pomeni, da je seznam `iz` združen v seznam `v`;
`imena: { staro: novo }` poenoti imena avtorjev v odprtih seznamih.
Pri `zdruzeni` se stari seznam odstrani, če po času `cas` v njem ni bilo sprememb, sicer ostane in aplikacija opozori.

## Zaklep izvoženega projekta

`zaklep: { s, h, kdo, cas }` v `projekt.json`: sol in zgoščena vrednost gesla (PBKDF2, SHA-256); gesla v zipu ni. Uvožen projekt je zaklenjen (tudi kot nov projekt):
brez gesla se dajo dodajati le komentarji s slikami. `samoKom: true` = izvoz iz zaklenjenega projekta; ob združevanju se prevzamejo samo novi komentarji.
Zaklep je varovalka pred nenamernim spreminjanjem, vsebina zipa ni šifrirana. `osebe: { ime: institucija }`.

## Fotografije

JPEG, največ 1600 × 1600. Od 6.10.0 so v ozadju še enkrat zapisane z MozJPEG (q 78); takšna slika ima JPEG komentar `QI78` in se ne stisne znova. `fotoManj` v pregled.json našteje take slike; ob uvozu zamenjajo večje z istim id in enakimi merami.
