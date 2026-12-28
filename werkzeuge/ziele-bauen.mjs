// Baut daten/ziele.json aus einer Liste: Name|Land|Bahnhof in der Bahnhofsliste oder @Breite,Länge,Zeitzone|Merkmale|Satz
// Aufruf: node werkzeuge/ziele-bauen.mjs <Liste>. Bahnhöfe, die es nicht findet, meldet es.
import fs from 'node:fs';
import { BAHNHOEFE, glatt } from '../src/bahnhoefe.mjs';
import { staedteZu } from '../src/orte.mjs';

const MERKMAL = { m: 'meer', b: 'berge', s: 'see', g: 'gross', k: 'klein' };
const ziele = []; const offen = [];
for (const zeile of fs.readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean)) {
  const [name, land, bahnhof, merkmale, text] = zeile.split('|');
  const eigen = staedteZu(name).find((o) => o.art === 'stadt' && o.land === land && o.name === name && !/hafen/i.test(o.zusatz));
  const inListe = BAHNHOEFE.filter((b) => b.l === land && [b.n, ...b.s].some((n) => glatt(n) === glatt(bahnhof))).sort((a, b) => b.g - a.g)[0];
  const [, lat, lon, tz] = /^@([\d.-]+),([\d.-]+),(.+)$/.exec(bahnhof) ?? [];
  const ort = tz ? { lat: Number(lat), lon: Number(lon), tz } : inListe ? { lat: inListe.y, lon: inListe.x, tz: inListe.tz } : eigen;
  if (!ort) { offen.push(`${name} (${bahnhof})`); continue; }
  ziele.push({ name, land, lat: ort.lat, lon: ort.lon, tz: ort.tz, art: merkmale.split(',').map((m) => MERKMAL[m]), text });
  if (!inListe && !tz) console.log(`${name}: «${bahnhof}» fehlt in der Bahnhofsliste, nehme die Stadt (${ort.lat}, ${ort.lon})`);
}
fs.writeFileSync(new URL('../daten/ziele.json', import.meta.url), `[\n${ziele.map((z) => JSON.stringify(z)).join(',\n')}\n]\n`);
console.log(`${ziele.length} Ziele geschrieben.`, offen.length ? `Nicht gefunden: ${offen.join(', ')}` : '');
