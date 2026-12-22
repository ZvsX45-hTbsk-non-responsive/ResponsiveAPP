'use strict';
/* ================================================================ prosojen stekleni meni: spustni seznami (select) in meniji z dejanji */
const STK = { x: 0, y: 0, ms: 0, zapri: null };   /* zadnji dotik: tam se odpre meni z dejanji */
addEventListener('pointerdown', e => { STK.x = e.clientX; STK.y = e.clientY; STK.ms = Date.now(); }, true);

/* na dotik se select nikoli ne fokusira: iPhone bi ob fokusu odprl še svoj sistemski seznam */
const naDotik = () => matchMedia('(pointer:coarse)').matches;

/* vec: Set izbranih indeksov – dotik označi ali odznači, meni ostane odprt do dotika zunaj njega (indeks 0 = »Vse«).
   L: [{ t, rdec }]; izb: indeks izbrane (kljukica) ali -1; r: okvir, ob katerem se odpre. Vrne indeks ali null. */
function stekloMeni(L, izb, r, naslov, vec) {
  if (STK.zapri) STK.zapri(null);
  return new Promise(res => {
    const gl = document.createElement('div'), prej = document.activeElement; gl.className = 'gl';
    gl.innerHTML = `<div class="gm${izb == null ? ' dej' : ''}"><b class="g1"></b><b class="g3"></b><div class="gi" role="${izb == null ? 'menu' : 'listbox'}"${vec ? ' aria-multiselectable="true"' : ''} tabindex="-1"${naslov ? ` aria-label="${esc(naslov)}"` : ''}>${naslov ? `<p>${esc(naslov)}</p>` : ''}<i class="gp"></i>${
      L.map((o, i) => `${o.g && (!i || L[i - 1].g !== o.g) ? `<p class="sk">${esc(o.g)}</p>` : ''}<div data-g="${i}" role="${izb == null ? 'menuitem' : 'option'}"${izb == null ? '' : ` aria-selected="${vec ? vec.has(i) : i === izb}"`}${o.rdec ? ' class="rd"' : ''}><span>${esc(o.t)}</span></div>`).join('')}</div></div>`;
    document.body.appendChild(gl);
    const gm = gl.firstChild, gi = gm.querySelector('.gi'), gp = gm.querySelector('.gp'), V = [...gi.querySelectorAll('[data-g]')];
    /* lega: pod okvirjem, če ni prostora nad njim; vedno cela na zaslonu (tudi ob odprti tipkovnici) */
    const cs = getComputedStyle(gl), rob = k => parseFloat(cs.getPropertyValue('padding-' + k)) || 0;   /* izrez in spodnja črta iPhona */
    const vv = window.visualViewport, y0 = Math.max(vv ? vv.offsetTop : 0, rob('top')) + 8, y1 = Math.min(vv ? vv.offsetTop + vv.height : innerHeight, innerHeight - rob('bottom')) - 8, W = document.documentElement.clientWidth;
    gm.style.minWidth = Math.min(W - 16, Math.max(r.width, 210)) + 'px';
    const dol = y1 - r.bottom - 6, gor = r.top - 6 - y0, h0 = gm.offsetHeight, pod = h0 <= dol || dol >= gor, h = Math.min(h0, Math.max(140, pod ? dol : gor));
    gm.style.maxHeight = h + 'px'; const w = gm.offsetWidth, desno = r.width < 60 && r.left > W / 2;
    gm.style.left = Math.max(8, Math.min(desno ? r.right - w : r.left, W - w - 8)) + 'px';
    gm.style.top = Math.max(y0, Math.min(pod ? r.bottom + 6 : r.top - 6 - h, y1 - h)) + 'px';
    let n = -1; const na = (i, vidna) => { n = i; const el = V[i]; gp.style.display = el ? '' : 'none'; if (!el) return; gp.style.top = el.offsetTop + 'px'; gp.style.height = el.offsetHeight + 'px';
      V.forEach((x, k) => x.classList.toggle('na', k === i)); if (vidna) el.scrollIntoView({ block: 'nearest' }); };
    const konec = v => { if (STK.zapri !== konec) return; STK.zapri = null; document.removeEventListener('keydown', kd, true); gl.classList.add('bye'); 
      if (prej && prej.isConnected && prej !== document.body && !(prej.tagName === 'SELECT' && naDotik())) prej.focus({ preventScroll: true });
      setTimeout(() => { gl.remove(); res(v); }, 120); };   /* dejanje šele po zaprtju, da izris strani ne ustavi prehoda */
    const izberi = i => { if (!vec) return konec(i);
      if (!i) vec.clear(); else { vec.delete(0) ; vec.has(i) ? vec.delete(i) : vec.add(i); } if (!vec.size) vec.add(0);
      V.forEach((x, k) => x.setAttribute('aria-selected', vec.has(k))); na(i); };
    const kd = e => { const k = e.key; e.stopPropagation();
      if (k === 'Escape' || k === 'Tab') { e.preventDefault(); konec(null); }
      else if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); na((n + (k === 'ArrowDown' ? 1 : n < 0 ? 0 : -1) + V.length) % V.length, true); }
      else if (k === 'Home' || k === 'End') { e.preventDefault(); na(k === 'Home' ? 0 : V.length - 1, true); }
      else if (k === 'Enter' || k === ' ') { e.preventDefault(); if (n >= 0) izberi(n); }
      else if (k.length === 1) { const i = V.findIndex((x, j) => j > n && x.textContent.trim().toLowerCase().startsWith(k.toLowerCase())), j = i >= 0 ? i : V.findIndex(x => x.textContent.trim().toLowerCase().startsWith(k.toLowerCase())); if (j >= 0) na(j, true); } };
    STK.zapri = konec; document.addEventListener('keydown', kd, true);
    /* spust prsta po dolgem pritisku ne sme ničesar izbrati: velja le dotik, ki se je začel na meniju */
    let zac = false; gl.addEventListener('pointerdown', () => { zac = true; });
    /* drsi samo seznam v meniju: na robu, pri kratkem seznamu ali z dvema prstoma se stran zadaj ne premakne in ne poveča */
    let ty = 0; gl.addEventListener('touchstart', e => { e.stopPropagation(); ty = e.touches[0].clientY; }, { passive: true });
    gl.addEventListener('touchmove', e => { e.stopPropagation(); const y = e.touches[0].clientY, dy = y - ty, max = gi.scrollHeight - gi.clientHeight; ty = y;
      if (e.cancelable && (e.touches.length > 1 || !gi.contains(e.target) || max < 2 || (dy > 0 && gi.scrollTop <= 0) || (dy < 0 && gi.scrollTop >= max - 1))) e.preventDefault(); }, { passive: false });
    gl.addEventListener('wheel', e => { if (!gi.contains(e.target) || e.ctrlKey) e.preventDefault(); }, { passive: false });
    gl.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; const el = e.target.closest('[data-g]'); if (el && +el.dataset.g !== n) na(+el.dataset.g); });
    gl.addEventListener('click', e => { e.stopPropagation(); if (!zac && e.detail) return; const el = e.target.closest('[data-g]'); if (el) izberi(+el.dataset.g); else if (!e.target.closest('.gm')) konec(null); });
    gl.addEventListener('contextmenu', e => e.preventDefault());
    na(izb == null ? -1 : izb); if (V[izb]) gi.scrollTop = V[izb].offsetTop - gi.clientHeight / 2 + 20;
    gi.focus({ preventScroll: true });
  });
}
/* meni z dejanji ob mestu dotika; brez dotika (tipkovnica) ob elementu s fokusom */
function meni(naslov, dejanja) {
  const a = document.activeElement, svez = Date.now() - STK.ms < 2500, q = !svez && a && a !== document.body ? a.getBoundingClientRect() : null;
  const r = q || (svez ? { left: STK.x, right: STK.x, top: STK.y - 4, bottom: STK.y + 4, width: 0 } : { left: innerWidth / 2 - 110, right: innerWidth / 2 + 110, top: innerHeight / 3, bottom: innerHeight / 3, width: 220 });
  return stekloMeni(dejanja.map(t => ({ t, rdec: /^Izbriši/.test(t) })), null, r, naslov);
}

/* spustni seznami: sistemski select ostane v obrazcu (vrednost, oznaka, fokus), odpre pa se stekleni meni */
async function stekloSelect(s) {
  if (s.disabled) return;
  const i = await stekloMeni([...s.options].map(o => ({ t: o.text, g: o.parentElement.label || '' })), s.selectedIndex, s.getBoundingClientRect());
  if (i == null || i === s.selectedIndex || !s.isConnected) return;
  s.selectedIndex = i; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true }));
}
/* select ne prestreza dotikov (v slogu pointer-events:none), sicer bi iPhone odprl svoj seznam */
document.addEventListener('click', e => {
  const p = e.target.closest && !e.target.closest('.gl') && e.target; if (!p) return;
  const lb = p.closest('label'), za = lb && lb.htmlFor && document.getElementById(lb.htmlFor);   /* tudi napis nad poljem */
  const s = p.tagName === 'SELECT' ? p : za && za.tagName === 'SELECT' ? za : [...(p.closest('label') || p).querySelectorAll(':scope > select')].find(x => p.closest('label') === x.parentElement || (q => e.clientX >= q.left && e.clientX <= q.right && e.clientY >= q.top && e.clientY <= q.bottom)(x.getBoundingClientRect()));
  if (!s) return; e.preventDefault(); e.stopPropagation(); if (naDotik()) { if (document.activeElement) document.activeElement.blur(); } else s.focus({ preventScroll: true }); stekloSelect(s);
}, true);
document.addEventListener('keydown', e => { if (e.target.tagName === 'SELECT' && ['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); stekloSelect(e.target); } }, true);
/* na dotik je vsak select »inert«: niti napis, niti tipka Naprej na tipkovnici, niti koda ga ne more fokusirati, zato iPhone nima kdaj odpreti svojega seznama */
const stekloInert = () => { if (naDotik()) document.querySelectorAll('select:not([inert])').forEach(s => { s.inert = true; s.setAttribute('inert', ''); }); };
new MutationObserver(stekloInert).observe(document.body, { childList: true, subtree: true }); stekloInert();
document.addEventListener('focusin', e => { if (e.target.tagName === 'SELECT' && naDotik()) e.target.blur(); }, true);   /* starejši iOS brez inert */

/* polje v oknu, kjer se izbere več vrednosti hkrati: gumb z naštetimi izbranimi, izbira v steklenem meniju; vrednost = JSON seznam ali '' (vse) */
function vecPolja(d, fields) {
  const B = fields.map((f, i) => f.vec && [f, d.querySelector(`[data-f="${i}"]`)]).filter(Boolean), izb = b => b.value ? JSON.parse(b.value) : null;
  const vse = () => Object.fromEntries(B.map(([f, b]) => [f.key, izb(b)]));
  const osvezi = () => B.forEach(([f, b]) => { const M = f.moz(vse()), v = (izb(b) || []).filter(x => M.some(m => m.v === x)); b.value = v.length ? JSON.stringify(v) : '';
    b.textContent = v.length > 3 ? `Izbranih ${v.length}` : v.length ? v.map(x => v.length > 1 && f.key === 'cona' ? x : M.find(m => m.v === x).t).join(', ') : 'Vse'; });
  B.forEach(([f, b]) => b.onclick = async () => {
    const M = f.moz(vse()), v = izb(b) || [], s = new Set(M.map((m, i) => v.includes(m.v) ? i + 1 : 0).filter(Boolean)); if (!s.size) s.add(0);
    await stekloMeni([{ t: 'Vse' }].concat(M), Math.min(...s), b.getBoundingClientRect(), 'Izbereš jih lahko več.', s); if (!b.isConnected) return;
    b.value = JSON.stringify(M.filter((m, i) => s.has(i + 1)).map(m => m.v)); osvezi();
  });
  osvezi();
}
