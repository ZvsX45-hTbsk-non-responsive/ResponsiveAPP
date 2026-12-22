'use strict';
/* ================================================================ komentarji opravila (izvajalec, nadzor …) s fotografijami
   n.komentarji = [{ id, t, d, ms, avtor, vloga, foto: [{ a, o, s }], po }]
     po = id seznama, v katerem je bil komentar oddan po zaključku (v zapisniku označen »Dodano po zaključku zapisnika«)
   n.sp = { ms, kdo, v } – zadnja sprememba opravila (v = 'kom', če je to komentar)
   Komentar se odda takoj, tudi v zaključenem seznamu. Oseba in vloga sta obvezni; naprava si ju zapomni za projekt. */
const komList = n => n.komentarji || [];
/* vse fotografije opravila: napaka + komentarji (izvoz, uvoz, brisanje) */
const napFoto = n => (n.foto || []).concat(komList(n).flatMap(k => k.foto || []));
const jeIzvajalec = k => /izvajal/i.test(k.vloga || '');
const komCas = d => d ? fmtDate(d) + (d.length > 10 ? ' ' + d.slice(11, 16) : '') : '';
const komPo = (k, r) => !!k.po && k.po === r.id;

/* »pravkar«, »pred 5 min«, »pred 2 h«, »včeraj«, »pred 3 dnevi«, po enem tednu datum */
function relCas(ms) {
  const m = Math.max(0, Math.round((Date.now() - ms) / 6e4));
  if (m < 1) return 'pravkar'; if (m < 60) return `pred ${m} min`;
  const h = Math.floor(m / 60); if (h < 24) return `pred ${h} h`;
  const d = Math.floor(h / 24); if (d === 1) return 'pred 1 dnem'; if (d < 7) return `pred ${d} dnevi`;
  return addDays(new Date(ms), 0).split('-').reverse().map(Number).join('. ');
}
function zabSp(n, kdo, v) { n.sp = { ms: Date.now(), kdo: kdo || CFG.user || '', v: v || '' }; }
const spTxt = (n, kratko) => n.sp ? `${kratko && n.sp.v === 'kom' ? 'Komentar' : 'Spremenjeno'} ${relCas(n.sp.ms)}${n.sp.kdo ? ', ' + n.sp.kdo : ''}` : '';

/* ---------------- oseba, ki komentira: zapomnjena na tej napravi, za vsak projekt posebej */
const komKey = () => 'qi_kom_' + S.proj.id;
function komOseba() { try { const o = JSON.parse(localStorage.getItem(komKey()) || 'null'); return o && o.ime && o.vloga ? o : null; } catch (e) { return null; } }
function komZapomni(o) { try { localStorage.setItem(komKey(), JSON.stringify(o)); } catch (e) {} }
const imePriimek = s => String(s || '').trim().split(/\s+/).filter(w => w.length > 1).length >= 2;

/* ---------------- osnutek komentarja (živi, dokler je opravilo odprto) */
function komD() {
  if (!S.komD || S.komD.of !== S.nap) { const o = komOseba(); S.komD = { of: S.nap, ime: o ? o.ime : CFG.user || '', vloga: o ? o.vloga : '', uredi: !o, t: '', foto: [], err: {} }; }
  return S.komD;
}
const komOsnutek = () => !!(S.komD && S.komD.of === S.nap && (S.komD.t.trim() || S.komD.foto.length));
/* fotografije, ki jih trenutno urejamo: opravilo ali osnutek komentarja */
const fotoL = () => S.fotoKom ? komD().foto : S.nap.foto;

const KOM_CAM = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
function komHtml(N) {
  const r = R(), L = komList(N);
  return `<div class="lbl">Komentarji${L.length ? ' (' + L.length + ')' : ''}</div>
    <div class="kml">${L.map((k, i) => `<div class="km">
      <div class="kmh"><div><b>${esc(k.avtor || 'Neznan avtor')}</b>${k.vloga ? `<span class="${jeIzvajalec(k) ? 'izv' : ''}">${esc([k.vloga, k.ust].filter(Boolean).join(', '))}</span>` : ''}</div><small>${esc(komCas(k.d))}</small></div>
      ${k.t ? `<div class="kmt">${esc(k.t)}</div>` : ''}
      ${(k.foto || []).length ? `<div class="kmf${k.foto.length === 1 ? ' ena' : ''}">${k.foto.map((f, j) => `<img data-kimg="${esc(f.a)}" alt="Fotografija komentarja ${i + 1}" onclick="komFoto(${jsq(k.id)},${j})">`).join('')}</div>` : ''}
      ${komPo(k, r) ? '<div class="kmp">Dodano po zaključku zapisnika</div>' : ''}
    </div>`).join('') || '<div class="km kmn">Ni še komentarjev.</div>'}</div>
    <div class="kmo" id="komO">${komObrazec()}</div>`;
}
function komObrazec() {
  const D = komD(), P = S.proj, e = D.err, V = P.podpisniki.slice(); if (D.vloga && !V.includes(D.vloga)) V.push(D.vloga);
  const obv = x => `<span class="kob">${x || 'obvezno'}</span>`;
  return (D.uredi ? `<label class="kf${e.ime ? ' err' : ''}"><span><b>Ime in priimek</b>${obv(e.ime)}</span><input type="text" id="kIme" autocomplete="off" placeholder="Kdo podaja komentar?" value="${esc(D.ime)}" oninput="komD().ime=this.value;if(imePriimek(this.value))komPopr(this,'ime')"></label>
      <label class="kf${e.vloga ? ' err' : ''}"><span><b>Vloga</b>${obv(e.vloga)}</span><select id="kVl" onchange="komD().vloga=this.value;if(this.value)komPopr(this,'vloga')"><option value="">Izberi vlogo</option>${V.map(v => `<option ${v === D.vloga ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`
    : `<div class="kos"><div><b>${esc(D.ime)}</b><span class="${jeIzvajalec(D) ? 'izv' : ''}">${esc(D.vloga)}</span></div><button class="kbt" onclick="komD().uredi=true;komOsvezi()">Zamenjaj</button></div>`)
    + `<label class="kf${e.t ? ' err' : ''}"><span><b>Komentar</b>${e.t ? obv(e.t) : ''}</span><textarea id="kTxt" rows="1" placeholder="Kaj je narejeno ali še manjka?" oninput="komD().t=this.value;if(this.value.trim())komPopr(this,'t');this.style.height='auto';this.style.height=this.scrollHeight+'px'">${esc(D.t)}</textarea></label>
    ${D.foto.length ? `<div class="kmf osn">${D.foto.map((f, j) => `<img data-kimg="${esc(f.a)}" alt="Slika v osnutku komentarja" onclick="S.fotoKom=true;viewPhoto(${j})">`).join('')}</div>` : ''}
    <div class="kog">${canCam() ? `<button class="kbt" onclick="komSlikaj()">${KOM_CAM}Dodaj sliko</button>` : `<label class="kbt">${KOM_CAM}Dodaj sliko<input type="file" accept="image/*" capture="environment" onchange="komGalerija(this)"></label>`}
      <label class="kbt">Iz galerije<input type="file" accept="image/*" multiple onchange="komGalerija(this)"></label>
      <button class="btn pri" onclick="komOddaj()">Oddaj</button></div>`;
}
/* izpolnjeno polje: opozorilo takoj izgine */
function komPopr(el, k) { delete komD().err[k]; const f = el.closest('.kf'); if (!f.classList.contains('err')) return; f.classList.remove('err'); const o = f.querySelector('.kob'); if (o) o.remove(); }
/* sličice in fotografije komentarjev iz shrambe */
async function komSlike() {
  for (const el of document.querySelectorAll('img[data-kimg]:not([src])')) { const s = await imgGet(el.dataset.kimg); if (s && el.isConnected) el.src = s; }
}
function komOsvezi() { const el = $('#komO'); if (!el) return; el.innerHTML = komObrazec(); const t = $('#kTxt'); if (t && t.value) t.style.height = t.scrollHeight + 'px'; komSlike(); }
async function komSlikaj() { S.fotoKom = true; try { await camFlow(); } finally { S.fotoKom = false; komOsvezi(); } }
async function komGalerija(inp) { S.fotoKom = true; try { await onPhoto(inp); } finally { S.fotoKom = false; komOsvezi(); } }
async function komFoto(kid, i) {
  const k = komList(S.nap).find(x => x.id === kid); if (!k) return;
  const src = await imgGet(k.foto[i].a), ov = $('#ov'); if (!src) return toast('Fotografije ni na tej napravi.');
  ov.innerHTML = `<div class="top"><button onclick="closeOv()">✕ Zapri</button><span>${esc(k.avtor)}, ${i + 1}/${k.foto.length}</span><span></span></div><div class="cv"><img src="${src}" style="max-width:100%;max-height:100%"></div>`;
  ov.style.display = 'flex'; slikaZoom(ov.querySelector('.cv img'));
}

/* oddaja: vrne true, če je komentar oddan */
async function komOddaj() {
  const N = S.nap, r = R(), D = komD(); if (!N || D.oddaja) return false;
  const e = {};
  if (!imePriimek(D.ime)) e.ime = String(D.ime).trim() ? 'vpiši ime in priimek' : 'obvezno';
  if (!D.vloga) e.vloga = 'obvezno';
  if (!D.t.trim() && !D.foto.length) e.t = 'vpiši komentar ali dodaj sliko';
  D.err = e;
  if (Object.keys(e).length) {
    if (e.ime || e.vloga) D.uredi = true;
    komOsvezi(); const f = $(e.ime ? '#kIme' : e.vloga ? '#kVl' : '#kTxt'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); }
    toast(e.ime ? 'Vpiši ime in priimek osebe, ki podaja komentar.' : e.vloga ? 'Izberi vlogo.' : 'Vpiši komentar ali dodaj sliko.', 3500);
    return false;
  }
  D.oddaja = true;
  const ime = D.ime.trim().replace(/\s+/g, ' '), k = { id: uid(), t: D.t.trim(), d: nowStr(), ms: Date.now(), avtor: ime, vloga: D.vloga, foto: D.foto };
  if (ime === CFG.user && CFG.ust) k.ust = CFG.ust;
  if (jeZakljucen(r)) k.po = r.id;
  komZapomni({ ime, vloga: D.vloga });
  N.komentarji = komList(N).concat(k); zabSp(N, ime, 'kom');
  /* obstoječe opravilo: shrani takoj (tudi v zaključenem seznamu); drugo urejanje ostane neshranjeno */
  const n = !S.napNew && r.opombe.find(x => x.id === N.id);
  if (n) {
    n.komentarji = komList(n).concat(clone(k)); n.sp = clone(N.sp);
    if (!await savePreg(true)) { [n, N].forEach(x => { x.komentarji = komList(x).filter(q => q.id !== k.id); }); D.oddaja = false; return false; }   /* besedilo in slike ostanejo v obrazcu */
    S.nap0 = JSON.stringify(Object.assign(JSON.parse(S.nap0), { komentarji: n.komentarji, sp: n.sp }));
    await komPrenesi(S.proj, r.id);
  }
  S.komD = null; osnZdaj();
  if ($('#napKom')) { $('#napKom').innerHTML = komHtml(N); komSlike(); }
  if ($('#napSp')) $('#napSp').textContent = spTxt(N);
  toast(n ? 'Komentar oddan.' : 'Komentar se shrani skupaj z opravilom.', 2200);
  return true;
}
/* pred zapiranjem ali shranjevanjem: neoddan komentar. false = ostani na opravilu */
async function komDokoncaj() {
  if (!komOsnutek()) return true;
  const a = await choose('Komentar še ni oddan.', ['Oddaj komentar', 'Zavrzi komentar']);
  if (a === 0) return komOddaj();
  if (a === 1) { for (const f of S.komD.foto) { await imgDel(f.a); if (f.o !== f.a) await imgDel(f.o); } S.komD = null; return true; }
  return false;
}

/* ---------------- združevanje: komentarji obeh strani se ohranijo */
function komUnija(A, B) {
  const m = new Map(); (A || []).concat(B || []).forEach(k => { if (!m.has(k.id)) m.set(k.id, clone(k)); });
  return [...m.values()].sort((a, b) => (a.d || '') < (b.d || '') ? -1 : (a.d || '') > (b.d || '') ? 1 : (a.ms || 0) - (b.ms || 0) || (a.id < b.id ? -1 : 1));
}
const spNovejsi = (a, b) => (a && a.ms || 0) >= (b && b.ms || 0) ? a : b;
function dopolniKom(n, vir) {
  const U = komUnija(n.komentarji, vir.komentarji); if (U.length === komList(n).length) return false;
  n.komentarji = U; const s = spNovejsi(n.sp, vir.sp); if (s) n.sp = clone(s);
  return true;
}
/* komentar, oddan v prejšnji (zaključeni) fazi, se pokaže tudi pri istem opravilu v kasnejši odprti fazi */
async function komPrenesi(P, brez) {
  const all = (await pregledi(P.id)).sort((a, b) => fazaIx(a, P) - fazaIx(b, P)); let c = 0;
  for (const r of all) {
    const src = r.izvor && all.find(x => x.id === r.izvor); if (!src || jeZakljucen(r) || r.id === brez) continue;
    let ch = false;
    for (const n of r.opombe) { const o = n.izvor && src.opombe.find(x => x.id === n.izvor); if (o && dopolniKom(n, o)) ch = true; }
    if (ch) { r.dirty = true; await DB.put('preg', r.id, r); c++; }
  }
  return c;
}

/* ---------------- zapisnik PDF: »Komentarji k QAC1« – levo oseba, na sredini besedilo, desno slika */
async function pdfKomentarji(D, r, n) {
  const L = komList(n); if (!L.length) return;
  const W = PG.W - 2 * PG.M, c1 = W * 0.23, c3 = W * 0.24, gap = 24, x2 = PG.M + c1 + gap, w2 = W - c1 - c3 - 2 * gap, x3 = PG.M + W - c3;
  const line = () => { D.g.fillStyle = '#cfcfcf'; D.g.fillRect(PG.M, D.y, W, 1); };
  D.need(150); D.y += 8;
  const fh = D.font(10, true); D.g.fillStyle = '#222'; D.g.fillText('Komentarji k ' + n.oznaka, PG.M, D.y); D.y += fh * 1.7;
  for (let i = 0; i < L.length; i++) {
    const k = L[i], slike = [];
    for (const f of (k.foto || [])) { const s = await imgGet(f.a); if (s) { const im = await loadImage(s); slike.push(im.naturalWidth === im.naturalHeight ? s : sqCrop(im, im.naturalWidth, im.naturalHeight).toDataURL('image/jpeg', 0.88)); } }
    const levo = [], add = (t, b, c) => { const fs = D.font(b ? 9.5 : 8.5, b); D.wrap(t, c1).forEach(l => levo.push([l, b, c, fs])); };
    add(k.avtor || 'Neznan avtor', true, '#222'); if (k.vloga) add(k.vloga, false, '#222'); if (k.ust) add(k.ust, false, '#222'); add(komCas(k.d), false, '#777');
    const ft = D.font(9.5), bes = k.t ? D.wrap(k.t, w2) : [], po = komPo(k, r), lt = ft * 1.35, capH = 30;
    const hl = levo.reduce((a, l) => a + l[3] * 1.35, 0), ht = bes.length * lt + (po ? lt + 4 : 0), h = Math.max(hl, Math.min(ht, PG.H * 0.55), slike.length ? c3 + capH : 0) + 22;
    if (D.need(h)) { D.font(8.5, true); D.g.fillStyle = '#222'; D.g.fillText(`Komentarji k ${n.oznaka} – nadaljevanje`, PG.M, D.y); D.y += 30; }
    line(); const y0 = D.y + 12, str = D.pages.length;
    let y = y0; levo.forEach(([t, b, c, fs]) => { D.font(b ? 9.5 : 8.5, b); D.g.fillStyle = c; D.g.fillText(t, PG.M, y); y += fs * 1.35; });
    const cap = (j, x, yy) => { D.font(8); D.g.fillStyle = '#777'; D.g.fillText(`Komentar ${i + 1}, fotografija ${j + 1}`, x, yy); };
    if (slike.length) { D.overlay(slike[0], x3, y0, c3, c3); cap(0, x3, y0 + c3 + 6); }
    D.y = y0; bes.forEach(l => { D.need(lt); D.font(9.5); D.g.fillStyle = '#222'; D.g.fillText(l, x2, D.y); D.y += lt; });
    if (po) { D.need(lt); D.y += 4; D.font(8.5, true); D.g.fillStyle = '#222'; D.g.fillText('Dodano po zaključku zapisnika', x2, D.y); D.y += lt; }
    D.y = D.pages.length > str ? D.y + 10 : Math.max(D.y, y0 + h - 22) + 10;
    /* dodatne slike: po štiri v vrsti */
    for (let j = 1; j < slike.length; j += 4) {
      const g4 = 16, w4 = (W - 3 * g4) / 4; D.need(w4 + capH + 10);
      slike.slice(j, j + 4).forEach((s, q) => { const x = PG.M + q * (w4 + g4); D.overlay(s, x, D.y, w4, w4); cap(j + q, x, D.y + w4 + 6); });
      D.y += w4 + capH + 10;
    }
  }
  line(); D.y += 10;
}
/* enako za Word */
async function dxKomentarji(D, r, n) {
  const L = komList(n); if (!L.length) return;
  D.body.push(D.p(D.run('Komentarji k ' + n.oznaka, { b: 1, sz: 10 }), { keep: true, before: 80, after: 60 }));
  const rows = [];
  for (let i = 0; i < L.length; i++) {
    const k = L[i]; let sl = '';
    for (let j = 0; j < (k.foto || []).length; j++) { const s = await imgGet(k.foto[j].a); if (s) sl += D.p(await D.img(s, 3.9, 3.9), { after: 0 }) + D.p(D.run(`Komentar ${i + 1}, fotografija ${j + 1}`, { sz: 8, color: '777777' }), { after: 40 }); }
    rows.push({ cells: [
      D.cell(k.avtor || 'Neznan avtor', { b: 1, sz: 9.5 }) + (k.vloga ? D.cell(k.vloga) : '') + (k.ust ? D.cell(k.ust) : '') + D.cell(komCas(k.d), { color: '777777' }),
      D.cell(k.t || '', { sz: 9.5 }) + (komPo(k, r) ? D.cell('Dodano po zaključku zapisnika', { b: 1 }) : ''), sl] });
  }
  D.table([23, 52, 25], rows, { vtop: 1 });
}
