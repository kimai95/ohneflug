// Ortsvorschläge: eigene Städteliste, Fährhäfen und Inseln, dann die Bahnhofsliste. Ist noch unklar, was gemeint ist,
// kommen vom Fahrplandienst die Ortschaften dazu, auch jene ohne Bahnhof.
import STAEDTELISTE from '../daten/staedte.json' with { type: 'json' };
import WEITERE_ORTE from '../daten/weitere-orte.json' with { type: 'json' };
import { sucheAlleOrte } from './fahrplan.mjs';
import { bahnhofName } from './empfehlung.mjs';
import { LANDNAMEN, distanzKm } from './land.mjs';
import { BAHNHOEFE, glatt } from './bahnhoefe.mjs';
import { HAFENORTE } from './faehren.mjs';

const STAEDTE = STAEDTELISTE;
// Beliebte Ziele ohne Bahnhof in der Liste, erreichbar mit Bus oder Schiff
const WEITERE = WEITERE_ORTE
  .map(([name, l, synonyme, y, x, tz, wie]) => ({ art: 'stadt', name, zusatz: LANDNAMEN[l], namen: [name, ...synonyme], linienbus: wie === 'bus', b: { l, y, x, tz } }));
const BAHN = /HIGHSPEED_RAIL|LONG_DISTANCE|NIGHT_RAIL|REGIONAL_RAIL|SUBURBAN/;
const MAX = 8;

// Je Stadt der wichtigste Bahnhof, dazu jeder Bahnhof einzeln
const index = [];
{
  const jeStadt = new Map();
  for (const b of BAHNHOEFE) {
    if (b.stadt) {
      const id = `${b.l}|${b.stadt.n}`;
      const alt = jeStadt.get(id);
      if (!alt || b.g > alt.g) jeStadt.set(id, b);
    }
    index.push({ art: 'bahnhof', name: b.n, zusatz: `Bahnhof, ${LANDNAMEN[b.l]}`, namen: [b.n, ...b.s].map(glatt), g: b.g, b });
  }
  for (const b of jeStadt.values()) {
    const name = b.stadt.de || b.stadt.n;
    index.push({ art: 'stadt', name, zusatz: `${b.n}, ${LANDNAMEN[b.l]}`, namen: b.stadt.s.map(glatt), g: b.g + 6, b });
  }
}

const alsOrt = (e) => ({ art: e.art, name: e.name, zusatz: e.zusatz, land: e.b.l, lat: e.b.y, lon: e.b.x, tz: e.b.tz, ...(e.linienbus ? { linienbus: true } : {}) });

function passend(eintraege, q) {
  return eintraege
    .map((e) => ({ e, genau: e.namen.includes(q), wort: e.namen.some((n) => n.startsWith(q)) }))
    .filter((t) => t.genau || t.wort)
    .sort((a, b) => b.genau - a.genau || b.e.g - a.e.g || a.e.name.length - b.e.name.length)
    .map((t) => t.e);
}

export function staedteZu(text) {
  const q = glatt(text);
  if (!q) return [];
  const eigene = STAEDTE.map((s) => ({
    art: 'stadt', name: s.name, zusatz: `${bahnhofName(s.bahnhof)}, ${LANDNAMEN[s.land]}`, namen: [s.name, ...s.synonyme].map(glatt), g: 30,
    b: { l: s.land, y: s.lat, x: s.lon, tz: s.tz },
  }));
  return passend([...eigene, ...[...WEITERE, ...HAFENORTE].map((h) => ({ ...h, namen: h.namen.map(glatt), g: 12 }))], q).map(alsOrt);
}

// Ortschaften aus OpenStreetMap, ohne Quartiere, Restaurants und Hotels mit dem gleichen Namen
const ORTSCHAFT = /^(place_|city$|town$|village$|municipality$)/;
const KLEIN = /^(hamlet|island|islet)$/; // nur, wenn der Name genau stimmt: Die Mitte einer Insel ist selten ein Dorf
const NAH_KM = 3;
const REGION_ZEICHEN = 22;
/** Der Fahrplandienst rechnet in Island mit der Zone eines anderen Landes. */
const zone = (t) => (t.country === 'IS' ? 'Atlantic/Reykjavik' : t.tz);
/** Åland gehört zu Finnland, ist aber nur mit dem Schiff erreichbar. */
const landVonOrt = (t) => (t.tz === 'Europe/Mariehamn' ? 'AX' : t.country);

/** Weiss das Tool schon ohne Nachfrage, was gemeint ist? Sonst lohnt sich die Suche nach Orten ohne Bahnhof. */
function klar(q) {
  if (staedteZu(q).length) return true;
  return index.some((e) => (e.g >= 5 && e.namen.includes(q)) || (q.length < 5 && e.g >= 12 && e.namen.some((n) => n.startsWith(q))));
}

/** Ortschaften in der Antwort des Fahrplandiensts. linienbus: Dorthin sucht das Tool auch mit Linienbus und kleiner Fähre. */
export function ortschaften(roh, text, { ungefaehr = false } = {}) {
  const q = glatt(text);
  const treffer = roh.filter((t) => t.type === 'PLACE' && LANDNAMEN[t.country]).map((t) => ({ t, name: glatt(t.name), klein: KLEIN.test(t.category ?? '') }))
    .filter(({ t, name, klein }) => (klein ? name === q : ORTSCHAFT.test(t.category ?? '')) && (ungefaehr || name.startsWith(q)));
  const wahl = [];
  for (const { t, klein, name } of treffer.sort((a, b) => (b.name === q) - (a.name === q) || a.klein - b.klein)) {
    // Insel und Hauptort heissen oft gleich, und manche Orte stehen doppelt in der Karte
    if (wahl.some((o) => o.land === landVonOrt(t) && glatt(o.name) === name && (klein || distanzKm(o, t) < 25))) continue;
    const land = LANDNAMEN[landVonOrt(t)];
    const region = (t.areas ?? []).find((a) => a.adminLevel === 4)?.name ?? '';
    // Lange Regionen helfen nur, wenn es den Namen im gleichen Land zweimal gibt
    const doppelt = treffer.some((x) => x.t !== t && x.name === name && x.t.country === t.country && distanzKm(x.t, t) >= 25);
    const zeigt = region && region !== t.name && !region.includes(land) && (doppelt || region.length <= REGION_ZEICHEN);
    wahl.push({ art: 'stadt', name: t.name, zusatz: zeigt ? `${region}, ${land}` : land, land: landVonOrt(t), lat: t.lat, lon: t.lon, tz: zone(t), linienbus: true });
  }
  return wahl;
}

/** Eine grössere Stadt in der Nähe, wenn bis zum Ort selbst nichts fährt. */
export function naechsteStadt(ort) {
  return stadtImUmkreis(ort, 250) ?? stadtImUmkreis(ort, 500); // im hohen Norden liegt die nächste weit weg
}
function stadtImUmkreis(ort, umkreis) {
  const naehe = ({ land, lat, lon, g }) => { const km = distanzKm(ort, { lat, lon }); return km < NAH_KM || km > umkreis ? Infinity : km + (30 - g) * 2 + (land === ort.land ? 0 : 40); };
  const alle = [...WEITERE.filter((w) => !w.linienbus).map((w) => ({ ...alsOrt(w), g: 20 })), ...STAEDTE.map((s) => ({ art: 'stadt', name: s.name, zusatz: LANDNAMEN[s.land], land: s.land, lat: s.lat, lon: s.lon, tz: s.tz, g: 30 })), ...index.filter((e) => e.art === 'stadt' && e.g >= 11).map((e) => ({ ...alsOrt(e), g: e.g }))];
  const beste = alle.map((o) => ({ o, n: naehe(o) })).reduce((a, b) => (b.n < a.n ? b : a));
  if (beste.n === Infinity) return null;
  const { g, ...stadt } = beste.o;
  return stadt;
}

export async function vorschlaege(text) {
  const q = glatt(text);
  if (!q) return [];
  const liste = [];
  const dazu = (o) => {
    if (liste.length >= MAX) return;
    // Gleicher Ort nur einmal, aber Stadt und Bahnhof mit verschiedenem Namen dürfen beide stehen
    if (liste.some((x) => distanzKm(x, o) < 0.6 && (x.art === o.art || glatt(x.name) === glatt(o.name)))) return;
    if (o.art === 'stadt' && liste.some((x) => x.art === 'stadt' && x.land === o.land && glatt(x.name) === glatt(o.name) && (!o.linienbus || distanzKm(x, o) < 25))) return;
    liste.push(o);
  };
  const bahnhoefe = q.length >= 2 ? passend(index, q).slice(0, 30) : [];
  const genau = bahnhoefe.filter((e) => e.namen.includes(q)).map(alsOrt);
  let roh = [];
  if (q.length >= 3 && !klar(q)) try { roh = await sucheAlleOrte(text); } catch { /* dann eben nur die eigenen Listen */ }
  // Hat ein Ort einen Bahnhof in der Liste, gilt dieser: Er kennt die Nummern der Shops
  const orte = ortschaften(roh, text).filter((o) => !genau.some((b) => b.land === o.land && distanzKm(b, o) < NAH_KM));

  staedteZu(text).slice(0, 5).forEach(dazu);
  genau.forEach(dazu);
  orte.forEach(dazu);
  bahnhoefe.map(alsOrt).forEach(dazu);
  if (liste.length) return liste;
  // Vertippt oder in einer anderen Sprache geschrieben: Die Suche des Fahrplandiensts findet das meistens trotzdem
  ortschaften(roh.slice(0, 5), text, { ungefaehr: true }).slice(0, 2).forEach(dazu);
  for (const t of roh) {
    if (t.type !== 'STOP' || !LANDNAMEN[t.country] || !(t.modes ?? []).some((m) => BAHN.test(m))) continue;
    dazu({ art: 'bahnhof', name: bahnhofName(t.name), zusatz: `Bahnhof, ${LANDNAMEN[t.country]}`, land: t.country, lat: t.lat, lon: t.lon, tz: zone(t) });
  }
  return liste;
}
