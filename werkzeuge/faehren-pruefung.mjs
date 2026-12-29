// Regeln für die Fährtabelle daten/faehren.json: welche Linie wieder zu lesen ist und ob eine neue Angabe stimmen kann.
import fs from 'node:fs';
import { datumPlus, tageZwischen } from '../src/zeit.mjs';
import { abfahrtenAm, belegt, wochentag } from '../src/faehren.mjs';
import { ERSTMALS, FELDER, fremdeQuellen, maengel, minuten } from '../src/faehrtabelle.mjs';

export const DATEI = new URL('../daten/faehren.json', import.meta.url);
export const lies = (datei = DATEI) => JSON.parse(fs.readFileSync(datei, 'utf8'));
/** Eine Linie pro Zeile, damit der Unterschied lesbar bleibt. */
export const schreibe = (linien, datei = DATEI) => fs.writeFileSync(datei, `[\n${linien.map((l) => JSON.stringify(l)).join(',\n')}\n]\n`);

/**
 * Fasst einzelne Abfahrten mit Datum zu möglichst wenigen Zeilen für «abfahrten» zusammen: [{ tag, ab, an, anTag }].
 * Eine Zeile gilt nur für Tage, an denen das Schiff laut Liste wirklich fährt.
 */
export function buendle(fahrten) {
  const aus = [];
  for (const gleiche of Map.groupBy(fahrten, (f) => `${f.ab} ${f.an} ${f.anTag}`).values()) {
    const tage = new Set(gleiche.map((f) => f.tag)); const { ab, an, anTag } = gleiche[0];
    const alle = (r) => { // stimmt die Zeile an jedem Tag, den sie abdeckt?
      for (let t = r.von; t <= r.bis; t = datumPlus(t, 1)) if (r.tage.includes(wochentag(t)) && !tage.has(t)) return false;
      return true;
    };
    const reihen = [];
    for (const tag of [...tage].sort()) { // erst je Wochentag die Wochen ohne Lücke …
      const reihe = reihen.find((r) => datumPlus(r.bis, 7) === tag);
      if (reihe) reihe.bis = tag; else reihen.push({ tage: [wochentag(tag)], von: tag, bis: tag });
    }
    const fertig = [];
    for (const r of reihen) { // … dann Wochentage mit dem gleichen Zeitraum zusammen
      const i = fertig.findIndex((x) => alle({ tage: [...x.tage, ...r.tage], von: x.von < r.von ? x.von : r.von, bis: x.bis > r.bis ? x.bis : r.bis }));
      if (i < 0) fertig.push(r);
      else fertig[i] = { tage: [...new Set([...fertig[i].tage, ...r.tage])].sort(), von: fertig[i].von < r.von ? fertig[i].von : r.von, bis: fertig[i].bis > r.bis ? fertig[i].bis : r.bis };
    }
    aus.push(...fertig.map((r) => ({ tage: r.tage, ab, an, anTag, von: r.von, bis: r.bis })));
  }
  return aus.sort((a, b) => a.von.localeCompare(b.von) || a.tage[0] - b.tage[0] || a.ab.localeCompare(b.ab));
}

// ---------- Was ist fällig? ----------

/** Diese Reedereien liest nur werkzeuge/faehren-corsica.mjs, und nur von einem eigenen Rechner aus: Ihre Website weist die Cloud ab. Der Montagslauf lässt sie aus. */
export const NUR_MIT_WERKZEUG = new Set(['Corsica Ferries', 'Ichnusa Lines']);
const imLauf = (l) => !NUR_MIT_WERKZEUG.has(l.reederei);

const BALD = 21; // Tage
const JAHRESPLAN = 150; // so weit voraus ist nur ein ganzer Jahresfahrplan belegt, etwa in Kroatien: Der ändert sich selten
/** Nach wie vielen Tagen eine Linie wieder zu lesen ist. */
export function abstand(l, heute) {
  if (l.fusspassagiere === false) return 180;
  if (!l.abfahrten.length) return 168;
  const { bis } = belegt(l);
  if (!bis || (l.saisonBis && l.saisonBis < heute)) return 84;
  return bis < datumPlus(heute, BALD) ? 28 : bis >= datumPlus(heute, JAHRESPLAN) ? 168 : 84;
}
export const zuletzt = (l) => [l.gelesen ?? ERSTMALS, l.versucht ?? ''].sort().at(-1);
const paar = (l) => [l.reederei, ...[l.von.ort, l.nach.ort].sort()].join('|');

/** Die dringendsten Linien, Hin- und Rückrichtung immer zusammen, nach Reederei geordnet. */
export function faellig(linien, heute, hoechstens = 50) {
  const paare = Map.groupBy(linien.filter(imLauf), paar);
  const rang = [...paare.values()].map((ls) => ({ ls, wert: Math.max(...ls.map((l) => tageZwischen(zuletzt(l), heute) / abstand(l, heute))) }))
    .filter((p) => p.wert >= 0.4).sort((a, b) => b.wert - a.wert);
  const aus = [];
  for (const { ls } of rang) if (aus.length + ls.length <= hoechstens) aus.push(...ls);
  return aus.sort((a, b) => paar(a).localeCompare(paar(b)));
}

// ---------- Sommerfahrplan ----------

/** Fehlt der Fahrplan für die nächste Hauptreisezeit? Geschaut wird auf eine Woche Mitte Juli. */
export function sommerOffen(l, heute) {
  const jahr = Number(heute.slice(0, 4)) + (heute.slice(5) > '07-31' ? 1 : 0);
  if (l.fusspassagiere === false) return false;
  const [montag, sonntag] = [`${jahr}-07-12`, `${jahr}-07-18`];
  for (const abfahrten of [l.abfahrten, l.spaeter ?? []]) { // belegt und trotzdem kein Schiff: dann fährt in dieser Woche keines
    const { von, bis } = abfahrten.length ? belegt({ abfahrten }) : {};
    if (von && bis && von <= montag && bis >= sonntag) return false;
  }
  return !Array.from({ length: 7 }, (_, n) => datumPlus(montag, n)).some((t) => abfahrtenAm(l, t).some((a) => a.gesichert));
}
const SOMMER_TAGE = 28;
/** Reedereien, bei denen wieder nach dem Sommerfahrplan zu suchen ist: zuerst die am längsten nicht gefragten, dann die mit den meisten Linien. */
export function sommerSuche(linien, heute, hoechstens = 6) {
  return [...Map.groupBy(linien.filter((l) => imLauf(l) && sommerOffen(l, heute)), (l) => l.reederei)]
    .map(([reederei, offen]) => ({ reederei, linien: offen, seit: offen.map((l) => l.sommerGesucht ?? '').sort()[0] }))
    .filter((x) => !x.seit || tageZwischen(x.seit, heute) >= SOMMER_TAGE)
    .sort((a, b) => a.seit.localeCompare(b.seit) || b.linien.length - a.linien.length || a.reederei.localeCompare(b.reederei)).slice(0, hoechstens);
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

/** Passt der spätere Zeitraum zur Linie? Im Sommer fahren oft mehr Schiffe, darum darf die Zahl stärker abweichen. */
export function auffaelligSpaeter(alt, neu) {
  if (!neu.spaeter?.length || JSON.stringify(alt.spaeter) === JSON.stringify(neu.spaeter)) return [];
  const dann = { ...neu, abfahrten: neu.spaeter };
  if (alt.spaeter?.length) return auffaellig({ ...alt, abfahrten: alt.spaeter }, dann).map((f) => `später: ${f}`);
  const aus = []; const [a, n] = [proWoche(neu), proWoche(dann)];
  if (n > a * 4 || n < a / 2) aus.push(`später ${n} statt ${a} Abfahrten pro Woche`);
  if (Math.abs(mitte(dann) / mitte(neu) - 1) > 0.25) aus.push(`später Überfahrt ${Math.round(mitte(dann))} statt ${Math.round(mitte(neu))} Minuten`);
  return aus;
}

const SOMMERFELDER = ['spaeter', 'quellen', 'bemerkung'];
/**
 * Trägt gelesene Linien ein. Jede Änderung: { id, stand: 'gleich' | 'neu' | 'unklar', …Felder }.
 * Dazu kommt die Suche nach dem Sommerfahrplan: { id, stand: 'sommer', spaeter, quellen } trägt ihn ein und lässt den heutigen Fahrplan stehen,
 * { reederei, stand: 'sommer-offen', grund } heisst: gesucht und nichts gefunden.
 * «neu» ersetzt nur die genannten Felder. Auffälliges braucht «bestaetigt» mit der Begründung, sonst bleibt der alte Stand.
 */
export function trageNach(linien, aenderungen, heute) {
  const bericht = { gleich: [], neu: [], unklar: [], abgelehnt: [], sommer: [], sommerOffen: [] };
  const tabelle = new Map(linien.map((l) => [l.id, l]));
  const fremd = fremdeQuellen(linien);
  const ohneVergangenes = (l) => { const s = l.spaeter?.filter((a) => !(a?.bis < heute)); if (s?.length) l.spaeter = s; else delete l.spaeter; return l; };
  for (const { id, stand, bestaetigt, ...angaben } of ohneEszett(aenderungen)) {
    const alt = tabelle.get(id);
    const nein = (...gruende) => bericht.abgelehnt.push({ id: id ?? angaben.reederei ?? '?', gruende });
    if (stand === 'sommer-offen') {
      const offen = [...tabelle.values()].filter((l) => l.reederei === angaben.reederei && sommerOffen(l, heute));
      if (id || !linien.some((l) => l.reederei === angaben.reederei)) { nein('unbekannte Reederei'); continue; }
      for (const l of offen) tabelle.set(l.id, { ...l, sommerGesucht: heute });
      bericht.sommerOffen.push({ reederei: angaben.reederei, grund: angaben.grund ?? '' }); continue;
    }
    if (!alt) { nein('unbekannte Linie'); continue; }
    if (stand === 'unklar') { tabelle.set(id, { ...alt, versucht: heute }); bericht.unklar.push({ id, grund: angaben.grund ?? '' }); continue; }
    if (stand === 'gleich') { const { versucht, ...rest } = alt; tabelle.set(id, ohneVergangenes({ ...rest, gelesen: heute })); bericht.gleich.push({ id }); continue; }
    if (stand === 'sommer') {
      const andere = Object.keys(angaben).filter((f) => f !== 'grund' && !SOMMERFELDER.includes(f));
      if (andere.length) { nein(`Feld ${andere.join(', ')} lässt sich mit «sommer» nicht ändern`); continue; }
      if (!Array.isArray(angaben.spaeter) || !angaben.spaeter.some((a) => !(a?.bis < heute))) { nein('Sommerfahrplan ohne Abfahrten'); continue; }
      const dazu = (angaben.quellen ?? []).filter((q) => !alt.quellen.some((x) => x.url === q?.url));
      const neu = ohneVergangenes({ ...alt, spaeter: angaben.spaeter, bemerkung: angaben.bemerkung ?? alt.bemerkung, quellen: [...dazu, ...alt.quellen].slice(0, 8), sommerGesucht: heute });
      const fehler = maengel(neu); if (!fehler.length) fehler.push(...fremd(neu).map((h) => `unbekannte Quelle ${h}`));
      if (!dazu.length && !angaben.quellen?.length) fehler.push('Quelle für den Sommerfahrplan fehlt');
      const fragen = fehler.length ? [] : auffaelligSpaeter(alt, neu);
      if (fehler.length || (fragen.length && !bestaetigt)) { nein(...fehler, ...fragen.map((f) => `nochmals ansehen: ${f}`)); continue; }
      tabelle.set(id, neu); bericht.sommer.push({ id, fragen, bestaetigt }); continue;
    }
    if (stand !== 'neu') { nein(`Stand «${stand}» gibt es nicht`); continue; }
    const andere = Object.keys(angaben).filter((f) => f !== 'grund' && !FELDER.includes(f));
    if (andere.length) { nein(`Feld ${andere.join(', ')} lässt sich hier nicht ändern`); continue; }
    const { versucht, ...neu } = { ...alt, ...Object.fromEntries(FELDER.filter((f) => f in angaben).map((f) => [f, angaben[f]])), gelesen: heute };
    for (const f of ['saisonBis', 'ausfall']) if (!neu[f]?.length) delete neu[f];
    if (neu.ausfall) neu.ausfall = neu.ausfall.filter((t) => t >= heute);
    if (Array.isArray(neu.spaeter) || neu.spaeter === null) ohneVergangenes(neu);
    const fehler = maengel(neu); if (!fehler.length) fehler.push(...fremd(neu).map((h) => `unbekannte Quelle ${h}`));
    const fragen = fehler.length ? [] : [...auffaellig(alt, neu), ...auffaelligSpaeter(alt, neu)];
    if (fehler.length || (fragen.length && !bestaetigt)) { nein(...fehler, ...fragen.map((f) => `nochmals ansehen: ${f}`)); continue; }
    tabelle.set(id, neu); bericht.neu.push({ id, felder: FELDER.filter((f) => JSON.stringify(alt[f]) !== JSON.stringify(neu[f])), fragen, bestaetigt });
  }
  return { linien: linien.map((l) => tabelle.get(l.id)), bericht };
}
