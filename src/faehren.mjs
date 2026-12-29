// Fähren: eigener Fahrplan (daten/faehren.json), weil der Fahrplandienst die meisten Linien nicht kennt.
// Verkettet Zug, Weg zum Hafen, Check-in, Überfahrt und Weiterfahrt zu einer Verbindung.
import FAEHREN from '../daten/faehren.json' with { type: 'json' };
import ANSCHLUSSLISTE from '../daten/anschluesse.json' with { type: 'json' };
import { distanzKm, gebietVon, LANDNAMEN } from './land.mjs';
import { ortszeitNachUtc, ortszeit, datumPlus, tageZwischen } from './zeit.mjs';

const MIN = 60000;
/** Die Tabelle, mit der das Programm ausgeliefert ist. Im Betrieb kann nimmTabelle eine neuere einsetzen. */
export const GRUNDTABELLE = FAEHREN;
export let LINIEN = [];
const ANSCHLUESSE = ANSCHLUSSLISTE;
export const linieMit = (id) => LINIEN.find((l) => l.id === id);

export const transferMin = (hafen) => hafen.transferMin ?? 45;
export const checkinMin = (l) => l.checkinMin ?? 60;
export const VONBORD_MIN = 20;

const punkt = (h) => ({ lat: h.lat, lon: h.lon, land: h.land });
const halt = (h) => (h.bahnhof ? { ...h.bahnhof, land: h.land } : { name: h.ort, ...punkt(h) });
const gebiet = (h) => gebietVon(punkt(h));
const fahrplan = (l) => l.abfahrten.length > 0;

const ohneKlammer = (name) => name.replace(/ \(.*\)/, '');
const INSELNAMEN = {
  Bastia: ['Korsika', 'Corse'], Ajaccio: ['Korsika', 'Corse'], Cagliari: ['Sardinien', 'Sardegna'], Olbia: ['Sardinien', 'Sardegna'], 'Palma de Mallorca': ['Mallorca', 'Palma', 'Balearen'],
  Mahón: ['Menorca', 'Maó'], Ibiza: ['Eivissa', 'Balearen'], Visby: ['Gotland'], Tórshavn: ['Färöer', 'Torshavn'], 'Seyðisfjörður': ['Island', 'Seydisfjördur', 'Seydisfjordur'], Durrës: ['Albanien', 'Durres'],
  Valletta: ['Malta'], Lerwick: ['Shetland'], Kirkwall: ['Orkney'], 'Tanger Ville': ['Marokko'], Tanger: ['Marokko'], Tunis: ['Tunesien'], Kopenhagen: ['Copenhagen'], Klaipeda: ['Klaipėda'],
};
/** Häfen ohne Bahnhof oder jenseits des Meers, damit sie als Start und Ziel wählbar sind. */
export let HAFENORTE = [];
const hafenorte = () => [...new Map(LINIEN.filter(fahrplan).flatMap((l) => [l.von, l.nach]).filter((h) => !h.bahnhof || gebiet(h) !== 'KONTINENT')
  .map((h) => [ohneKlammer(h.ort), { art: 'stadt', name: ohneKlammer(h.ort), zusatz: `Fährhafen, ${LANDNAMEN[h.land] ?? h.land}`, namen: [ohneKlammer(h.ort), h.ort, ...(INSELNAMEN[ohneKlammer(h.ort)] ?? [])], b: { l: h.land, y: halt(h).lat, x: halt(h).lon, tz: h.tz } }])).values()];

export function nimmTabelle(tabelle) {
  LINIEN = tabelle.filter((l) => l.fusspassagiere !== false);
  HAFENORTE = hafenorte();
}
nimmTabelle(GRUNDTABELLE);

// ---------- Fahrplan ----------

export const wochentag = (datum) => ((new Date(`${datum}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
const faehrtAm = (a, datum) => (!a.von || datum >= a.von) && (!a.bis || datum <= a.bis) && a.tage.includes(wochentag(datum));

/** Belegter Zeitraum einer Linie. null heisst: kein Anfang oder kein Ende belegt. */
export function belegt(l) {
  const rand = (feld, ende) => (l.abfahrten.some((a) => !a[feld]) ? null : l.abfahrten.map((a) => a[feld]).sort().at(ende));
  return { von: rand('von', 0), bis: rand('bis', -1) };
}

const VORLAUF_TAGE = 14;
const FEIERTAG = /-(12-2[456]|12-31|01-01)$/;
/**
 * Abfahrten an einem Tag. Liegt das Datum ausserhalb des belegten Zeitraums, gilt der gleiche Wochentag aus der nächsten belegten Woche als Muster.
 * «vom» nennt dann den Tag, von dem die Zeit stammt. l.spaeter ist ein weiterer belegter Zeitraum, meist der Sommerfahrplan. Dazwischen zählt, was näher liegt.
 */
export function abfahrtenAm(l, datum) {
  const { von, bis } = belegt(l);
  if (l.saisonBis && datum > l.saisonBis) return []; // Saisonlinie
  if (l.ausfall?.includes(datum)) return []; // einzelne Tage ohne Schiff
  if (von && tageZwischen(datum, von) > VORLAUF_TAGE) return []; // fährt dann noch nicht
  const spaeter = l.spaeter?.length ? belegt({ abfahrten: l.spaeter }) : null;
  const dann = spaeter && !(bis && datum <= bis) && (datum >= spaeter.von || (bis && tageZwischen(datum, spaeter.von) < tageZwischen(bis, datum)));
  const liste = dann ? l.spaeter : l.abfahrten;
  const { von: ab, bis: ende } = dann ? spaeter : { von, bis };
  const am = (tag) => liste.filter((a) => faehrtAm(a, tag));
  let muster = datum;
  if (ende && datum > ende) muster = datumPlus(datum, -7 * Math.ceil(tageZwischen(ende, datum) / 7));
  else if (ab && datum < ab) muster = datumPlus(datum, 7 * Math.ceil(tageZwischen(datum, ab) / 7));
  let treffer = am(muster);
  if (muster !== datum && !treffer.length && FEIERTAG.test(muster)) { // über die Festtage fehlen Schiffe: eine Woche weiter weg nachsehen
    const daneben = datumPlus(muster, datum > muster ? -7 : 7);
    if ((!ab || daneben >= ab) && (!ende || daneben <= ende)) { muster = daneben; treffer = am(muster); }
  }
  return treffer.map((a) => ({ ...a, gesichert: muster === datum && Boolean(a.von && a.bis), vom: muster === datum ? null : muster }));
}

// versatz: Tage zwischen dem abgefragten und dem echten Reisetag (bei geschätztem Zugfahrplan)
function abfahrtenUm(l, tag, versatz) {
  return abfahrtenAm(l, datumPlus(tag, versatz)).map((a) => ({
    ab: ortszeitNachUtc(tag, a.ab, l.von.tz), an: ortszeitNachUtc(datumPlus(tag, a.anTag), a.an, l.nach.tz), gesichert: a.gesichert, vom: a.vom,
  }));
}

const SUCHTAGE = 9;
/** Nächste Abfahrt ab einem Zeitpunkt, oder rückwärts die letzte Überfahrt mit Ankunft bis dahin. */
export function naechste(l, zeit, { versatz = 0, rueckwaerts = false } = {}) {
  const heute = ortszeit(zeit.toISOString(), rueckwaerts ? l.nach.tz : l.von.tz).datum;
  for (let n = 0; n < SUCHTAGE; n += 1) {
    const am = abfahrtenUm(l, datumPlus(heute, rueckwaerts ? -n : n), versatz);
    const passend = am.filter((a) => (rueckwaerts ? a.an <= zeit : a.ab >= zeit)).sort((a, b) => a.ab - b.ab);
    if (passend.length) return rueckwaerts ? passend.at(-1) : passend[0];
  }
  return null;
}

// ---------- Linien auswählen ----------

// Mittleres Tempo über Land. Im Baltikum und auf dem Balkan sind Bahn und Bus langsam.
const LANGSAM = new Set(['EE', 'LV', 'LT', 'AL', 'ME', 'BA', 'MK', 'GR', 'TR', 'BG', 'RO', 'RS', 'HR', 'MA', 'TN', 'IS']);
const tempo = (a, b) => (LANGSAM.has(a.land) || LANGSAM.has(b.land) ? 45 : gebietVon(a) === 'KONTINENT' ? 80 : 50);
const landweg = (a, b) => (distanzKm(a, b) / tempo(a, b)) * 60;
const OHNE_BAHN_MIN = 240; // Zuschlag für Festlandhäfen ohne Bahnhof
const ohneBahn = (h) => (gebiet(h) === 'KONTINENT' && (!h.bahnhof || /bus/i.test(h.bahnhof.name)) ? OHNE_BAHN_MIN : 0);
const UNKLAR_MIN = 600; // Abzug, wenn nicht belegt ist, ob Reisende ohne Fahrzeug mitdürfen

function ueberfahrtMin(l) {
  const a = l.abfahrten[0];
  return (ortszeitNachUtc(datumPlus('2027-01-20', a.anTag), a.an, l.nach.tz) - ortszeitNachUtc('2027-01-20', a.ab, l.von.tz)) / MIN;
}

/** Mittlere Wartezeit in der Reisewoche. Unendlich, wenn die Linie dann nicht fährt. */
function wartezeit(l, datum) {
  let zahl = 0;
  for (let n = 0; n < 7; n += 1) zahl += abfahrtenAm(l, datumPlus(datum, n)).length;
  return zahl ? 5040 / zahl : Infinity;
}

/** Ketten aus einer oder zwei Fähren, die von A nach B führen, nach geschätzter Reisezeit geordnet. */
export function ketten(von, nach, { max = 6, datum = '2027-01-20' } = {}) {
  const lohnt = (l) => ueberfahrtMin(l) + wartezeit(l, datum) + transferMin(l.von) + checkinMin(l) + transferMin(l.nach) + (l.fusspassagiere ? 0 : UNKLAR_MIN) + ohneBahn(l.von) + ohneBahn(l.nach);
  const [start, ziel] = [gebietVon(von), gebietVon(nach)];
  const linien = LINIEN.filter(fahrplan);
  const erste = linien.filter((l) => gebiet(l.von) === start);
  let alle = erste.filter((l) => gebiet(l.nach) === ziel).map((l) => ({ linien: [l], schaetzung: landweg(von, halt(l.von)) + lohnt(l) + landweg(halt(l.nach), nach) }));
  if (!alle.length) {
    const letzte = linien.filter((l) => gebiet(l.nach) === ziel);
    alle = erste.flatMap((a) => letzte.filter((b) => gebiet(b.von) === gebiet(a.nach) && b.von.ort !== a.von.ort)
      .map((b) => ({ linien: [a, b], schaetzung: landweg(von, halt(a.von)) + lohnt(a) + landweg(halt(a.nach), halt(b.von)) + lohnt(b) + landweg(halt(b.nach), nach) })));
  }
  alle = alle.filter((k) => Number.isFinite(k.schaetzung)).sort((a, b) => a.schaetzung - b.schaetzung);
  // Ein Schiff, das den grössten Teil des Wegs abdeckt (Kiel–Oslo, Stockholm–Tallinn), bleibt immer: Die Schätzung über Land weiss nichts vom Meer
  const decktWeg = ({ linien: [l, zweite] }) => !zweite && distanzKm(von, halt(l.von)) + distanzKm(halt(l.nach), nach) < distanzKm(l.von, l.nach) / 4 + 30;
  if (start === ziel) { // Fähre freiwillig: nur, wenn sie nicht völlig abwegig ist
    const direkt = landweg(von, nach);
    const vorwaerts = (l) => distanzKm(l.nach, nach) < distanzKm(l.von, nach) && distanzKm(l.von, von) < distanzKm(l.nach, von);
    // Wer über das Meer nach Schweden oder England fährt, muss auch dorthin wollen
    const kueste = (o) => ({ SE: 'NORD', NO: 'NORD', GB: 'GB' })[o.land];
    const passt = (l) => vorwaerts(l) && (!kueste(l.von) || kueste(l.von) === kueste(von)) && (!kueste(l.nach) || kueste(l.nach) === kueste(nach));
    alle = alle.filter((k) => decktWeg(k) || (k.schaetzung < direkt * 1.6 + 720 && k.linien.every(passt)));
  }
  // Zuerst je Hafenpaar die beste Linie, dann mit weiteren Reedereien auffüllen
  const brauchbar = alle.filter((k) => decktWeg(k) || k.schaetzung < alle[0].schaetzung * 1.35 + 300).sort((a, b) => decktWeg(b) - decktWeg(a));
  const paar = (k) => k.linien.map((l) => `${l.von.ort}>${l.nach.ort}`).join('|');
  const beste = brauchbar.filter((k, i) => brauchbar.findIndex((x) => paar(x) === paar(k)) === i);
  return [...beste, ...brauchbar.filter((k) => !beste.includes(k))].slice(0, max);
}

// ---------- Verketten ----------

const iso = (d) => new Date(d).toISOString();
const stelle = (h, name) => ({ name, lat: h.lat, lon: h.lon, tz: h.tz });

function weg(l, richtung, ab, an) {
  const h = l[richtung];
  if (!h.bahnhof || !transferMin(h)) return [];
  const bahnhof = stelle({ ...h.bahnhof, tz: h.tz }, h.bahnhof.name);
  const terminal = stelle(h, hafenName(h));
  return [{ mode: 'TRANSFER', displayName: richtung === 'von' ? 'Weg zum Hafen' : 'Weg vom Hafen', hinweis: h.transferText ?? '', from: richtung === 'von' ? bahnhof : terminal, to: richtung === 'von' ? terminal : bahnhof, startTime: iso(ab), endTime: iso(an) }];
}

export function hafenName(h) {
  const terminal = (h.terminal ?? '').split(/[,(;]/)[0].trim();
  const ort = ohneKlammer(h.ort);
  return !terminal ? ort : terminal.includes(ort) ? terminal : `${ort}, ${terminal}`;
}

function ueberfahrt(l, f) {
  return [
    ...weg(l, 'von', +f.ab - (checkinMin(l) + transferMin(l.von)) * MIN, +f.ab - checkinMin(l) * MIN),
    { mode: 'FERRY', faehre: l.id, gesichert: f.gesichert, vom: f.vom, displayName: `Fähre ${l.reederei}`, agencyName: l.reederei, from: stelle(l.von, hafenName(l.von)), to: stelle(l.nach, hafenName(l.nach)), startTime: iso(f.ab), endTime: iso(f.an) },
    ...weg(l, 'nach', +f.an + VONBORD_MIN * MIN, +f.an + (VONBORD_MIN + transferMin(l.nach)) * MIN),
  ];
}

const NAH_KM = 5;
const beginn = (i) => Date.parse(i.legs[0]?.startTime);
const ende = (i) => Date.parse(i.legs.at(-1)?.endTime);
// Spät losfahren ist gut, aber jeder Umstieg wiegt so viel wie eine Stunde
const bequem = (i) => beginn(i) - 60 * MIN * (i.legs.filter((l) => l.mode !== 'WALK').length - 1);
const PUFFER_MIN = 60; // so viel Reserve vor dem Check-in ist erwünscht

// Strecken, zu denen der Fahrplandienst nichts weiss, wohl aber eine andere Quelle: spart Abfragen
const bekannt = (hafen, ort) => ANSCHLUESSE.find((x) => x.hafen === hafen.ort && distanzKm(x.ort, ort) < 25);
// Kein Anschluss im Fahrplan gefunden: Das Tool sagt es und nennt, was es über die Weiterreise weiss
function offenAb(hafen, ort, wo = 'Ziel', an = null) {
  const km = distanzKm(halt(hafen), ort);
  const strecke = wo === 'Ziel' ? `von ${hafen.ort} nach ${ort.name}` : `von ${ort.name} nach ${hafen.ort}`;
  const ab = ANSCHLUESSE.filter((x) => x.hafen === hafen.ort);
  let a = bekannt(hafen, ort);
  if (!a && wo === 'Ziel' && ort.land === 'GR' && km > 150) { // Inseln und der Süden: der Weg führt über Athen
    const athen = ab.find((x) => x.ort.name === 'Athen');
    if (athen) a = { ...athen, minuten: athen.minuten + 600, text: `Der Weg führt über Athen. ${athen.text} Such ab Athen neu, das Tool kennt ab dort viele Fähren.` };
  }
  const zeit = an && ortszeit(new Date(an).toISOString(), hafen.tz).zeit;
  const nacht = zeit && (zeit >= '19:00' || zeit < '06:00');
  const bisMorgen = nacht ? (31 - Number(zeit.slice(0, 2)) % 24) % 24 * 60 : 0;
  return {
    wo, strecke, minuten: (a ? a.minuten + a.wartenMin : Math.round(km * 1.2) + 240) + bisMorgen, quelle: a?.quelle ?? null,
    text: (nacht ? `Du kommst um ${zeit} Uhr an, plan in ${ohneKlammer(hafen.ort)} eine Übernachtung ein. ` : '') + (a ? `${a.text} Abfahrtszeiten habe ich keine, schau sie vor dem Kauf nach.` : `Für diese rund ${Math.round(km / 10) * 10} km habe ich keine Fahrzeiten gefunden. Schau vor dem Kauf, ob ein Bus oder Zug passt.`),
  };
}

async function vorwaerts(linien, { von, nach, zeit, versatz, fahrt, heikel }) {
  const zuWeit = (o) => distanzKm(o, nach) > distanzKm(von, nach) / 2; // ein Schiff, das auf halbem Weg endet, ist kein Vorschlag
  let ort = von;
  let t = zeit;
  const legs = [];
  let offen = null;
  for (const l of linien) {
    const ziel = halt(l.von);
    let nah = distanzKm(ort, ziel) < NAH_KM;
    const vorHafen = (transferMin(l.von) + checkinMin(l)) * MIN;
    let angebote = nah || (!legs.length && bekannt(l.von, von)) ? [] : await fahrt({ von: ort, nach: ziel, zeit: t });
    if (!nah && !angebote.length) { // zum ersten Hafen kennt der Fahrplan nichts: die Reise beginnt am Hafen
      if (legs.length) return [];
      offen = offenAb(l.von, von, 'Start');
      if (offen.minuten > 1500) return [];
      t = new Date(+t + offen.minuten * MIN);
      nah = true;
    }
    const frueheste = nah ? null : angebote.reduce((a, b) => (ende(b) < ende(a) ? b : a));
    const f = naechste(l, new Date((nah ? +t : ende(frueheste)) + vorHafen), { versatz });
    if (!f) return [];
    if (!nah) {
      const spaetestens = +f.ab - vorHafen - PUFFER_MIN * MIN;
      let wahl = angebote.filter((a) => ende(a) <= spaetestens).sort((a, b) => heikel(a) - heikel(b) || bequem(b) - bequem(a))[0] ?? frueheste;
      if (spaetestens - ende(wahl) > 180 * MIN) { // lieber später losfahren als lange am Hafen warten
        const spaeter = (await fahrt({ von: ort, nach: ziel, zeit: new Date(spaetestens), ankunft: true })).filter((a) => beginn(a) >= +t);
        if (spaeter.length) wahl = [...spaeter].sort((a, b) => heikel(a) - heikel(b) || bequem(b) - bequem(a))[0];
      }
      legs.push(...wahl.legs);
    }
    legs.push(...ueberfahrt(l, f));
    t = new Date(+f.an + (VONBORD_MIN + transferMin(l.nach)) * MIN);
    ort = halt(l.nach);
  }
  const mitOffen = (i, o = offen) => (o ? { ...i, offen: o } : i);
  if (distanzKm(ort, nach) < NAH_KM) return [mitOffen({ legs })];
  const weiter = bekannt(linien.at(-1).nach, nach) ? [] : await fahrt({ von: ort, nach, zeit: t });
  if (!weiter.length) return offen || zuWeit(ort) ? [] : [mitOffen({ legs }, offenAb(linien.at(-1).nach, nach, 'Ziel', +t))];
  return weiter.slice(0, 2).map((w) => mitOffen({ legs: [...legs, ...w.legs] }));
}

async function rueckwaerts(linien, { von, nach, zeit, versatz, fahrt, heikel }) {
  const zuWeit = (o) => distanzKm(o, nach) > distanzKm(von, nach) / 2;
  let ort = nach;
  let t = zeit;
  let offen = null;
  let legs = [];
  for (const l of [...linien].reverse()) {
    const start = halt(l.nach);
    const nah = distanzKm(ort, start) < NAH_KM;
    const nachHafen = (VONBORD_MIN + transferMin(l.nach)) * MIN;
    let wahl = null;
    if (!nah) {
      const angebote = ort === nach && bekannt(l.nach, nach) ? [] : await fahrt({ von: start, nach: ort, zeit: t, ankunft: true });
      if (angebote.length) wahl = angebote.reduce((a, b) => (beginn(b) > beginn(a) ? b : a));
      else if (ort === nach && !zuWeit(start)) { offen = offenAb(l.nach, nach); t = new Date(+t - offen.minuten * MIN); }
      else return [];
    }
    const f = naechste(l, new Date((wahl ? beginn(wahl) : +t) - nachHafen), { versatz, rueckwaerts: true });
    if (!f) return [];
    legs = [...ueberfahrt(l, f), ...(wahl?.legs ?? []), ...legs];
    t = new Date(+f.ab - (checkinMin(l) + transferMin(l.von) + PUFFER_MIN) * MIN);
    ort = halt(l.von);
  }
  const mitOffen = (i) => (offen ? { ...i, offen } : i);
  if (distanzKm(von, ort) < NAH_KM) return [mitOffen({ legs })];
  const anreise = await fahrt({ von, nach: ort, zeit: t, ankunft: true });
  if (!anreise.length && !offen) return [{ legs, offen: offenAb(linien[0].von, von, 'Start') }];
  return [...anreise].sort((a, b) => heikel(a) - heikel(b) || bequem(b) - bequem(a)).slice(0, 2).map((w) => mitOffen({ legs: [...w.legs, ...legs] }));
}

/**
 * heikel: 1, wenn ein Umstieg in der Anreise zu knapp ist, sonst 0.
 * Rohe Verbindungen mit Fähre, im gleichen Aufbau wie vom Fahrplandienst.
 */
export async function sucheMitFaehre({ von, nach, zeit, ankunft, versatz = 0, fahrt, heikel = () => 0 }) {
  const wahl = ketten(von, nach, { datum: datumPlus(ortszeit(zeit.toISOString(), von.tz).datum, versatz - (ankunft ? 4 : 0)) });
  const teile = await Promise.all(wahl.map((k) => (ankunft ? rueckwaerts : vorwaerts)(k.linien, { von, nach, zeit, versatz, fahrt, heikel })));
  return teile.flat();
}
