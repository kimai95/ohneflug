// Prüft die recherchierten Fährfahrpläne und schreibt daten/faehren.json.
// Aufruf: node werkzeuge/faehren-zusammenfuehren.mjs datei1.json datei2.json …
import fs from 'node:fs';
import { ortszeitNachUtc, datumPlus } from '../src/zeit.mjs';
import { distanzKm } from '../src/land.mjs';

const ZEIT = /^([01]\d|2[0-3]):[0-5]\d$/;
const TAG = /^\d{4}-\d{2}-\d{2}$/;
const fehler = [];
const aus = [];
const ids = new Set();

// Saisonende laut Bemerkung: danach zeigt das Tool keine Fahrten mehr
const SAISON = [
  [/^(bari-igoumenitsa|igoumenitsa-bari)-ventouris/, '2027-09-03'], [/^(civitavecchia-olbia|olbia-civitavecchia)-grimaldi/, '2027-09-30'],
  [/^(ancona-split|split-ancona)-snav/, '2027-10-05'], [/(santander|bilbao).*-brittany$/, '2027-11-05'], [/seydisfjordur/, '2027-11-04'],
];

// Tage ohne buchbare Abfahrt, am 26.12.2026 in den Shops abgelesen: Tallink Silja 11. bis 31.01.2027, Color Line 27.12.2026 bis 20.02.2027
const AUSFALL = {
  'stockholm-turku-silja': ['2027-01-19', '2027-01-20', '2027-01-23'],
  'turku-stockholm-silja': ['2027-01-18', '2027-01-19', '2027-01-22'],
  'kiel-oslo-colorline': ['2026-12-31', ...[11, 13, 15, 17, 19, 21, 23, 25].map((t) => `2027-01-${t}`), '2027-02-01', '2027-02-03', '2027-02-05'],
  'oslo-kiel-colorline': ['2026-12-31', ...[10, 12, 14, 16, 18, 20, 22, 24, 31].map((t) => `2027-01-${t}`), '2027-02-02', '2027-02-04'],
};

// Bekannte Fehler in den Rohdaten und einheitliche Namen
function berichtige(l) {
  if (/^POLSCA/.test(l.reederei)) l.reederei = 'Polsca Baltic Ferries';
  l.reederei = l.reederei.replace(/ \((ANEK-Superfast|GNV|Tunisia Ferries|laut Ferryhopper)\)/, '');
  for (const h of [l.von, l.nach]) if (h.bahnhof) h.bahnhof.name = h.bahnhof.name.replace(/ \(.*\)$/, '');
  for (const a of l.abfahrten ?? []) if (/^dieppe-newhaven/.test(l.id) && a.anTag === 1 && a.an > a.ab) a.anTag = 0;
  const saison = SAISON.find(([r]) => r.test(l.id));
  if (saison) [, l.saisonBis] = saison;
  if (AUSFALL[l.id]) l.ausfall = AUSFALL[l.id];
  // Nicht belegt, ob eine einfache Fahrt ohne Fahrzeug möglich ist
  if (/^(rostock-gedser|gedser-rostock|swinoujscie-trelleborg-polsca|trelleborg-swinoujscie-polsca)/.test(l.id)) l.fusspassagiere = null;
  if (/cairnryan/.test(l.id)) for (const h of [l.von, l.nach]) if (h.ort === 'Cairnryan') h.bahnhof = h.bahnhof && { ...h.bahnhof, weit: true };
}

function pruefe(l) {
  berichtige(l);
  const m = (text) => fehler.push(`${l.id}: ${text}`);
  if (!l.id || ids.has(l.id)) return m('Kennung fehlt oder doppelt'), false;
  if (!/^https:\/\//.test(l.buchung ?? '')) return m('Buchungsadresse fehlt'), false;
  if (!l.quellen?.length || l.quellen.some((q) => !/^https?:\/\//.test(q.url))) return m('Quelle fehlt'), false;
  for (const h of [l.von, l.nach]) {
    if (!h?.ort || !h.land || !Number.isFinite(h.lat) || !Number.isFinite(h.lon) || !h.tz) return m('Hafen unvollständig'), false;
    if (h.bahnhof && distanzKm(h, h.bahnhof) > 40 && !h.bahnhof.weit) m(`Bahnhof ${h.bahnhof.name} ist ${Math.round(distanzKm(h, h.bahnhof))} km vom Hafen weg`);
  }
  const km = distanzKm(l.von, l.nach);
  l.abfahrten = (l.abfahrten ?? []).filter((a) => {
    if (!ZEIT.test(a.ab) || !ZEIT.test(a.an) || !Number.isInteger(a.anTag) || !a.tage?.length || a.tage.some((t) => t < 1 || t > 7)) return m(`Abfahrt unlesbar ${JSON.stringify(a)}`), false;
    if ((a.von && !TAG.test(a.von)) || (a.bis && !TAG.test(a.bis)) || (a.von && a.bis && a.von > a.bis)) return m(`Gültigkeit unlesbar ${a.von} ${a.bis}`), false;
    const min = (ortszeitNachUtc(datumPlus('2027-01-20', a.anTag), a.an, l.nach.tz) - ortszeitNachUtc('2027-01-20', a.ab, l.von.tz)) / 60000;
    const kmh = km / (min / 60);
    if (min < 20 || kmh > 75 || kmh < 6) return m(`Überfahrt ${a.ab}–${a.an} (+${a.anTag}) dauert ${Math.round(min / 6) / 10} Std. für ${Math.round(km)} km Luftlinie`), false;
    return true;
  });
  return true;
}

for (const datei of process.argv.slice(2)) {
  for (const l of JSON.parse(fs.readFileSync(datei))) if (pruefe(l)) { ids.add(l.id); aus.push(l); }
}
fs.writeFileSync(new URL('../daten/faehren.json', import.meta.url), `[\n${aus.map((l) => JSON.stringify(l)).join(',\n')}\n]\n`);
console.log(`${aus.length} Linien, davon ${aus.filter((l) => l.abfahrten.length).length} mit Fahrplan, ${aus.filter((l) => l.fusspassagiere === false).length} ohne Fusspassagiere`);
if (fehler.length) console.log(`\nAuffällig:\n${fehler.join('\n')}`);
