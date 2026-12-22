'use strict';
/* ================================================================ kratek uvod: enkrat, po prvem vnosu imena; pozneje v Nastavitve → Kratka navodila */
const VODIC_V = 1;
const VK = {
  gumb: (t, k) => `<span class="btn ${k || ''}">${t}</span>`,
  tap: h => `<span class="vtap">${h}</span>`
};
const VODIC = () => [
  { n: 'Uvozi projekt', k: ['V seznamu projektov tapni <b>Uvozi projekt</b>.', 'Izberi zip datoteko. Ne razpakiraj je.', 'Če projekt že imaš, izberi <b>Združi</b>.'],
    s: `<div class="sec">${VK.tap(`<div class="nrow">${ICO.zip}<div class="nb"><b>Uvozi projekt</b></div></div>`)}</div>` },
  { n: 'Poišči seznam', k: ['<b>Seznami</b> so po stanovanjih in prostorih, <b>Opravila</b> so vse napake.', 'V <b>Iskanje</b> vpiši npr. številko stanovanja.', 'Lijak desno filtrira po coni, predlogi, stanju, datumu in avtorju.'],
    s: `<div class="pgtop"><div class="seg"><button class="on">Seznami</button><button>Opravila</button></div><div class="seg ic2"><button class="on">${ICO_ROWS}</button><button>${ICO_MAP}</button></div>${VK.tap(`<button class="pgf">${ICO_FUN}</button>`)}</div>` },
  { n: 'Preklopi na tloris', k: ['Tapni ikono zemljevida zgoraj.', 'Izberi nadstropje in tapni prostor. Pod tlorisom se pokažejo njegovi seznami.', 'Pri <b>Opravila</b> so napake pike na tlorisu.', 'Nazaj na vrstice greš z ikono treh črt.'],
    s: `<div class="pgtop"><div class="seg"><button class="on">Seznami</button><button>Opravila</button></div><div class="seg ic2"><button>${ICO_ROWS}</button>${VK.tap(`<button class="on">${ICO_MAP}</button>`)}</div><button class="pgf">${ICO_FUN}</button></div>` },
  { n: 'Dodaj komentar', k: ['Odpri opravilo, npr. QAC1, in se pomakni na dno do <b>Komentarji</b>.', 'Izberi vlogo in napiši komentar.', 'Po želji tapni <b>Dodaj sliko</b>, nato <b>Oddaj</b>.'],
    s: `<div class="vkom"><div class="vpolje">Kaj je narejeno ali še manjka?</div><div class="kog"><span class="kbt">${KOM_CAM}Dodaj sliko</span>${VK.tap(VK.gumb('Oddaj', 'pri'))}</div></div>` },
  { n: 'Izvozi zip', k: ['V projektu tapni zobnik, nato <b>Varnostna kopija</b> in <b>Izvozi projekt</b>.', 'Izberi, ali zip zakleneš z geslom.', 'Shrani zip in ga pošlji sodelavcu. <b>Podatki so samo na tej napravi</b>, dokler jih ne izvoziš.'],
    s: `<div class="sec">${VK.tap(`<div class="nrow">${ICO.zip}<div class="nb"><b>Izvozi projekt</b><small>zadnji izvoz: še nikoli</small></div></div>`)}</div>` }
];
function vodic() {
  return new Promise(res => {
    const d = $('#dlg'), L = VODIC(); let i = 0;
    const konec = () => { CFG.vodic = VODIC_V; saveCfg(); d.style.display = 'none'; d.innerHTML = ''; d.classList.remove('poln', 'vod'); removeEventListener('keydown', tipka); res(); };
    const tipka = e => { if (e.key === 'ArrowRight' && i < L.length - 1) { i++; risi(); } else if (e.key === 'ArrowLeft' && i) { i--; risi(); } };
    const risi = () => {
      const x = L[i], zad = i === L.length - 1;
      d.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="Kratka navodila">
        <div class="vh"><span>${i + 1} od ${L.length}</span>${zad ? '' : '<button id="vPr">Preskoči</button>'}</div>
        <h2 tabindex="-1">${x.n}</h2><div class="vs" aria-hidden="true" inert>${x.s}</div>
        <ol>${x.k.map(k => `<li>${k}</li>`).join('')}</ol>
        <div class="b">${i ? '<button class="btn" id="vNa">Nazaj</button>' : ''}<button class="btn pri" id="vNp">${zad ? 'Začni' : 'Naprej'}</button></div></div>`;
      if (!zad) $('#vPr').onclick = konec;
      if (i) $('#vNa').onclick = () => { i--; risi(); };
      $('#vNp').onclick = () => { if (zad) konec(); else { i++; risi(); } };
      d.querySelector('h2').focus({ preventScroll: true }); d.scrollTop = 0;
    };
    d.classList.add('poln', 'vod'); d.style.display = 'flex'; addEventListener('keydown', tipka); risi();
  });
}
