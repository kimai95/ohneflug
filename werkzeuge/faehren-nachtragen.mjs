// Trägt neu gelesene Fährfahrpläne in daten/faehren.json ein und prüft sie dabei. Anleitung: werkzeuge/FAEHREN.md
// Aufruf: node werkzeuge/faehren-nachtragen.mjs aenderungen.json [JJJJ-MM-TT] [--probe]
import fs from 'node:fs';
import { lies, schreibe, trageNach } from './faehren-pruefung.mjs';

const probe = process.argv.includes('--probe');
const [datei, heute = new Date().toISOString().slice(0, 10)] = process.argv.slice(2).filter((a) => a !== '--probe');
const { linien, bericht } = trageNach(lies(), JSON.parse(fs.readFileSync(datei, 'utf8')), heute);
if (!probe) schreibe(linien);
console.log(`${probe ? 'Probe, nichts geschrieben. ' : ''}Neu: ${bericht.neu.length}, gleich: ${bericht.gleich.length}, unklar: ${bericht.unklar.length}, abgelehnt: ${bericht.abgelehnt.length}, Sommerfahrplan: ${bericht.sommer.length}, Sommer noch offen: ${bericht.sommerOffen.length}`);
for (const n of bericht.neu) console.log(`neu        ${n.id}: ${n.felder.join(', ') || 'nur das Datum'}${n.fragen.length ? ` | ${n.fragen.join('; ')} | bestätigt: ${n.bestaetigt}` : ''}`);
for (const s of bericht.sommer) console.log(`sommer     ${s.id}${s.fragen.length ? ` | ${s.fragen.join('; ')} | bestätigt: ${s.bestaetigt}` : ''}`);
for (const s of bericht.sommerOffen) console.log(`offen      ${s.reederei}: ${s.grund}`);
for (const u of bericht.unklar) console.log(`unklar     ${u.id}: ${u.grund}`);
for (const a of bericht.abgelehnt) console.log(`abgelehnt  ${a.id}: ${a.gruende.join('; ')}`);
if (bericht.abgelehnt.length) process.exitCode = 1;
