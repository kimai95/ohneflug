// Regeln für die Fährtabelle daten/faehren.json: welche Linie wieder zu lesen ist und ob eine neue Angabe stimmen kann.
import fs from 'node:fs';
import { ortszeitNachUtc, datumPlus, tageZwischen } from '../src/zeit.mjs';
import { distanzKm } from '../src/land.mjs';
import { belegt } from '../src/faehren.mjs';

const ZEIT = /^([01]\d|2[0-3]):[0-5]\d$/;
const TAG = /^\d{4}-\d{2}-\d{2}$/;
export const ERSTMALS = '2026-12-26'; // Linien ohne «gelesen» stammen von diesem Tag

export const DATEI = new URL('../daten/faehren.json', import.meta.url);
export const lies = (datei = DATEI) => JSON.parse(fs.readFileSync(datei, 'utf8'));
/** Eine Linie pro Zeile, damit der Unterschied lesbar bleibt. */
export const schreibe = (linien, datei = DATEI) => fs.writeFileSync(datei, `[\n${linien.map((l) => JSON.stringify(l)).join(',\n')}\n]\n`);

const minuten = (l, a) => (ortszeitNachUtc(datumPlus('2027-01-20', a.anTag), a.an, l.nach.tz) - ortszeitNachUtc('2027-01-20', a.ab, l.von.tz)) / 60000;

/** Was an einer Linie nicht stimmen kann, als Liste von Sätzen. */
export function maengel(l) {
  const aus = [];
  if (!l.id) return ['Kennung fehlt'];
  if (!/^https:\/\//.test(l.buchung ?? '')) aus.push('Buchungsadresse fehlt');
  if (!l.quellen?.length || l.quellen.some((q) => !q.titel || !/^https?:\/\//.test(q.url ?? ''))) aus.push('Quelle fehlt');
  for (const h of [l.von, l.nach]) if (!h?.ort || !h.land || !Number.isFinite(h.lat) || !Number.isFinite(h.lon) || !h.tz) return [...aus, 'Hafen unvollständig'];
  for (const h of [l.von, l.nach]) if (h.bahnhof && distanzKm(h, h.bahnhof) > 40 && !h.bahnhof.weit) aus.push(`Bahnhof ${h.bahnhof.name} ist ${Math.round(distanzKm(h, h.bahnhof))} km vom Hafen weg`);
  if (!Array.isArray(l.abfahrten)) return [...aus, 'Abfahrten fehlen'];
  if ((l.saisonBis && !TAG.test(l.saisonBis)) || (l.ausfall ?? []).some((t) => !TAG.test(t))) aus.push('Datum bei Saison oder Ausfall unlesbar');
  const km = distanzKm(l.von, l.nach);
  for (const a of l.abfahrten) {
    if (!ZEIT.test(a.ab) || !ZEIT.test(a.an) || !Number.isInteger(a.anTag) || !a.tage?.length || a.tage.some((t) => !Number.isInteger(t) || t < 1 || t > 7)) { aus.push(`Abfahrt unlesbar ${JSON.stringify(a)}`); continue; }
    if ((a.von && !TAG.test(a.von)) || (a.bis && !TAG.test(a.bis)) || (a.von && a.bis && a.von > a.bis)) aus.push(`Gültigkeit unlesbar ${a.von} ${a.bis}`);
    const min = minuten(l, a); const kmh = km / (min / 60);
    if (min < 20 || kmh > 75 || kmh < 6) aus.push(`Überfahrt ${a.ab}–${a.an} (+${a.anTag}) dauert ${Math.round(min / 6) / 10} Std. für ${Math.round(km)} km Luftlinie`);
  }
  return aus;
}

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

const FELDER = ['abfahrten', 'saisonBis', 'ausfall', 'quellen', 'bemerkung', 'beleg', 'fusspassagiere', 'checkinMin', 'kabine', 'buchung'];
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
  for (const { id, stand, bestaetigt, ...angaben } of ohneEszett(aenderungen)) {
    const alt = tabelle.get(id);
    const nein = (...gruende) => bericht.abgelehnt.push({ id, gruende });
    if (!alt) { nein('unbekannte Linie'); continue; }
    if (stand === 'unklar') { tabelle.set(id, { ...alt, versucht: heute }); bericht.unklar.push({ id, grund: angaben.grund ?? '' }); continue; }
    if (stand === 'gleich') { const { versucht, ...rest } = alt; tabelle.set(id, { ...rest, gelesen: heute }); bericht.gleich.push({ id }); continue; }
    if (stand !== 'neu') { nein(`Stand «${stand}» gibt es nicht`); continue; }
    const fremd = Object.keys(angaben).filter((f) => f !== 'grund' && !FELDER.includes(f));
    if (fremd.length) { nein(`Feld ${fremd.join(', ')} lässt sich hier nicht ändern`); continue; }
    const { versucht, ...neu } = { ...alt, ...Object.fromEntries(FELDER.filter((f) => f in angaben).map((f) => [f, angaben[f]])), gelesen: heute };
    for (const f of ['saisonBis', 'ausfall']) if (!neu[f]?.length) delete neu[f];
    if (neu.ausfall) neu.ausfall = neu.ausfall.filter((t) => t >= heute);
    const fehler = maengel(neu); const fragen = fehler.length ? [] : auffaellig(alt, neu);
    if (fehler.length || (fragen.length && !bestaetigt)) { nein(...fehler, ...fragen.map((f) => `nochmals ansehen: ${f}`)); continue; }
    tabelle.set(id, neu); bericht.neu.push({ id, felder: FELDER.filter((f) => JSON.stringify(alt[f]) !== JSON.stringify(neu[f])), fragen, bestaetigt });
  }
  return { linien: linien.map((l) => tabelle.get(l.id)), bericht };
}
