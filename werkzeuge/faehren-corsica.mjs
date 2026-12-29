// Liest den Fahrplan von Corsica Ferries. Die Seite führt jede Abfahrt bis zum Ende der Saison einzeln auf, darum braucht es hier kein Abschreiben.
// Sie nennt auch Ichnusa Lines, die Bonifacio mit Sardinien verbinden.
// Aufruf: curl -sL https://www.corsica-ferries.co.uk/timetable.html | node werkzeuge/faehren-corsica.mjs [JJJJ-MM-TT]
// Schreibt die Einträge für daten/faehren-aenderungen.json in die Ausgabe und nennt Strecken, die in der Tabelle noch fehlen.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { datumPlus, tageZwischen } from '../src/zeit.mjs';
import { buendle, lies, NUR_MIT_WERKZEUG } from './faehren-pruefung.mjs';

const SEITE = 'https://www.corsica-ferries.co.uk/timetable.html';
/** So schreibt die Seite die Orte, die in der Tabelle anders heissen. */
export const HAFEN = { Nizza: 'Nice', 'Golfo Aranci': 'G.Aranci', 'L’Île-Rousse': 'Ile Rousse', Alcúdia: 'Alcudia', Ciutadella: 'Menorca', 'Santa Teresa Gallura': 'Santa Teresa' };
const ZEILE = /<tr>\s*<td><time datetime="(\d{4}-\d\d-\d\d)T(\d\d:\d\d)">[^<]*<\/time><\/td>\s*<td>([^<]*)<\/td>\s*<td><time datetime="(\d{4}-\d\d-\d\d)T(\d\d:\d\d)">[^<]*<\/time><\/td>\s*<td>([^<]*)<\/td>\s*<td>(?:<em>)?([^<]*)/g;
const HOECHSTENS = 500; // so viele Zeilen nimmt die Tabelle in «abfahrten» an
const SAISONENDE = 28; // Tage vor dem Ende des Fahrplans. Fährt das Schiff dann kaum mehr oder hört es eine Woche vorher auf, ist die Saison vorbei

export function fahrtenAus(html, heute) {
  const fahrten = [...html.matchAll(ZEILE)].map(([, tag, ab, von, anDatum, an, nach, firma]) => ({ strecke: `${von}|${nach}`, tag, ab, an, anTag: tageZwischen(tag, anDatum), firma }))
    .filter((f) => f.tag >= heute);
  if (fahrten.length < 500) throw new Error(`Nur ${fahrten.length} Abfahrten gefunden: Die Seite sieht anders aus als erwartet, bitte von Hand lesen`);
  return fahrten;
}
const strecke = (l) => `${l.reederei.toUpperCase()}|${HAFEN[l.von.ort] ?? l.von.ort}|${HAFEN[l.nach.ort] ?? l.nach.ort}`;
const eigene = (linien) => linien.filter((l) => NUR_MIT_WERKZEUG.has(l.reederei));

/** Fahrplan einer Strecke. Was nur in der Saison oder ganz selten fährt, bekommt einen letzten Tag: Danach gilt kein Muster. */
export function fahrplanAus(fahrten, ende) {
  let bis = fahrten.map((f) => f.tag).sort().at(-1); let abfahrten = buendle(fahrten);
  while (abfahrten.length > HOECHSTENS) { bis = datumPlus(bis, -7); abfahrten = buendle(fahrten.filter((f) => f.tag <= bis)); }
  const zuletzt = fahrten.filter((f) => f.tag > datumPlus(ende, -SAISONENDE)).length;
  return { bis, abfahrten, saisonBis: zuletzt < 4 || tageZwischen(bis, ende) > 7 ? bis : null };
}

export function ausSeite(html, linien, heute) {
  const fahrten = fahrtenAus(html, heute); const ende = fahrten.map((f) => f.tag).sort().at(-1);
  return eigene(linien).map((l) => {
    const passend = fahrten.filter((f) => `${f.firma}|${f.strecke}` === strecke(l));
    if (!passend.length) return { id: l.id, stand: 'unklar', grund: 'steht nicht im Fahrplan der Reederei' };
    const { bis, abfahrten, saisonBis } = fahrplanAus(passend, ende);
    return { id: l.id, stand: 'neu', abfahrten, saisonBis, beleg: 'reederei', ausfall: [], quellen: [{ titel: `Corsica Ferries, Fahrplan bis ${bis.split('-').reverse().join('.')}`, url: SEITE }], bemerkung: 'Jede Abfahrt einzeln aus dem Fahrplan der Reederei.' };
  });
}

/** Strecken auf der Seite, die in der Tabelle fehlen, mit der Zahl der Abfahrten. */
export function fehlende(html, linien, heute) {
  const da = new Set(eigene(linien).map(strecke));
  return [...Map.groupBy(fahrtenAus(html, heute), (f) => `${f.firma}|${f.strecke}`)].filter(([s]) => !da.has(s)).map(([s, f]) => ({ strecke: s, zahl: f.length }));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const heute = process.argv[2] ?? new Date().toISOString().slice(0, 10);
  const html = fs.readFileSync(0, 'utf8');
  console.log(JSON.stringify(ausSeite(html, lies(), heute), null, 1));
  for (const { strecke: s, zahl } of fehlende(html, lies(), heute)) console.error(`fehlt in der Tabelle: ${s.replaceAll('|', ' ')}, ${zahl} Abfahrten`);
}
