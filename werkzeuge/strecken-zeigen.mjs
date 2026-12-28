// Sucht mehrere Strecken gleichzeitig und zeigt die Empfehlung als Text.
// Aufruf: node werkzeuge/strecken-zeigen.mjs 2027-01-20 "Zürich>Barcelona" "Bern>Amsterdam"
import { vorschlaege } from '../src/orte.mjs';
import { suche } from '../src/suche.mjs';
import { fileURLToPath } from 'node:url';
import { nimmSpeicher } from '../src/speicher.mjs';
import { speicherAufPlatte } from '../src/platte.mjs';

nimmSpeicher(speicherAufPlatte(fileURLToPath(new URL('../daten/zwischenspeicher', import.meta.url))));

const [datum, ...strecken] = process.argv.slice(2);
const kurz = process.env.KURZ === '1';
const nacht = process.env.NACHT; // «auto» oder ein Ort für die Übernachtung unterwegs
const texte = await Promise.all(strecken.map(async (s) => {
  const [a, b] = await Promise.all(s.split('>').map(async (n) => (await vorschlaege(n))[0]));
  if (!a || !b) { console.log(`\n### ${s}: Ort nicht gefunden`); return; }
  const zeilen = [`\n### ${s}`];
  if (!a || !b) return `${zeilen[0]} UNBEKANNTE STADT`;
  try {
    const r = await suche({ von: a, nach: b, datum, bus: process.env.BUS === '1', faehre: process.env.FAEHRE === '1', ankunft: process.env.AN === '1', zeit: process.env.ZEIT || '07:00', zwischenhalt: !nacht ? null : nacht === 'auto' ? nacht : (await vorschlaege(nacht))[0] });
    if (!r.verbindungen.length) zeilen.push('keine Verbindung');
    for (const v of kurz ? r.verbindungen.slice(0, 1) : r.verbindungen) {
      zeilen.push(`${v.ab.zeit}-${v.an.zeit}${v.an.datum > v.ab.datum ? '+' : ''} ${v.dauer} U${v.umstiege.length} P${Math.round(v.punkte)} [${v.etiketten}]${v.warnung ? ' !!' : ''}`);
      v.zuege.forEach((z, i) => {
        zeilen.push(`   (${z.kauf}) ${z.ab.zeit} ${z.ab.ort}/${z.ab.land} - ${z.an.zeit} ${z.an.ort}/${z.an.land} ${z.zug} <${z.betreiber}> ${z.art}${z.hochgerechnet ? ' HOCHGERECHNET' : ''}`);
        const u = v.umstiege[i];
        if (u) zeilen.push(`       ~ ${u.minuten} Min. ${u.stufe} ${u.getrennt ? 'getrennt' : 'ein Ticket'}${u.nachOrt ? ' WECHSEL ' + u.nachOrt : ''}`);
      });
      for (const k of v.kaeufe) zeilen.push(`   Ticket ${k.nr}: ${k.shop?.name ?? 'UNBEKANNT'} ${k.von} > ${k.nach} | ${k.preisart} | ${k.verkauf.stufe}: ${k.verkauf.text} | Vergleich: ${k.vergleich.map((x) => x.name)} | belegt ${k.belegt} | Link ${k.link?.art ?? '-'}`);
      if (v.offen) zeilen.push(`   OFFEN ${v.offen.strecke}: ${v.offen.text}`);
      zeilen.push(`   Plan: ${v.plan}`);
    }
  } catch (e) { zeilen.push(`FEHLER ${e.message}`); }
  return zeilen.join('\n');
}));
console.log(texte.join('\n'));
