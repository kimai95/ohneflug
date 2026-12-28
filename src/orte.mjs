// Ortsvorschläge: eigene Städteliste, Fährhäfen und Inseln, dann die Bahnhofsliste, zuletzt der Fahrplandienst.
import STAEDTELISTE from '../daten/staedte.json' with { type: 'json' };
import WEITERE_ORTE from '../daten/weitere-orte.json' with { type: 'json' };
import { sucheOrte } from './fahrplan.mjs';
import { bahnhofName } from './empfehlung.mjs';
import { LANDNAMEN, distanzKm } from './land.mjs';
import { BAHNHOEFE, glatt } from './bahnhoefe.mjs';
import { HAFENORTE } from './faehren.mjs';

const STAEDTE = STAEDTELISTE;
// Beliebte Ziele ohne Bahnhof in der Liste, erreichbar mit Bus oder Schiff
const WEITERE = WEITERE_ORTE
  .map(([name, l, synonyme, y, x, tz]) => ({ art: 'stadt', name, zusatz: LANDNAMEN[l], namen: [name, ...synonyme], b: { l, y, x, tz } }));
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

const alsOrt = (e) => ({ art: e.art, name: e.name, zusatz: e.zusatz, land: e.b.l, lat: e.b.y, lon: e.b.x, tz: e.b.tz });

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

export async function vorschlaege(text) {
  const q = glatt(text);
  if (!q) return [];
  const liste = [];
  const dazu = (o) => {
    if (liste.length >= MAX) return;
    // Gleicher Ort nur einmal, aber Stadt und Bahnhof mit verschiedenem Namen dürfen beide stehen
    if (liste.some((x) => distanzKm(x, o) < 0.6 && (x.art === o.art || glatt(x.name) === glatt(o.name)))) return;
    if (o.art === 'stadt' && liste.some((x) => x.art === 'stadt' && x.land === o.land && glatt(x.name) === glatt(o.name))) return;
    liste.push(o);
  };
  staedteZu(text).slice(0, 5).forEach(dazu);
  if (q.length >= 2) passend(index, q).slice(0, 30).map(alsOrt).forEach(dazu);
  if (liste.length || q.length < 3) return liste;

  let roh = [];
  try { roh = await sucheOrte(text); } catch { return liste; }
  for (const t of roh) {
    if (!LANDNAMEN[t.country] || !(t.modes ?? []).some((m) => BAHN.test(m))) continue;
    dazu({ art: 'bahnhof', name: bahnhofName(t.name), zusatz: `Bahnhof, ${LANDNAMEN[t.country]}`, land: t.country, lat: t.lat, lon: t.lon, tz: t.tz });
  }
  return liste;
}
