// Wie viele Abfragen am Tag an den Fahrplandienst gehen. Festgehalten sind nur Zahlen, nicht wer sucht oder was.
// Der Zähler selbst sperrt nichts. Die Notbremse für Besuche ohne Anmeldung liest hier, wie viel heute schon war (bremse.mjs).
import { datumPlus, ortszeit } from './zeit.mjs';

/** Ab rund so vielen Verbindungsabfragen am Tag bittet Transitous um eine Nachricht (https://transitous.org/api/). */
export const RICHTWERT = 720;
export const TAGE = 30; // so lange bleiben die Zahlen
const GEZEIGT = 7;
/** Nur diese Abfragen meint der Richtwert, alle anderen holen Zeiten und Orte. */
export const istVerbindung = (url) => /\/(plan|one-to-(many|all))\?/.test(url);

const LEER = { verbindungen: 0, uebrige: 0, besuch: 0, besuchUebrige: 0 };
let ablage = null;
/** ablage: { zaehle(tag, werte wie LEER, behalteAb), tage() → [{ tag, …LEER }] nach Tag geordnet } */
export const nimmZaehler = (neu) => { ablage = neu; };
const heute = (jetzt) => ortszeit(new Date(jetzt).toISOString(), 'Europe/Zurich').datum;

/** Geht das Zählen schief, darf die Suche nichts davon merken. */
function dazu(werte, jetzt) {
  const tag = heute(jetzt);
  try { ablage?.zaehle(tag, { ...LEER, ...werte }, datumPlus(tag, 1 - TAGE)); } catch (e) { console.error('Zähler', e); }
}
/** Zählt eine Abfrage, die hinausgeht. */
export const zaehle = (url, jetzt = Date.now()) => dazu(istVerbindung(url) ? { verbindungen: 1 } : { uebrige: 1 }, jetzt);
/** Zählt, was davon auf Besuche ohne Anmeldung geht. */
export const zaehleBesuch = (art, jetzt = Date.now()) => dazu(art === 'verbindungen' ? { besuch: 1 } : { besuchUebrige: 1 }, jetzt);
export function besuchHeute(jetzt = Date.now()) {
  let t; try { t = ablage?.tage().find((x) => x.tag === heute(jetzt)); } catch (e) { console.error('Zähler', e); }
  return { verbindungen: t?.besuch ?? 0, uebrige: t?.besuchUebrige ?? 0 };
}

/** Die letzten Tage bis heute, auch solche ohne Abfrage, und der Tag mit den meisten Verbindungsabfragen. Vor dem ersten gezählten Tag steht nichts. */
export function abfragen(jetzt = Date.now()) {
  const tag = heute(jetzt); const alle = (ablage?.tage() ?? []).filter((t) => t.tag > datumPlus(tag, -TAGE) && t.tag <= tag);
  const leer = (t) => ({ tag: t, ...LEER });
  const tage = Array.from({ length: GEZEIGT }, (_, i) => datumPlus(tag, i + 1 - GEZEIGT)).filter((t) => t === tag || (alle.length && t >= alle[0].tag)).map((t) => alle.find((a) => a.tag === t) ?? leer(t));
  return { tage, hoechster: alle.reduce((a, b) => (b.verbindungen > a.verbindungen ? b : a), leer(tag)), richtwert: RICHTWERT };
}
