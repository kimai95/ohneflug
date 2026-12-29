// Bahnhofsliste mit den Nummern der Shops. Entsteht mit werkzeuge/bahnhoefe-holen.mjs.
import ROH from '../daten/bahnhoefe.json' with { type: 'json' };
import { distanzKm } from './land.mjs';

export const BAHNHOEFE = ROH;
export const glatt = (t = '') => t.normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/gi, 'l').replace(/ø/gi, 'o').replace(/[đð]/gi, 'd').replace(/þ/gi, 'th').replace(/æ/gi, 'ae').replace(/ß/g, 'ss').toLowerCase().replace(/[.\-–/'’(),]+/g, ' ').replace(/\s+/g, ' ').trim();

const UMKREIS_KM = 1.2;

/** Der Bahnhof bei diesen Koordinaten, für den ein Shop eine eigene Nummer hat. */
export function bahnhofBei(ort, feld) {
  let best = null;
  const worte = new Set(glatt(ort.name).split(' '));
  for (const b of BAHNHOEFE) {
    if (Math.abs(b.y - ort.lat) > 0.02 || Math.abs(b.x - ort.lon) > 0.04) continue;
    if (feld && !b.k[feld]) continue;
    const km = distanzKm({ lat: b.y, lon: b.x }, ort);
    if (km > UMKREIS_KM) continue;
    const gleich = glatt(b.n).split(' ').filter((w) => worte.has(w)).length;
    const punkte = km * 6 - gleich * 1.5 - b.g * 0.1;
    if (!best || punkte < best.punkte) best = { b, punkte };
  }
  return best?.b ?? null;
}

/** Der wichtigste Bahnhof in der Nähe, um den Stadtnamen zu finden. */
export function hauptbahnhofBei(ort) {
  let best = null;
  for (const b of BAHNHOEFE) {
    if (Math.abs(b.y - ort.lat) > 0.02 || Math.abs(b.x - ort.lon) > 0.04 || (best && b.g <= best.g)) continue;
    if (distanzKm({ lat: b.y, lon: b.x }, ort) <= UMKREIS_KM) best = b;
  }
  return best;
}
