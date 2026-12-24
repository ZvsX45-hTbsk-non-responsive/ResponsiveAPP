/* Razčlenitev vnosa: »1728 100/2«, »1728-100/2«, »Bežigrad 100/2«, »k.o. 2636 Bežigrad, parc. št. 100/2« */
const ST = /^\*?\d{1,5}(?:\/\d{1,5})?$/;

export const jeStevilkaParcele = s => ST.test(s);

export function razcleni(vnos) {
  let s = String(vnos || '').trim()
    .replace(/\s*\/\s*/g, '/')
    .replace(/(^|[\s,;])k\.?\s*o\.?(?=[\s\d:]|$)/gi, ' ')
    .replace(/(^|[\s,;])parc(?:ela|\.)?(?=[\s\d:*]|$)/gi, ' ')
    .replace(/(^|\s)(?:št\.?|številka)(?=[\s\d:*]|$)/gi, ' ')
    .replace(/[,;:]/g, ' ')
    .replace(/^(\s*\d{1,4})\s*-\s*(?=\*?\d)/, '$1 ')
    .replace(/\s+/g, ' ').trim();
  if (!s) return { napaka: 'Vpiši katastrsko občino in številko parcele.' };
  const d = s.split(' ');
  const st = d.pop();
  if (!jeStevilkaParcele(st)) return { napaka: 'Na koncu manjka številka parcele, na primer 100/2.' };
  if (!d.length) return { napaka: 'Dodaj še katastrsko občino, na primer 2636 ' + st + '.' };
  const sifra = /^\d{1,4}$/.test(d[0]) ? +d.shift() : null;
  const ime = d.filter(x => x !== '-').join(' ');
  if (/\d/.test(ime)) return { napaka: 'Vnosa ne razumem. Primer: 2636 100/2.' };
  /* ob šifri ime ni potrebno; šifra je enolična */
  return sifra !== null ? { ko: sifra, st } : { imeKo: ime, st };
}
