// Liest den Fahrplan von Corsica Ferries. Die Seite führt jede Abfahrt bis zum Ende der Saison einzeln auf, darum braucht es hier kein Abschreiben.
// Aufruf: curl -sL https://www.corsica-ferries.co.uk/timetable.html | node werkzeuge/faehren-corsica.mjs [JJJJ-MM-TT]
// Schreibt die Einträge für daten/faehren-aenderungen.json in die Ausgabe.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { datumPlus, tageZwischen } from '../src/zeit.mjs';
import { buendle, lies } from './faehren-pruefung.mjs';

const SEITE = 'https://www.corsica-ferries.co.uk/timetable.html';
const HAFEN = { Nizza: 'Nice' }; // die Seite schreibt die Orte englisch
const ZEILE = /<tr>\s*<td><time datetime="(\d{4}-\d\d-\d\d)T(\d\d:\d\d)">[^<]*<\/time><\/td>\s*<td>([^<]*)<\/td>\s*<td><time datetime="(\d{4}-\d\d-\d\d)T(\d\d:\d\d)">[^<]*<\/time><\/td>\s*<td>([^<]*)<\/td>\s*<td>(?:<em>)?([^<]*)/g;
const HOECHSTENS = 500; // so viele Zeilen nimmt die Tabelle in «abfahrten» an

export function ausSeite(html, linien, heute) {
  const fahrten = [...html.matchAll(ZEILE)].map(([, tag, ab, von, anDatum, an, nach, firma]) => ({ strecke: `${von}|${nach}`, tag, ab, an, anTag: tageZwischen(tag, anDatum), firma }))
    .filter((f) => f.firma === 'CORSICA FERRIES' && f.tag >= heute);
  if (fahrten.length < 500) throw new Error(`Nur ${fahrten.length} Abfahrten gefunden: Die Seite sieht anders aus als erwartet, bitte von Hand lesen`);
  return linien.filter((l) => l.reederei === 'Corsica Ferries').map((l) => {
    const eigene = fahrten.filter((f) => f.strecke === `${HAFEN[l.von.ort] ?? l.von.ort}|${HAFEN[l.nach.ort] ?? l.nach.ort}`);
    if (!eigene.length) return { id: l.id, stand: 'unklar', grund: 'steht nicht im Fahrplan der Reederei' };
    let bis = eigene.map((f) => f.tag).sort().at(-1); let abfahrten = buendle(eigene);
    while (abfahrten.length > HOECHSTENS) { bis = datumPlus(bis, -7); abfahrten = buendle(eigene.filter((f) => f.tag <= bis)); }
    return { id: l.id, stand: 'neu', abfahrten, beleg: 'reederei', ausfall: [], quellen: [{ titel: `Corsica Ferries, Fahrplan bis ${bis.split('-').reverse().join('.')}`, url: SEITE }], bemerkung: 'Jede Abfahrt einzeln aus dem Fahrplan der Reederei.' };
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const heute = process.argv[2] ?? new Date().toISOString().slice(0, 10);
  console.log(JSON.stringify(ausSeite(fs.readFileSync(0, 'utf8'), lies(), heute), null, 1));
}
