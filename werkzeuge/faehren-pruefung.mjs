// Regeln für die Fährtabelle daten/faehren.json: welche Linie wieder zu lesen ist und ob eine neue Angabe stimmen kann.
import fs from 'node:fs';
import { datumPlus, tageZwischen } from '../src/zeit.mjs';
import { belegt } from '../src/faehren.mjs';
import { ERSTMALS, FELDER, fremdeQuellen, maengel, minuten } from '../src/faehrtabelle.mjs';

export const DATEI = new URL('../daten/faehren.json', import.meta.url);
export const lies = (datei = DATEI) => JSON.parse(fs.readFileSync(datei, 'utf8'));
/** Eine Linie pro Zeile, damit der Unterschied lesbar bleibt. */
export const schreibe = (linien, datei = DATEI) => fs.writeFileSync(datei, `[\n${linien.map((l) => JSON.stringify(l)).join(',\n')}\n]\n`);

// ---------- Was ist fällig? ----------

const BALD = 21; // Tage
/** Nach wie vielen Tagen eine Linie wieder zu lesen ist. */
export function abstand(l, heute) {
  if (l.fusspassagiere === false) return 180;
  if (!l.abfahrten.length) return 84;
  const { bis } = belegt(l);
  return bis && bis < datumPlus(heute, BALD) && !(l.saisonBis && l.saisonBis < heute) ? 21 : 56;
}
export const zuletzt = (l) => [l.gelesen ?? ERSTMALS, l.versucht ?? ''].sort().at(-1);
const paar = (l) => [l.reederei, ...[l.von.ort, l.nach.ort].sort()].join('|');

/** Die dringendsten Linien, Hin- und Rückrichtung immer zusammen, nach Reederei geordnet. */
export function faellig(linien, heute, hoechstens = 40) {
  const paare = Map.groupBy(linien, paar);
  const rang = [...paare.values()].map((ls) => ({ ls, wert: Math.max(...ls.map((l) => tageZwischen(zuletzt(l), heute) / abstand(l, heute))) }))
    .filter((p) => p.wert >= 0.4).sort((a, b) => b.wert - a.wert);
  const aus = [];
  for (const { ls } of rang) if (aus.length + ls.length <= hoechstens) aus.push(...ls);
  return aus.sort((a, b) => paar(a).localeCompare(paar(b)));
}

// ---------- Neue Angaben übernehmen ----------

const ohneEszett = (x) => JSON.parse(JSON.stringify(x).replaceAll('ß', 'ss'));
const proWoche = (l) => { const { bis } = belegt(l); return l.abfahrten.filter((a) => !a.bis || a.bis >= datumPlus(bis ?? a.bis, -6)).reduce((n, a) => n + a.tage.length, 0); };
const mitte = (l) => l.abfahrten.map((a) => minuten(l, a)).sort((a, b) => a - b)[Math.floor(l.abfahrten.length / 2)];

/** Was an einer Änderung stutzig macht. Das kann stimmen, muss aber ein zweites Mal angeschaut sein. */
export function auffaellig(alt, neu) {
  const aus = [];
  if (alt.abfahrten.length && !neu.abfahrten.length) return ['kein Fahrplan mehr'];
  if (!alt.abfahrten.length || !neu.abfahrten.length) return aus;
  const [a, n] = [proWoche(alt), proWoche(neu)];
  if (n > a * 2 || n < a / 2) aus.push(`${n} statt ${a} Abfahrten in der letzten belegten Woche`);
  if (Math.abs(mitte(neu) / mitte(alt) - 1) > 0.25) aus.push(`Überfahrt ${Math.round(mitte(neu))} statt ${Math.round(mitte(alt))} Minuten`);
  const [ende, vorher] = [belegt(neu).bis, belegt(alt).bis];
  if (ende && vorher && ende < vorher) aus.push(`nur noch bis ${ende} belegt statt bis ${vorher}`);
  if (alt.fusspassagiere !== false && neu.fusspassagiere === false) aus.push('nimmt keine Fusspassagiere mehr');
  return aus;
}

/**
 * Trägt gelesene Linien ein. Jede Änderung: { id, stand: 'gleich' | 'neu' | 'unklar', …Felder }.
 * «neu» ersetzt nur die genannten Felder. Auffälliges braucht «bestaetigt» mit der Begründung, sonst bleibt der alte Stand.
 */
export function trageNach(linien, aenderungen, heute) {
  const bericht = { gleich: [], neu: [], unklar: [], abgelehnt: [] };
  const tabelle = new Map(linien.map((l) => [l.id, l]));
  const fremd = fremdeQuellen(linien);
  for (const { id, stand, bestaetigt, ...angaben } of ohneEszett(aenderungen)) {
    const alt = tabelle.get(id);
    const nein = (...gruende) => bericht.abgelehnt.push({ id, gruende });
    if (!alt) { nein('unbekannte Linie'); continue; }
    if (stand === 'unklar') { tabelle.set(id, { ...alt, versucht: heute }); bericht.unklar.push({ id, grund: angaben.grund ?? '' }); continue; }
    if (stand === 'gleich') { const { versucht, ...rest } = alt; tabelle.set(id, { ...rest, gelesen: heute }); bericht.gleich.push({ id }); continue; }
    if (stand !== 'neu') { nein(`Stand «${stand}» gibt es nicht`); continue; }
    const andere = Object.keys(angaben).filter((f) => f !== 'grund' && !FELDER.includes(f));
    if (andere.length) { nein(`Feld ${andere.join(', ')} lässt sich hier nicht ändern`); continue; }
    const { versucht, ...neu } = { ...alt, ...Object.fromEntries(FELDER.filter((f) => f in angaben).map((f) => [f, angaben[f]])), gelesen: heute };
    for (const f of ['saisonBis', 'ausfall']) if (!neu[f]?.length) delete neu[f];
    if (neu.ausfall) neu.ausfall = neu.ausfall.filter((t) => t >= heute);
    const fehler = maengel(neu); if (!fehler.length) fehler.push(...fremd(neu).map((h) => `unbekannte Quelle ${h}`));
    const fragen = fehler.length ? [] : auffaellig(alt, neu);
    if (fehler.length || (fragen.length && !bestaetigt)) { nein(...fehler, ...fragen.map((f) => `nochmals ansehen: ${f}`)); continue; }
    tabelle.set(id, neu); bericht.neu.push({ id, felder: FELDER.filter((f) => JSON.stringify(alt[f]) !== JSON.stringify(neu[f])), fragen, bestaetigt });
  }
  return { linien: linien.map((l) => tabelle.get(l.id)), bericht };
}
