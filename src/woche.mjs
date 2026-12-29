// Von welchem Tag die Zeiten stammen, wenn der Fahrplan für das Reisedatum noch fehlt: vom gleichen Wochentag der spätesten Woche, die vollständig geladen ist.
import { gebietVon } from './land.mjs';
import { ortszeit, ortszeitNachUtc, tageZwischen, datumPlus } from './zeit.mjs';

// Messung vom 26.12.2026: SNCF, Renfe und PKP liefern ihren Fahrplan nur rund vier Wochen voraus,
// die übrigen Bahnen etwa elf Wochen. Danach fehlen Züge, ohne dass der Dienst es meldet.
export const GESICHERT_TAGE = 27;
export const VORAUS_TAGE = 77;
export const KURZ_VORAUS = new Set(['FR', 'ES', 'PL']);
// Hierher führt der Weg oft durch eines dieser drei Länder. Griechenland und die Türkei sind noch kürzer geladen.
const DURCH_KURZE = new Set([...KURZ_VORAUS, 'BE', 'LU', 'GB', 'PT', 'AD', 'MC', 'LT', 'LV', 'EE', 'GR', 'TR']);

/** Gleicher Wochentag innerhalb der gesicherten Zeit. */
export function vergleichstag(datum, heute, gesichert = GESICHERT_TAGE) {
  const zuViel = tageZwischen(heute, datum) - gesichert;
  return zuViel <= 0 ? datum : datumPlus(datum, -7 * Math.ceil(zuViel / 7));
}

/** Ist der Fahrplan in diesem Land elf Wochen voraus vollständig? Auf den Inseln und in Island ist das nicht gemessen. */
export const langeVoraus = (o) => Boolean(o.land) && !DURCH_KURZE.has(o.land) && gebietVon(o) === 'KONTINENT';

const abstand = new Map();
/** So viele Millisekunden liegt die gleiche Ortszeit einige Tage später. Über die Sommerzeit hinweg ist es eine Stunde mehr oder weniger. */
function spaeterUm(iso, tz, tage) {
  const tag = iso.slice(0, 10);
  const key = `${tz}|${tag}|${tage}`;
  if (!abstand.has(key)) {
    if (abstand.size > 500) abstand.clear();
    abstand.set(key, +ortszeitNachUtc(datumPlus(tag, tage), '12:00', tz) - +ortszeitNachUtc(tag, '12:00', tz));
  }
  return abstand.get(key);
}
const AM_HALT = ['arrival', 'departure', 'scheduledArrival', 'scheduledDeparture'];
function verschoben(objekt, felder, tz, tage) {
  const neu = { ...objekt };
  for (const f of felder) if (typeof neu[f] === 'string') neu[f] = new Date(Date.parse(neu[f]) + spaeterUm(neu[f], tz || 'Europe/Zurich', tage)).toISOString();
  return neu;
}
/** Eine Verbindung aus einer früheren Woche auf den gesuchten Tag legen. zurueck merkt sich, wie viele Tage dazwischen liegen. */
export function verschiebe(verbindung, tage) {
  return {
    ...verbindung,
    legs: verbindung.legs.map((l) => ({
      ...verschoben(verschoben(l, ['startTime', 'scheduledStartTime'], l.from.tz, tage), ['endTime', 'scheduledEndTime'], l.to.tz, tage),
      from: verschoben(l.from, AM_HALT, l.from.tz, tage), to: verschoben(l.to, AM_HALT, l.to.tz, tage),
      ...(l.intermediateStops ? { intermediateStops: l.intermediateStops.map((s) => verschoben(s, AM_HALT, s.tz ?? l.from.tz, tage)) } : {}),
      zurueck: (l.zurueck ?? 0) + tage,
    })),
  };
}

/**
 * Fragt ein Teilstück in der spätesten Woche ab, für die der Fahrplan dort geladen ist, und legt die Antwort auf den gesuchten Tag.
 * Eine zufällige Baustelle in einer früheren Woche verfälscht so möglichst wenig. Findet sich nichts, hilft die gesicherte Zeit.
 */
export const inWoche = (heute, frage) => async (f) => {
  const [von, nach] = [f.von, f.nach];
  const tz = (f.ankunft ? nach.tz : von.tz) || von.tz || nach.tz || 'Europe/Zurich';
  const o = ortszeit(f.zeit.toISOString(), tz);
  let zuletzt = null;
  for (const grenze of langeVoraus(von) && langeVoraus(nach) ? [VORAUS_TAGE, GESICHERT_TAGE] : [GESICHERT_TAGE]) {
    const tage = tageZwischen(vergleichstag(o.datum, heute, grenze), o.datum);
    if (tage === zuletzt) continue;
    zuletzt = tage;
    const r = await frage(tage ? { ...f, zeit: ortszeitNachUtc(datumPlus(o.datum, -tage), o.zeit, tz) } : f);
    if (r.length) return tage ? r.map((i) => verschiebe(i, tage)) : r;
  }
  return [];
};
