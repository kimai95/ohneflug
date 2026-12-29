// Lange Wege zum Schiff und zurück: Wer unterwegs eine Nacht braucht, soll sie im Bett verbringen und nicht auf Bahnsteigen.
import STAEDTE from '../daten/staedte.json' with { type: 'json' };
import { faehrtDurchDieNacht } from './filter.mjs';
import { distanzKm, landVon } from './land.mjs';
import { ortszeit, ortszeitNachUtc, datumPlus, minutenZwischen } from './zeit.mjs';

const MIN = 60000;
export const SCHLAF_MIN = 7 * 60; // so lang muss eine Pause sein, damit sich ein Hotel lohnt
const WACH_MIN = 20; // eine Ankunft kurz nach Mitternacht geht noch
const SPIELRAUM_MIN = 90; // und eine Abfahrt ab halb vier auch, lieber als einen Tag früher los
const ANBORD_MIN = 60; // so lange vor der Abfahrt ist man auf dem Schiff
const LANGER_TAG_MIN = 17 * 60; // länger soll niemand am Stück unterwegs sein
const FRUEH = '05:00';
const ABENDS = '22:30';
const WEITER_AB = '06:30';
const IN_DER_STADT_KM = 10;
const VERSUCHE = 2; // Städte, je eine Abfrage

const fahrtenVon = (i) => i.legs.filter((l) => l.mode !== 'WALK');
const [ab, an] = [(l) => Date.parse(l.startTime), (l) => Date.parse(l.endTime)];
const schlaefstDarin = (l) => l.mode === 'NIGHT_RAIL' || (l.mode === 'FERRY' && an(l) - ab(l) >= 5 * 60 * MIN)
  || faehrtDurchDieNacht({ ab: l.startTime, an: l.endTime, von: l.from, nach: l.to, dauerMin: minutenZwischen(l.startTime, l.endTime), modus: l.mode });

/** Nächte, in denen man zwischen 0 und 5 Uhr umsteigt, wartet oder in einem Tageszug sitzt. */
export const nachtsWach = (i) => zaehle(fahrtenVon(i), false);

const gezaehlt = new WeakMap();
/**
 * Wie oft eine Verbindung an die Kräfte geht: Nächte, in denen man zwischen 0 und 5 Uhr umsteigt, wartet oder in einem Tageszug sitzt,
 * und Tage, die zu lang sind. Im Nachtzug, auf dem Schiff und in einer langen Pause über Nacht schläft man.
 */
export function strapazen(i) {
  if (!gezaehlt.has(i)) gezaehlt.set(i, zaehle(fahrtenVon(i)));
  return gezaehlt.get(i);
}
function zaehle(fahrten, mitTagen = true) {
  if (!fahrten.length) return 0;
  const [los, da, tz] = [ab(fahrten[0]), an(fahrten.at(-1)), fahrten[0].from.tz];
  const schlaf = fahrten.flatMap((l, n) => {
    const naechste = fahrten[n + 1];
    return [schlaefstDarin(l) && [ab(l) - (l.mode === 'FERRY' ? ANBORD_MIN * MIN : 0), an(l)], naechste && ab(naechste) - an(l) >= SCHLAF_MIN * MIN && [an(l), ab(naechste)]].filter(Boolean);
  });
  const wachAb = [los, ...schlaf.map(([, b]) => b)];
  let n = mitTagen ? [...schlaf.map(([a]) => a), da].filter((bis, k) => bis - wachAb[k] > LANGER_TAG_MIN * MIN).length : 0;
  for (let tag = ortszeit(fahrten[0].startTime, tz).datum; ; tag = datumPlus(tag, 1)) {
    const von = Math.max(+ortszeitNachUtc(tag, '00:00', tz), los);
    if (von >= da) return n;
    const bis = Math.min(+ortszeitNachUtc(tag, FRUEH, tz), da);
    // Wer bis halb vier schläft oder vor halb zwei ins Bett kommt, hat genug von der Nacht, etwa wenn das Schiff um ein Uhr fährt oder früh anlegt
    const auf = (b) => (b >= bis - SPIELRAUM_MIN * MIN ? bis : b);
    const zu = (a) => (a <= von + SPIELRAUM_MIN * MIN ? von : a);
    const wach = Math.max(0, bis - von) - schlaf.reduce((s, [a, b]) => s + Math.max(0, auf(b) - zu(a)), 0);
    if (wach > (von === los ? SPIELRAUM_MIN : WACH_MIN) * MIN) n += 1;
  }
}

const pausenVon = (i) => { const f = fahrtenVon(i); return f.slice(1).map((l, n) => (ab(l) - an(f[n])) / MIN).filter((m) => m >= SCHLAF_MIN); };
export const brauchtHotel = (i) => pausenVon(i).length > 0;
/** Minuten, die jemand wach unterwegs ist, dazu etwas für jeden Umstieg, jede Nacht im Hotel oder im Nachtzug und die Ankunft am späten Abend. */
export function muehe(i) {
  const fahrten = fahrtenVon(i);
  const pausen = pausenVon(i);
  const nachtzuege = fahrten.filter(schlaefstDarin).map((l) => (an(l) - ab(l)) / MIN);
  const spaet = fahrten.filter((l, n) => !fahrten[n + 1] || ab(fahrten[n + 1]) - an(l) >= SCHLAF_MIN * MIN)
    .reduce((s, l) => { const { zeit } = ortszeit(l.endTime, l.to.tz); return s + (zeit > '21:30' || zeit < FRUEH ? 120 : 0); }, 0);
  const geschlafen = pausen.reduce((s, m) => s + m, 0) + nachtzuege.reduce((s, m) => s + Math.min(m, 480), 0);
  return (an(fahrten.at(-1)) - ab(fahrten[0])) / MIN - geschlafen + 30 * (fahrten.length - 1 - pausen.length) + 120 * (pausen.length + nachtzuege.length) + spaet;
}

const FRUEHER_LOS = 0.3; // eine Stunde früher aufbrechen wiegt so viel wie 18 Minuten Fahrt
/** Der ganze Aufwand für den Weg zum Schiff: die Mühe unterwegs, eine Nacht im Hafenort und wie viel früher man von zu Hause weg muss. */
export function aufwand(i, spaetestens) {
  const fahrten = fahrtenVon(i);
  const da = fahrten.at(-1);
  const amHafen = spaetestens - an(da) >= SCHLAF_MIN * MIN && ortszeit(da.endTime, da.to.tz).datum !== ortszeit(new Date(spaetestens).toISOString(), da.to.tz).datum;
  return muehe(i) + (amHafen ? 120 : 0) + FRUEHER_LOS * (spaetestens - ab(fahrten[0])) / MIN;
}

/**
 * Los geht es am Tag vor dem Schiff. Reicht das nicht, dann so, dass man am Abend davor im Hafenort ist: mit dem Nachtzug oder mit einer Nacht unterwegs.
 * Die Reise mit dem kleinsten Aufwand gewinnt. null: So geht es nicht.
 */
export async function ausgeruht({ von, nach, fruehestens, spaetestens, fahrt, heikel }) {
  const tz = von.tz || 'Europe/Zurich';
  const tag = ortszeit(new Date(spaetestens).toISOString(), tz).datum;
  const suche = async (tageVorher, zeit, ankunft = false) => {
    const um = ortszeitNachUtc(datumPlus(tag, -tageVorher), zeit, tz);
    if (+um < fruehestens) return [];
    return (await fahrt({ von, nach, zeit: um, ...(ankunft ? { ankunft } : {}) })).filter((a) => !strapazen(a) && an(a.legs.at(-1)) <= spaetestens && ab(a.legs[0]) >= fruehestens);
  };
  let gut = await suche(1, '07:00');
  if (!gut.length) gut = [...await suche(1, '22:00', true), ...await suche(2, '07:00')];
  return gut.sort((a, b) => heikel(a) - heikel(b) || aufwand(a, spaetestens) - aufwand(b, spaetestens))[0] ?? null;
}

/** Die letzte grössere Stadt, in der man am ersten Abend rechtzeitig ankommt. */
function hotelstadt(i) {
  const fahrten = fahrtenVon(i);
  const start = ortszeit(fahrten[0].startTime, fahrten[0].from.tz);
  if (start.zeit < FRUEH) return null;
  const l = fahrten.slice(0, -1).findLast((x) => {
    const o = ortszeit(x.endTime, x.to.tz);
    return o.datum === start.datum && o.zeit <= ABENDS && STAEDTE.some((s) => distanzKm(s, x.to) < IN_DER_STADT_KM);
  });
  return l ? { i, ort: { name: l.to.name, lat: l.to.lat, lon: l.to.lon, tz: l.to.tz, land: landVon(l.to) }, tag: start.datum, los: ab(fahrten[0]), bisher: i.legs.slice(0, i.legs.indexOf(l) + 1) } : null;
}

/** Die ruhigste Weiterfahrt am Morgen nach einer Nacht in diesem Ort, oder null. */
export async function amMorgen(ort, tag, { nach, spaetestens = Infinity, fahrt }) {
  const morgen = datumPlus(tag, 1);
  const wert = (w) => an(w.legs.at(-1)) + 30 * MIN * fahrtenVon(w).length;
  const passend = (await fahrt({ von: ort, nach, zeit: ortszeitNachUtc(morgen, WEITER_AB, ort.tz) }))
    .filter((w) => !strapazen(w) && an(w.legs.at(-1)) <= spaetestens && ortszeit(w.legs[0].startTime, ort.tz).datum === morgen);
  return passend.sort((a, b) => wert(a) - wert(b))[0] ?? null;
}

/** Aus Verbindungen durch die Nacht eine mit Hotel machen: am Abend in einer Stadt auf dem Weg aussteigen, am Morgen weiter. */
export async function mitHotel(angebote, wohin) {
  const staedte = angebote.map(hotelstadt).filter(Boolean).sort((a, b) => b.los - a.los);
  const name = (s) => `${s.tag}|${Math.round(s.ort.lat * 5)}|${Math.round(s.ort.lon * 5)}`;
  for (const s of staedte.filter((x, n) => staedte.findIndex((y) => name(y) === name(x)) === n).slice(0, VERSUCHE)) {
    const weiter = await amMorgen(s.ort, s.tag, wohin);
    if (weiter) return { ...s.i, legs: [...s.bisher, ...weiter.legs] };
  }
  return null;
}
