// Baut daten/preise-frankreich.json aus den zwei Preislisten der SNCF (ODbL).
// Quelle: https://www.data.gouv.fr/datasets/tarifs-tgv-inoui-et-ouigo und https://www.data.gouv.fr/datasets/tarifs-intercites
// Aufruf: node werkzeuge/preise-bauen.mjs <tarifs-tgv-inoui-ouigo.csv> <tarifs-intercites.csv> <Stand JJJJ-MM-TT>
// Übernommen wird nur, was das Tool braucht: 2. Klasse, Normaltarif, tiefster und höchster Preis je Strecke.
import fs from 'node:fs';
import { BAHNHOEFE, glatt } from '../src/bahnhoefe.mjs';

const [tgv, ic, stand] = process.argv.slice(2);
if (!tgv || !ic || !/^\d{4}-\d{2}-\d{2}$/.test(stand ?? '')) throw new Error('Es braucht zwei Listen und den Stand als Datum.');

function zeilen(datei) {
  const [kopf, ...rest] = fs.readFileSync(datei, 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).map((z) => [...z.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] ?? m[2]).replaceAll('""', '"').replace(/\u00a0/g, ' ')));
  return rest.map((z) => Object.fromEntries(kopf.map((k, i) => [k, z[i]])));
}

// Fehlen in der Bahnhofsliste von Trainline
const EIGENE = { POITIERS: ['Poitiers', 46.5822, 0.3331], 'MULHOUSE VILLE': ['Mulhouse Ville', 47.7418, 7.3428] };
const fr = BAHNHOEFE.filter((b) => b.l === 'FR');
const [orte, nummern, fehlt] = [[], new Map(), new Set()];
/** Platz des Bahnhofs in der Liste. Die SNCF hängt an die Bahnhofsnummer eine Prüfziffer an. */
function ortNr(name, uic) {
  if (nummern.has(uic)) return nummern.get(uic);
  const gleich = fr.filter((b) => glatt(b.n) === glatt(name) || glatt(b.n) === glatt(name.replace(/ (VILLE|TGV)$/, '')));
  const b = fr.find((x) => x.k.uic === uic.slice(0, 7)) ?? gleich.sort((x, y) => y.g - x.g)[0];
  const platz = b ? [b.n, b.y, b.x] : EIGENE[name];
  if (!platz) fehlt.add(name);
  nummern.set(uic, platz ? orte.push(platz) - 1 : null);
  return nummern.get(uic);
}

const ART = { 'TGV INOUI': 'inoui', OUIGO: 'ouigo', 'OUIGO TRAIN CLASSIQUE': 'ouigoZug' };
const preise = {};
for (const z of [...zeilen(tgv), ...zeilen(ic)]) {
  if (z.Classe !== '2' || z['Profil tarifaire'] !== 'Tarif Normal') continue;
  const art = ART[z.Transporteur] ?? (/de nuit/.test(z.Transporteur) ? (z['Type de place'] === 'couchette' ? 'nachtLiege' : 'nachtSitz') : /^Intercités de jour/.test(z.Transporteur) ? 'ic' : null);
  if (!art) throw new Error(`Unbekannter Zug: ${z.Transporteur}`);
  const [a, b] = [ortNr(z['Gare origine'], z['Gare origine - code UIC']), ortNr(z['Gare destination'], z['Gare destination - code UIC'])];
  const [von, bis] = [Number(z['Prix minimum']), Number(z['Prix maximum'])].map((p) => Math.round(p * 100) / 100);
  if (a === null || b === null || !(von > 0) || !(bis >= von)) continue;
  // Hin und zurück kosten gleich viel, meist steht nur eine Richtung in der Liste. Kommt eine Strecke mehrmals vor, gilt die ganze Spanne.
  const name = a < b ? `${a}-${b}` : `${b}-${a}`;
  const alt = (preise[art] ??= {})[name];
  preise[art][name] = alt ? [Math.min(alt[0], von), Math.max(alt[1], bis)] : [von, bis];
}
fs.writeFileSync(new URL('../daten/preise-frankreich.json', import.meta.url), JSON.stringify({ stand, orte, preise }));
console.log(`${orte.length} Bahnhöfe, ${Object.entries(preise).map(([a, p]) => `${a} ${Object.keys(p).length}`).join(', ')}. Ohne Bahnhof: ${[...fehlt].join(', ') || 'keiner'}.`);
