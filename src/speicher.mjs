// Antworten des Fahrplandiensts einen Tag lang behalten: Eine wiederholte Suche braucht keine neue Abfrage.
// Wo sie liegen, bestimmt die Umgebung: auf der Platte (platte.mjs) oder in der Datenbank bei Cloudflare (dienst.mjs).
import { createHash } from 'node:crypto';

export const HALTBAR_MS = 24 * 3600e3;
let ablage = null;
/** ablage: { lies(schluessel) → Daten oder null, schreibe(schluessel, daten) } */
export const nimmSpeicher = (neu) => { ablage = neu; };
const schluessel = (url) => createHash('sha256').update(url).digest('hex').slice(0, 32);

export function lies(url) {
  try { return ablage?.lies(schluessel(url)) ?? null; } catch { return null; } // beschädigt: neu abfragen
}
export function schreibe(url, daten) {
  try { ablage?.schreibe(schluessel(url), daten); } catch { /* ohne Speicher geht es auch */ }
}
