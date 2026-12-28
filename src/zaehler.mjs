// Wie viele Abfragen am Tag an den Fahrplandienst gehen. Festgehalten sind nur Zahlen, nicht wer sucht oder was. Gesperrt wird nichts.
import { datumPlus, ortszeit } from './zeit.mjs';

/** Ab rund so vielen Verbindungsabfragen am Tag bittet Transitous um eine Nachricht (https://transitous.org/api/). */
export const RICHTWERT = 720;
export const TAGE = 30; // so lange bleiben die Zahlen
const GEZEIGT = 7;
const VERBINDUNGEN = /\/(plan|one-to-(many|all))\?/; // nur diese Abfragen meint der Richtwert

let ablage = null;
/** ablage: { zaehle(tag, { verbindungen, uebrige }, behalteAb), tage() → [{ tag, verbindungen, uebrige }] nach Tag geordnet } */
export const nimmZaehler = (neu) => { ablage = neu; };
const heute = (jetzt) => ortszeit(new Date(jetzt).toISOString(), 'Europe/Zurich').datum;

/** Zählt eine Abfrage. Geht das Zählen schief, darf die Suche nichts davon merken. */
export function zaehle(url, jetzt = Date.now()) {
  const tag = heute(jetzt); const grosse = VERBINDUNGEN.test(url);
  try { ablage?.zaehle(tag, { verbindungen: Number(grosse), uebrige: Number(!grosse) }, datumPlus(tag, 1 - TAGE)); } catch (e) { console.error('Zähler', e); }
}

/** Die letzten Tage bis heute, auch solche ohne Abfrage, und der Tag mit den meisten Verbindungsabfragen. Vor dem ersten gezählten Tag steht nichts. */
export function abfragen(jetzt = Date.now()) {
  const tag = heute(jetzt); const alle = (ablage?.tage() ?? []).filter((t) => t.tag > datumPlus(tag, -TAGE) && t.tag <= tag);
  const leer = (t) => ({ tag: t, verbindungen: 0, uebrige: 0 });
  const tage = Array.from({ length: GEZEIGT }, (_, i) => datumPlus(tag, i + 1 - GEZEIGT)).filter((t) => t === tag || (alle.length && t >= alle[0].tag)).map((t) => alle.find((a) => a.tag === t) ?? leer(t));
  return { tage, hoechster: alle.reduce((a, b) => (b.verbindungen > a.verbindungen ? b : a), leer(tag)), richtwert: RICHTWERT };
}
