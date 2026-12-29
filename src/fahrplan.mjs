// Zugriff auf Transitous (MOTIS). Bedingungen: https://transitous.org/api/
// Nicht kommerziell, Quellcode offen, Kontakt im User-Agent (ZUGSUCHE_KONTAKT). Ab 720 Abfragen pro Tag bittet der Dienst um Rücksprache.
// Das Tool zählt mit (zaehler.mjs). Eine Grenze gibt es bewusst nur für Besuche ohne Anmeldung (bremse.mjs).
import { lies, schreibe, HALTBAR_MS } from './speicher.mjs';
import { pruefeFilter, istAktiv, bahnarten, OHNE_SCHNELLZUG } from './filter.mjs';
import { ortszeit, ortszeitNachUtc, datumPlus } from './zeit.mjs';
import { zaehle } from './zaehler.mjs';
import { bremse } from './bremse.mjs';

const KEIN_FILTER = pruefeFilter();

const BASIS = process.env.ZUGSUCHE_API || 'https://api.transitous.org/api';
const KONTAKT = process.env.ZUGSUCHE_KONTAKT || '';

export const kopf = { 'User-Agent': KONTAKT ? `ohne-flug/1.0 (${KONTAKT})` : 'zugsuche-prototyp/0.1 (privater Prototyp)' };

// Der Dienst weist gleichzeitige Verbindungsabfragen ab (429). Darum eine nach der anderen, mit Abstand.
const ABSTAND_MS = 350;
let schlange = Promise.resolve();
const warte = (ms) => new Promise((r) => { setTimeout(r, ms); });
function einreihen(arbeit) {
  const lauf = schlange.then(arbeit);
  schlange = lauf.catch(() => {}).then(() => warte(ABSTAND_MS));
  return lauf;
}

async function frage(url, frist = 30000) {
  const holen = () => { zaehle(url); return fetch(url, { headers: kopf, signal: AbortSignal.timeout(frist) }); };
  const antwort = await holen();
  if (antwort.status !== 429) return antwort;
  const sekunden = Math.min(Number(antwort.headers.get('retry-after')) || 2, 10);
  await warte(sekunden * 1000);
  return holen();
}

const cache = new Map();

export class Fahrplanfehler extends Error {}
/** Die Notbremse für Besuche ohne Anmeldung hat gegriffen. */
export class Pause extends Fahrplanfehler {}
/** Muss sofort entscheiden, nicht erst in der Schlange: Sonst bekäme jemand mit der gleichen Abfrage die Absage eines anderen. */
function darfHinaus(url, dringend = false) { const satz = bremse(url, { dringend }); if (satz) throw new Pause(satz); }

// Gleiche Abfragen teilen sich eine Antwort, auch wenn die erste noch unterwegs ist
function hole(pfad, params, haltbarMs, frisch = false) {
  const url = `${BASIS}${pfad}?${new URLSearchParams(params)}`;
  const treffer = cache.get(url + frisch);
  if (treffer && treffer.bis > Date.now()) return treffer.daten;
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  const daten = laden(pfad, url, frisch);
  cache.set(url + frisch, { daten, bis: Date.now() + haltbarMs });
  daten.catch(() => cache.delete(url + frisch));
  return daten;
}

/** Wartet auf die Antwort und macht aus jedem Fehler einen Satz für die Seite. */
async function gelungen(unterwegs) {
  let antwort;
  try { antwort = await unterwegs; } catch { throw new Fahrplanfehler('Der Fahrplandienst antwortet nicht. Versuch es in ein paar Minuten nochmals.'); }
  if (antwort.status === 429) throw new Fahrplanfehler('Der Fahrplandienst ist gerade ausgelastet. Versuch es in einer Minute nochmals.');
  if (antwort.status === 400) throw new Fahrplanfehler('Für dieses Datum hat der Fahrplandienst noch keinen Fahrplan.');
  if (!antwort.ok) throw new Fahrplanfehler(`Der Fahrplandienst meldet einen Fehler (${antwort.status}). Versuch es in ein paar Minuten nochmals.`);
  return antwort;
}

/** Eine grosse Antwort als Datenstrom, damit sie nie ganz im Speicher liegt. */
export async function strom(pfad, params) {
  const url = `${BASIS}${pfad}?${new URLSearchParams(params)}`;
  darfHinaus(url);
  return (await gelungen(einreihen(() => frage(url, 60000)))).body;
}

async function laden(pfad, url, frisch) {
  const alt = pfad.includes('/plan') && !frisch && lies(url);
  if (alt) return alt;
  darfHinaus(url, frisch);
  const antwort = await gelungen(pfad.includes('/plan') ? einreihen(() => frage(url)) : frage(url));
  const daten = await antwort.json();
  if (pfad.includes('/plan') && !frisch) schreibe(url, daten);
  return daten;
}

export const sucheOrte = (text) => hole('/v1/geocode', { text, type: 'STOP', language: 'de' }, 24 * 3600e3);
/** Haltestellen und Ortschaften zusammen. Zwanzig, weil auch Restaurants und Hotels mit diesem Namen kommen. */
export const sucheAlleOrte = (text) => hole('/v1/geocode', { text, language: 'de', numResults: '20' }, 24 * 3600e3);

const ortText = (o) => `${o.lat},${o.lon}`;
export const plan = (params) => hole('/v6/plan', { maxTravelTime: '2880', detailedLegs: 'false', language: 'de', ...params }, HALTBAR_MS).then((d) => d.itineraries ?? []);

/** Zwei Abfragen: normale und grosszügige Umsteigezeit, damit möglichst auch eine sichere Variante dabei ist. */
export async function sucheVerbindungen({ von, nach, zeit, ankunft, bus, gebiet = 'KONTINENT', weit = false, filter = KEIN_FILTER, grob = false, linienbus = false }) {
  const basis = {
    fromPlace: ortText(von), toPlace: ortText(nach), time: zeit.toISOString(), arriveBy: String(Boolean(ankunft)),
    transitModes: MODI(gebiet, bus, filter, linienbus), ...zuFuss(linienbus), numItineraries: '6', searchWindow: '21600', ...(weit ? { maxTravelTime: '4320', searchWindow: '43200' } : {}),
  };
  const abfragen = filterAbfragen(basis, filter, { zeit, ankunft, tz: von.tz, bus });
  // grob: nur schauen, ob es an einem Tag geht. Die kurze Höchstdauer macht die Abfrage schnell und schont den Dienst.
  const alle = await Promise.all((grob ? [{ ...abfragen[0], ...EIN_TAG }] : abfragen).map(plan));
  return alle.flat();
}

const EIN_TAG = { maxTravelTime: '1020', searchWindow: '21600', numItineraries: '6', minTransferTime: '10' };
const STUNDE = 3600e3;
/** Mit Filter sucht das Tool über eine längere Zeit, damit passende Züge nicht hinter schnelleren verschwinden. */
export function filterAbfragen(basis, f, { zeit, ankunft, tz = 'Europe/Zurich', bus = false }) {
  if (!istAktiv(f)) return [basis, { ...basis, minTransferTime: '40', numItineraries: '4' }];
  const mit = { ...basis, numItineraries: '10', searchWindow: '43200' };
  if (f.umstiege !== null) mit.maxTransfers = String(f.umstiege + 1); // die S-Bahn zum Bahnhof zählt der Dienst mit, das Tool nicht
  const ruhig = { ...mit, minTransferTime: String(Math.max(40, f.umsteigezeit)) };
  if (f.umsteigezeit) mit.minTransferTime = String(f.umsteigezeit);
  if (f.nacht !== 'nur') return f.umsteigezeit || f.umstiege === 0 ? [mit] : [mit, ruhig];
  // Nachtzüge fahren meist zwischen 16 und 1 Uhr. Wer bis zu einer Zeit ankommen will, fährt am Abend davor los.
  const o = ortszeit(zeit.toISOString(), tz);
  const abend = new Date(Math.max(+zeit, +ortszeitNachUtc(o.datum, '15:00', tz)));
  const bis = +ortszeitNachUtc(datumPlus(o.datum, 1), '01:00', tz);
  const fenster = (ab) => String(Math.round(Math.max(bis - ab, 6 * STUNDE) / 1000));
  const zeiten = ankunft ? { searchWindow: '50400' } : { searchWindow: fenster(+zeit) };
  const spaet = ankunft ? zeiten : { time: abend.toISOString(), searchWindow: fenster(+abend) };
  return [{ ...mit, ...zeiten }, { ...mit, ...spaet, transitModes: bus ? `${OHNE_SCHNELLZUG},COACH` : OHNE_SCHNELLZUG }];
}

const ZUM_ORT = 'COACH,BUS,FERRY,TRAM,FUNICULAR,AERIAL_LIFT';
/**
 * Ausserhalb des Kontinents fährt oft keine Bahn, dort zählen auch Bus und Inselfähre.
 * linienbus: Der Start oder das Ziel hat vielleicht keinen Bahnhof, dann zählt alles, was dorthin fährt.
 */
const MODI = (gebiet, bus, filter = KEIN_FILTER, linienbus = false) => (gebiet !== 'KONTINENT' ? 'RAIL,COACH,BUS,FERRY,TRAM,SUBWAY'
  : linienbus ? `${bahnarten(filter)},${ZUM_ORT}` : bus ? `${bahnarten(filter)},COACH` : bahnarten(filter));
/** Die Haltestelle liegt selten mitten im Dorf: bis 40 Minuten zu Fuss, sonst sind es beim Dienst 15. */
const FUSSWEG = { maxPreTransitTime: '2400', maxPostTransitTime: '2400' };
const zuFuss = (linienbus) => (linienbus ? FUSSWEG : {});

// In Island fahren die Überlandbusse nur an einzelnen Tagen: Der Weg quer durchs Land braucht zwei Nächte.
// Die Höchstdauer zählt ab dem Start der Suche, darum fünf Tage. Sonst findet, wer am falschen Wochentag startet, gar nichts.
const LANGSAM = { maxTravelTime: '7200', searchWindow: '43200' };

/** Landstrecke vor oder nach einer Fähre. Fehler gelten als «nichts gefunden», damit die übrigen Linien weiterlaufen. */
export const sucheLand = (gebiet, bus, filter) => ({ von, nach, zeit, ankunft = false }) => plan({
  fromPlace: ortText(von), toPlace: ortText(nach), time: zeit.toISOString(), arriveBy: String(ankunft),
  transitModes: MODI(gebiet, bus, filter, von.linienbus || nach.linienbus), ...zuFuss(von.linienbus || nach.linienbus), numItineraries: '3', searchWindow: '14400', minTransferTime: '10', ...(gebiet === 'IS' ? LANGSAM : {}),
}).catch((e) => { if (e instanceof Pause || /ausgelastet/.test(e.message)) throw e; return []; });

/** Teilstrecke für bessere Umstiege: die nächsten Züge ab einer Zeit oder die letzten bis zu einer Zeit. */
export const sucheTeil = ({ von, nach, zeit, ankunft, bus, filter = KEIN_FILTER, linienbus = false }) => plan({
  fromPlace: ortText(von), toPlace: ortText(nach), time: zeit.toISOString(), arriveBy: String(Boolean(ankunft)),
  transitModes: MODI('KONTINENT', bus, filter, linienbus), ...zuFuss(linienbus), numItineraries: '2', searchWindow: '3600',
});

// ---------- Unterwegs: hier zählt die echte Zeit, darum nur ganz kurz behalten ----------

const KURZ_MS = 40e3;
/** Alle Abfahrten der Fernzüge, Regionalzüge und Fernbusse bei einem Punkt, ab einer Zeit eine Stunde lang. Linienbusse nur auf Wunsch, in Städten wären es Hunderte. */
export const abfahrten = ({ lat, lon, zeit, linienbus = false }, haltbarMs = KURZ_MS) => hole('/v5/stoptimes', { center: `${lat},${lon}`, radius: '500', time: zeit.toISOString(), n: '1', window: '3600', mode: 'HIGHSPEED_RAIL,LONG_DISTANCE,NIGHT_RAIL,REGIONAL_FAST_RAIL,REGIONAL_RAIL,SUBURBAN,COACH' + (linienbus ? ',BUS,FERRY' : '') }, haltbarMs, true).then((d) => d.stopTimes ?? []);
/** Der ganze Lauf eines Zuges mit geplanten und echten Zeiten. */
export const zuglauf = (tripId, haltbarMs = KURZ_MS) => hole('/v5/trip', { tripId }, haltbarMs, true).then((d) => d.legs?.[0] ?? null);
/** Verbindungen ab jetzt, mit Verspätungen und ohne ausgefallene Züge. */
export const sucheJetzt = ({ von, nach, zeit, bus, weit = false, linienbus = false }) => hole('/v6/plan', {
  maxTravelTime: '2880', detailedLegs: 'false', language: 'de', fromPlace: ortText(von), toPlace: ortText(nach), time: zeit.toISOString(), arriveBy: 'false',
  transitModes: MODI('KONTINENT', bus, KEIN_FILTER, linienbus), ...zuFuss(linienbus), numItineraries: '5', searchWindow: weit ? '57600' : '18000',
}, KURZ_MS, true).then((d) => d.itineraries ?? []);
