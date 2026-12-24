/* Zahteve, ki jih je uporabnik prebral s svojim AI; ostanejo v njegovem brskalniku. */
import { izBralnika } from './jedro.js';

const kljuc = akt => 'oppn-lastno-' + akt;
export function beriLastno(akt) { try { const t = localStorage.getItem(kljuc(akt)); return t ? { vrsta: 'oppn-bralnik', ...izBralnika(t) } : null; } catch { return null; } }
export function pisiLastno(akt, d) { try { if (d) localStorage.setItem(kljuc(akt), JSON.stringify(d)); else localStorage.removeItem(kljuc(akt)); return true; } catch { return false; } }
