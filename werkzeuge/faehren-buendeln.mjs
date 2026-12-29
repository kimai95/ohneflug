// Fasst einzelne Abfahrten zu Zeilen für «abfahrten» oder «spaeter» zusammen, wenn eine Quelle jeden Tag einzeln nennt.
// Eingabe je Zeile: Abfahrtstag Abfahrt Ankunftstag Ankunft, also «2027-07-14 20:00 2027-07-15 07:00».
// Aufruf: node werkzeuge/faehren-buendeln.mjs < liste.txt
import fs from 'node:fs';
import { tageZwischen } from '../src/zeit.mjs';
import { buendle } from './faehren-pruefung.mjs';

const FAHRT = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d) (\d{4}-\d\d-\d\d) (\d\d:\d\d)$/;
const fahrten = fs.readFileSync(0, 'utf8').split('\n').map((z) => z.trim()).filter(Boolean).map((z) => {
  const [, tag, ab, anDatum, an] = z.match(FAHRT) ?? (() => { throw new Error(`Zeile nicht verstanden: ${z}`); })();
  return { tag, ab, an, anTag: tageZwischen(tag, anDatum) };
});
console.log(JSON.stringify(buendle(fahrten)));
