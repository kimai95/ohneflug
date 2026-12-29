// Filter für die Suche: Was der Fahrplandienst kann, geht schon in die Abfrage. Den Rest prüft passt().
import { ortszeit } from './zeit.mjs';

export class Filterfehler extends Error {}

const WERTE = {
  nacht: ['egal', 'nur', 'ohne'],
  umstiege: [null, 0, 1, 2, 3],
  umsteigezeit: [0, 20, 30, 45, 60],
  zuege: ['alle', 'regio'],
  tickets: [null, 1, 2],
};

/** Ergänzt fehlende Angaben und lehnt unbekannte Werte ab. */
export function pruefeFilter(roh) {
  const f = Object.fromEntries(Object.entries(WERTE).map(([feld, werte]) => {
    const wert = roh?.[feld] ?? werte[0];
    if (!werte.includes(wert)) throw new Filterfehler('Diesen Filter kenne ich nicht. Lade die Seite neu.');
    return [feld, wert];
  }));
  if (f.nacht === 'nur' && f.zuege === 'regio') throw new Filterfehler('Nachtzüge sind Fernzüge. Wähl entweder «Nur mit Nachtzug» oder «Nur Regionalzüge».');
  return f;
}

export const istAktiv = (f) => Object.entries(WERTE).some(([feld, werte]) => f[feld] !== werte[0]);

const BAHN = ['HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL', 'REGIONAL_RAIL', 'SUBURBAN', 'SUBWAY'];

/** Verkehrsmittel für die Abfrage auf dem Festland. */
export function bahnarten(f) {
  if (f.zuege === 'regio') return 'REGIONAL_RAIL,SUBURBAN,SUBWAY';
  return f.nacht === 'ohne' ? BAHN.filter((m) => m !== 'NIGHT_RAIL').join() : 'RAIL';
}
// Ohne Schnellzüge bleibt über Nacht nur der Nachtzug: So findet die Abfrage ihn auch, wenn am Tag etwas Schnelleres fährt
export const OHNE_SCHNELLZUG = BAHN.filter((m) => m !== 'HIGHSPEED_RAIL').join();

/**
 * Fährt ein Zug die Nacht durch? Der Fahrplandienst kennzeichnet nur einen Teil der Nachtzüge,
 * die französischen und finnischen etwa nicht.
 */
export function faehrtDurchDieNacht({ ab, an, von, nach, dauerMin, modus }) {
  if (dauerMin < 300 || modus === 'HIGHSPEED_RAIL') return false; // ein ICE über Nacht hat keine Betten
  const [a, b] = [ortszeit(ab, von.tz), ortszeit(an, nach.tz)];
  return b.zeit >= '04:00' && (a.datum < b.datum || a.zeit <= '01:00');
}

/** Passt eine bewertete Verbindung zu den Filtern? */
const AUFENTHALT = new Set(['halt', 'hotel']);
export function passt(f, v) {
  const umstiege = v.umstiege.filter((u) => !AUFENTHALT.has(u.stufe)); // ein gewünschter Unterbruch ist kein Umstieg
  const nacht = v.zuege.some((z) => z.nacht);
  return (f.nacht === 'egal' || (f.nacht === 'nur') === nacht)
    && (f.zuege === 'alle' || !v.zuege.some((z) => z.fern))
    && (f.umstiege === null || umstiege.length <= f.umstiege)
    && umstiege.every((u) => u.minuten >= f.umsteigezeit)
    && (f.tickets === null || (v.ticketzahl ?? v.kaeufe.length) <= f.tickets);
}
