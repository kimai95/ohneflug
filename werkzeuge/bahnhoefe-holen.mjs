// Baut daten/bahnhoefe.json: Bahnhöfe mit Namen in mehreren Sprachen und den Nummern, die die Shops in ihren Links erwarten.
// Quellen: Trainline «stations» (Lizenz ODbL, https://github.com/trainline-eu/stations) und Fintraffic Digitraffic (CC BY 4.0) für Finnland.
import fs from 'node:fs';
import { distanzKm, LANDNAMEN } from '../src/land.mjs';

const text = await (await fetch('https://raw.githubusercontent.com/trainline-eu/stations/master/stations.csv')).text();
const [kopf, ...zeilen] = text.trim().split('\n');
const felder = kopf.split(';');
const alle = zeilen.map((z) => { const w = z.split(';'); return Object.fromEntries(felder.map((f, i) => [f, w[i] ?? ''])); });
const jeId = new Map(alle.map((r) => [r.id, r]));

const BAHNEN = ['sncf_id', 'db_id', 'obb_id', 'trenitalia_id', 'renfe_id', 'atoc_id', 'benerail_id', 'ntv_id', 'westbahn_id', 'cff_id'];
const gewicht = (r) => BAHNEN.filter((f) => r[f]).length + (r.is_main_station === 't' ? 5 : 0);
const namen = (r) => [r.name, r['info:de'], r['info:en'], r['info:fr'], r['info:it']].filter(Boolean);

function stadtVon(r) {
  let s = jeId.get(r.parent_station_id);
  while (s && s.is_city !== 't' && s.parent_station_id) s = jeId.get(s.parent_station_id);
  return s?.is_city === 't' ? s : null;
}

const eltern = new Set(alle.map((r) => r.parent_station_id).filter(Boolean));
const aus = [];
for (const r of alle) {
  if (!LANDNAMEN[r.country] || !r.latitude || r.is_airport === 't' && !r.uic) continue;
  const nummern = { db: r.db_id, uic: r.uic, sbb: r.cff_id || (r.country === 'CH' ? r.uic : ''), renfe: r.renfe_id, crs: r.atoc_id };
  // Städte mit eigenen Bahnhöfen sind Sammelbegriffe, keine Bahnhöfe
  if (r.is_city === 't' && eltern.has(r.id)) continue;
  const g = gewicht(r);
  if (r.country === 'TR' && r.name === 'Istanbul') continue; // Sirkeci: dort hält kein Fernzug, siehe daten/weitere-orte.json
  // Bushaltestellen und reine Fernbusorte weglassen
  if (!g || !(r.uic || r.db_id || r.atoc_id || r.renfe_id)) continue;
  if (r.country === 'CH' && !(r.sncf_id || r.obb_id || r.db_id || r.trenitalia_id)) continue;
  const stadt = stadtVon(r);
  aus.push({
    n: r.name, l: r.country, y: +(+r.latitude).toFixed(5), x: +(+r.longitude).toFixed(5), tz: r.time_zone, g,
    s: [...new Set(namen(r).slice(1))].filter((n) => n !== r.name),
    ...(stadt ? { stadt: { n: stadt.name, de: stadt['info:de'] || '', s: [...new Set(namen(stadt))], fr: stadt['info:fr'] || '' } } : {}),
    k: Object.fromEntries(Object.entries(nummern).filter(([, v]) => v)),
  });
}

const vr = (await (await fetch('https://rata.digitraffic.fi/api/v1/metadata/stations')).json()).filter((s) => s.passengerTraffic && s.countryCode === 'FI');
const finnisch = (n) => n.replace(/ asema$/, '').replace(/ satama$/, ' Hafen');
let neu = 0;
for (const s of vr) {
  const nah = aus.find((a) => a.l === 'FI' && distanzKm({ lat: a.y, lon: a.x }, { lat: s.latitude, lon: s.longitude }) < 0.7);
  if (nah) { nah.k.vr = s.stationShortCode; nah.n = finnisch(nah.n); continue; }
  neu += 1;
  aus.push({ n: finnisch(s.stationName), l: 'FI', y: +s.latitude.toFixed(5), x: +s.longitude.toFixed(5), tz: 'Europe/Helsinki', g: 1, s: [], k: { vr: s.stationShortCode } });
}

fs.writeFileSync(new URL('../daten/bahnhoefe.json', import.meta.url), `[\n${aus.map((a) => JSON.stringify(a)).join(',\n')}\n]\n`);
const jeLand = {}; for (const a of aus) jeLand[a.l] = (jeLand[a.l] ?? 0) + 1;
console.log(aus.length, 'Bahnhöfe, davon neu aus Finnland', neu, JSON.stringify(jeLand));
