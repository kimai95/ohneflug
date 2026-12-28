// Notbremse für alle, die ohne Anmeldung suchen: So kann niemand den Fahrplandienst überlasten, auch kein Programm mit vielen Anschlüssen.
// Sie greift erst, wenn wirklich eine Abfrage hinausginge. Was schon gespeichert ist, kommt immer. Betreiber und Eingeladene kennen keine Grenze.
// Ein selbst eingerichtetes Konto ändert daran nichts, sonst liesse sich die Bremse damit umgehen.
import { AsyncLocalStorage } from 'node:async_hooks';
import { besuchHeute, istVerbindung, zaehleBesuch } from './zaehler.mjs';
import { ortszeit } from './zeit.mjs';

const STUNDE = 3600e3;
const FAKTOR = 5; // Zeiten und Orte sind leichte Abfragen, die Transitous nicht zum Richtwert zählt. Davon gehen fünfmal so viele.
const KONTEN_JE_STUNDE = 5; // neue Konten von einem Anschluss
const besuche = new AsyncLocalStorage();
let grenzen = { tag: 600, stunde: 100 };
let stundeJetzt = 0;
const netze = new Map(); // je Anschluss die Abfragen und neuen Konten dieser Stunde, nur im Arbeitsspeicher
const bisherVon = (netz) => netze.get(netz) ?? { verbindungen: 0, uebrige: 0, konten: 0 };

const zahl = (wert, sonst) => (/^\d+$/.test(wert ?? '') ? Number(wert) : sonst);
/** tag: Verbindungsabfragen aller Besuche zusammen an einem Tag, stunde: von einem Anschluss in einer Stunde (BESUCH_TAG und BESUCH_STUNDE in wrangler.json). */
export const nimmGrenzen = ({ tag, stunde } = {}) => { grenzen = { tag: zahl(tag, 600), stunde: zahl(stunde, 100) }; };
export const grenzeTag = () => grenzen.tag;

/** Was in tun() geschieht, geht auf Rechnung dieses Anschlusses. */
export const alsBesuch = (netz, tun) => besuche.run({ netz, satz: null }, tun);
/** Der Satz, mit dem diese Suche gebremst wurde, oder null. Ein Teil der Suche fängt Fehler ab, das Ergebnis wäre sonst still unvollständig. */
export const gebremst = () => besuche.getStore()?.satz ?? null;

/** Vergisst die Anschlüsse der letzten Stunde. */
export function vergiss(jetzt = Date.now()) {
  const stunde = Math.floor(jetzt / STUNDE);
  if (stunde !== stundeJetzt) { netze.clear(); stundeJetzt = stunde; }
}

/** Darf von diesem Anschluss in dieser Stunde noch ein Konto dazukommen? Wenn ja, ist es gezählt. */
export function neuesKonto(netz, jetzt = Date.now()) {
  vergiss(jetzt);
  const bisher = bisherVon(netz);
  if (bisher.konten >= KONTEN_JE_STUNDE) return false;
  netze.set(netz, { ...bisher, konten: bisher.konten + 1 });
  return true;
}

/** Vor jeder Abfrage: null, wenn sie hinausdarf, sonst der Satz für die Seite. dringend: Plan B am Reisetag, dafür bleibt das letzte Sechstel frei. */
export function bremse(url, { dringend = false, jetzt = Date.now() } = {}) {
  const besuch = besuche.getStore();
  if (!besuch) return null;
  vergiss(jetzt);
  const art = istVerbindung(url) ? 'verbindungen' : 'uebrige';
  const mal = art === 'verbindungen' ? 1 : FAKTOR;
  const amTag = art === 'verbindungen' && !dringend ? grenzen.tag - Math.floor(grenzen.tag / 6) : grenzen.tag * mal;
  const bisher = bisherVon(besuch.netz);
  if (besuchHeute(jetzt)[art] >= amTag) besuch.satz = 'Heute wurde hier schon sehr viel gesucht. Damit der Fahrplandienst nicht überlastet wird, geht es erst morgen weiter.';
  else if (bisher[art] >= grenzen.stunde * mal) besuch.satz = `Von deinem Anschluss kamen in dieser Stunde sehr viele Suchen. Ab ${ortszeit(new Date((stundeJetzt + 1) * STUNDE).toISOString(), 'Europe/Zurich').zeit} geht es weiter.`;
  else {
    netze.set(besuch.netz, { ...bisher, [art]: bisher[art] + 1 });
    zaehleBesuch(art, jetzt);
    return null;
  }
  return besuch.satz;
}
