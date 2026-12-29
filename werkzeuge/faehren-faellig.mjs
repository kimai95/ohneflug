// Zeigt die Fährlinien, die als Nächstes wieder zu lesen sind, mit den bekannten Quellen und dem heutigen Stand.
// Danach die Reedereien, bei denen nach dem Sommerfahrplan zu suchen ist.
// Aufruf: node werkzeuge/faehren-faellig.mjs [höchstens 40] [JJJJ-MM-TT] [höchstens 6 Reedereien]
import { belegt } from '../src/faehren.mjs';
import { faellig, lies, sommerSuche, zuletzt } from './faehren-pruefung.mjs';

const [hoechstens = '40', heute = new Date().toISOString().slice(0, 10), reedereien = '6'] = process.argv.slice(2);
const alle = lies(); const liste = faellig(alle, heute, Number(hoechstens));
const fahrt = (a) => `${a.tage.join('')} ${a.ab}–${a.an}${a.anTag ? `+${a.anTag}` : ''} (${a.von ?? '…'} bis ${a.bis ?? '…'})`;
let kopf = '';
for (const l of liste) {
  if (l.reederei !== kopf) { kopf = l.reederei; console.log(`\n# ${kopf}`); }
  const { bis } = belegt(l);
  console.log(`\n${l.id}: ${l.von.ort}–${l.nach.ort}, gelesen ${zuletzt(l)}, ${l.abfahrten.length ? `belegt bis ${bis ?? 'offen'}` : 'ohne Fahrplan'}${l.saisonBis ? `, Saison bis ${l.saisonBis}` : ''}${l.ausfall?.length ? `, Ausfall ${l.ausfall.join(' ')}` : ''}`);
  // Nur die jüngsten Abfahrten: Sie sind das Muster, mit dem das Tool weiterrechnet
  const juengste = l.abfahrten.toSorted((a, b) => (a.bis ?? '9').localeCompare(b.bis ?? '9')).slice(-8);
  if (juengste.length) console.log(`  Fahrten${l.abfahrten.length > 8 ? ` (letzte 8 von ${l.abfahrten.length})` : ''}: ${juengste.map(fahrt).join(' · ')}`);
  console.log(`  Quellen: ${l.quellen.map((q) => `${q.titel} ${q.url}`).join(' | ')}`);
  if (l.spaeter?.length) console.log(`  Später belegt: ${l.spaeter.map(fahrt).join(' · ')}`);
  if (l.bemerkung) console.log(`  Bemerkung: ${l.bemerkung}`);
}
console.log(`\n${liste.length} von ${alle.length} Linien, Stand ${heute}`);

const sommer = sommerSuche(alle, heute, Number(reedereien));
if (sommer.length) console.log('\n\n=== Sommerfahrplan suchen ===');
for (const { reederei, linien, seit } of sommer) {
  const orte = [...Map.groupBy(linien, (l) => [l.von.ort, l.nach.ort].sort().join('–')).values()];
  console.log(`\n# ${reederei}, ${seit ? `zuletzt gesucht ${seit}` : 'noch nie gesucht'}\n  Buchung: ${linien[0].buchung}`);
  for (const ls of orte) console.log(`  ${ls.map((l) => `${l.id}${l.abfahrten.length ? '' : ' (ohne heutigen Fahrplan, also stand «neu» mit abfahrten)'}`).join(' · ')}`);
}
