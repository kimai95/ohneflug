// Fähren: eigener Fahrplan (daten/faehren.json), weil der Fahrplandienst die meisten Linien nicht kennt.
// Verkettet Zug, Weg zum Hafen, Check-in, Überfahrt und Weiterfahrt zu einer Verbindung.
import FAEHREN from '../daten/faehren.json' with { type: 'json' };
import ANSCHLUSSLISTE from '../daten/anschluesse.json' with { type: 'json' };
import { distanzKm, gebietVon, griechisch, LANDNAMEN } from './land.mjs';
import { ortszeitNachUtc, ortszeit, datumPlus, tageZwischen } from './zeit.mjs';
import { strapazen, aufwand, brauchtHotel, ausgeruht, mitHotel, amMorgen } from './naechte.mjs';

const MIN = 60000;
const NAH_KM = 5;
const TUERKEI_KM = 200;
const ISTANBUL = { lat: 41, lon: 29 }; // vom Balkan her ist der Landweg über Istanbul kürzer als jeder Umweg über Italien
/** Die Tabelle, mit der das Programm ausgeliefert ist. Im Betrieb kann nimmTabelle eine neuere einsetzen. */
export const GRUNDTABELLE = FAEHREN;
export let LINIEN = [];
const ANSCHLUESSE = ANSCHLUSSLISTE;
export const linieMit = (id) => LINIEN.find((l) => l.id === id);

export const transferMin = (hafen) => hafen.transferMin ?? 45;
const KURZE_FAHRT_MIN = 180;
const kurz = new WeakMap(); // je Linie nur einmal rechnen
const kurzeFahrt = (l) => kurz.get(l) ?? kurz.set(l, l.abfahrten.length > 0 && l.abfahrten.every((a) => dauerMin(l, a) <= KURZE_FAHRT_MIN)).get(l);
/** Nennt die Reederei keine Frist, rechnet das Tool mit einer Stunde, bei kurzen Fahrten zu einer Insel mit einer halben. */
export const checkinMin = (l) => l.checkinMin ?? (kurzeFahrt(l) ? 30 : 60);
export const VONBORD_MIN = 20;

const punkt = (h) => ({ lat: h.lat, lon: h.lon, land: h.land });
// Ohne Bahnhof beim Hafen führt der Weg mit dem Bus dorthin
const halt = (h) => (h.bahnhof ? { ...h.bahnhof, land: h.land, tz: h.tz, ...(/bus/i.test(h.bahnhof.name) ? { linienbus: true } : {}) } : { name: h.ort, ...punkt(h), tz: h.tz, linienbus: true });
const gebiet = (h) => gebietVon(punkt(h));
const fahrplan = (l) => l.abfahrten.length > 0;

const ohneKlammer = (name) => name.replace(/ \(.*\)/, '');
const INSELNAMEN = {
  'L’Île-Rousse': ['Ile Rousse', 'Île-Rousse', 'Korsika', 'Corse'], Propriano: ['Korsika', 'Corse'], 'Porto-Vecchio': ['Korsika', 'Corse'], Bonifacio: ['Korsika', 'Corse'],
  'Golfo Aranci': ['Sardinien', 'Sardegna'], 'Santa Teresa Gallura': ['Sardinien', 'Sardegna'], 'Porto Torres': ['Sardinien', 'Sardegna'], Ciutadella: ['Menorca', 'Ciudadela', 'Balearen'],
  Bastia: ['Korsika', 'Corse'], Ajaccio: ['Korsika', 'Corse'], Cagliari: ['Sardinien', 'Sardegna'], Olbia: ['Sardinien', 'Sardegna'], 'Palma de Mallorca': ['Mallorca', 'Palma', 'Balearen'],
  Mahón: ['Menorca', 'Maó'], Ibiza: ['Eivissa', 'Balearen'], Visby: ['Gotland'], Tórshavn: ['Färöer', 'Torshavn'], 'Seyðisfjörður': ['Island', 'Seydisfjördur', 'Seydisfjordur'], Durrës: ['Albanien', 'Durres'],
  Valletta: ['Malta'], Lerwick: ['Shetland'], Kirkwall: ['Orkney'], 'Tanger Ville': ['Marokko'], Tanger: ['Marokko'], Tunis: ['Tunesien'], Kopenhagen: ['Copenhagen'], Klaipeda: ['Klaipėda'],
  Supetar: ['Brač'], Sobra: ['Mljet'], 'Polače': ['Mljet'], Preko: ['Ugljan'], Sali: ['Dugi Otok'], Ubli: ['Lastovo'], 'Mali Lošinj': ['Lošinj'], Novalja: ['Pag'],
  Portoferraio: ['Elba'], Favignana: ['Ägadische Inseln', 'Egadi'], Lipari: ['Liparische Inseln', 'Äolische Inseln'], 'Santa Marina Salina': ['Salina'], 'Mġarr': ['Gozo', 'Mgarr'],
  Mytilini: ['Lesbos'], Poros: ['Kefalonia'], 'Insel Poros': ['Poros'], Sami: ['Kefalonia'], Syros: ['Ermoupoli'], Formentera: ['Balearen'], Arrecife: ['Lanzarote'],
  Jersey: ['Kanalinseln', 'St Helier'], Guernsey: ['Kanalinseln', 'St Peter Port'], Douglas: ['Isle of Man', 'Insel Man'], 'St Mary’s': ['Scilly', 'Scilly-Inseln', 'Isles of Scilly'],
  'Le Palais': ['Belle-Île'], 'San Domino': ['Tremiti', 'Tremiti-Inseln'], 'Rogač': ['Šolta'], Merag: ['Cres'], 'La Maddalena': ['Maddalena'], 'Mišnjak': ['Rab'], Carloforte: ['San Pietro'], Algier: ['Alger', 'Algiers'],
};
// Heisst der Hafen anders als die Insel, steht sie in der Auswahl dabei
const AUF_INSEL = {
  BRAC: 'auf Brač', MLJET: 'auf Mljet', LASTOVO: 'auf Lastovo', UGLJAN: 'auf Ugljan', DUGIOTOK: 'auf Dugi Otok', LOSINJ: 'auf Lošinj', HVAR: 'auf Hvar', KORCULA: 'auf Korčula',
  KORSIKA: 'auf Korsika', SARDINIEN: 'auf Sardinien', ELBA: 'auf Elba', SALINA: 'auf Salina', MALLORCA: 'auf Mallorca', MENORCA: 'auf Menorca', GOZO: 'auf Gozo', TREMITI: 'auf Tremiti', SOLTA: 'auf Šolta', RAB: 'auf Rab', SANPIETRO: 'auf San Pietro', KANAREN: 'auf den Kanaren',
  KRETA: 'auf Kreta', LESBOS: 'auf Lesbos', KEFALONIA: 'auf Kefalonia', THASOS: 'auf Thasos', GOTLAND: 'auf Gotland', SHETLAND: 'auf Shetland', ORKNEY: 'auf Orkney', SCILLY: 'auf den Scilly-Inseln', 'BELLE-ILE': 'auf Belle-Île',
};
const hafenZusatz = (h) => { const wo = h.ort === 'Merag' ? 'auf Cres' /* mit Lošinj durch eine Brücke verbunden */ : AUF_INSEL[gebiet(h)]; return `Fährhafen${wo && !wo.endsWith(` ${ohneKlammer(h.ort)}`) ? ` ${wo}` : ''}${LANDNAMEN[h.land] === h.ort ? '' : `, ${LANDNAMEN[h.land] ?? h.land}`}`; };
/** Häfen ohne Bahnhof oder jenseits des Meers, damit sie als Start und Ziel wählbar sind. */
export let HAFENORTE = [];
const hafenorte = () => [...new Map(LINIEN.filter(fahrplan).flatMap((l) => [l.von, l.nach]).filter((h) => !h.bahnhof || gebiet(h) !== 'KONTINENT')
  .map((h) => [ohneKlammer(h.ort), { art: 'stadt', name: ohneKlammer(h.ort), zusatz: hafenZusatz(h), namen: [ohneKlammer(h.ort), h.ort, ...(INSELNAMEN[ohneKlammer(h.ort)] ?? [])], b: { l: h.land, y: halt(h).lat, x: halt(h).lon, tz: h.tz } }])).values()];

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
 * «vom» nennt dann den Tag, von dem die Zeit stammt. l.lueckenlos: Die Reederei nennt jede Abfahrt einzeln, vor der ersten fährt also keine. l.spaeter ist ein weiterer belegter Zeitraum, meist der Sommerfahrplan. Dazwischen zählt, was näher liegt.
 */
export function abfahrtenAm(l, datum) {
  const { von, bis } = belegt(l);
  if (l.saisonBis && datum > l.saisonBis) return []; // Saisonlinie
  if (l.ausfall?.includes(datum)) return []; // einzelne Tage ohne Schiff
  if (von && tageZwischen(datum, von) > (l.lueckenlos ? 0 : VORLAUF_TAGE)) return []; // fährt dann noch nicht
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
const LANGSAM = new Set(['EE', 'LV', 'LT', 'AL', 'ME', 'BA', 'MK', 'GR', 'TR', 'BG', 'RO', 'RS', 'HR', 'MA', 'TN', 'DZ', 'IS']);
const tempo = (a, b) => (LANGSAM.has(a.land) || LANGSAM.has(b.land) ? 45 : gebietVon(a) === 'KONTINENT' ? 80 : 50);
const landweg = (a, b) => (distanzKm(a, b) / tempo(a, b)) * 60;
const OHNE_BAHN_MIN = 240; // Zuschlag für Festlandhäfen ohne Bahnhof
const ohneBahn = (h) => (gebiet(h) === 'KONTINENT' && (!h.bahnhof || /bus/i.test(h.bahnhof.name)) ? OHNE_BAHN_MIN : 0);
const UNKLAR_MIN = 600; // Abzug, wenn nicht belegt ist, ob Reisende ohne Fahrzeug mitdürfen

// Die Zeitzone bestimmen dauert lange, darum nur einmal je Zone. Für die Schätzung genügt der Unterschied im Winter.
const mitternacht = new Map();
const nullUhr = (tz) => mitternacht.get(tz) ?? mitternacht.set(tz, ortszeitNachUtc('2027-01-20', '00:00', tz) / MIN).get(tz);
const uhrMin = (zeit) => Number(zeit.slice(0, 2)) * 60 + Number(zeit.slice(3, 5));
const dauerMin = (l, a) => a.anTag * 1440 + uhrMin(a.an) - uhrMin(a.ab) + nullUhr(l.nach.tz) - nullUhr(l.von.tz);

/** Mittlere Überfahrt und Wartezeit in der Reisewoche. Unendlich, wenn die Linie dann nicht fährt. */
function schiffszeit(l, datum) {
  const woche = Array.from({ length: 7 }, (_, n) => abfahrtenAm(l, datumPlus(datum, n))).flat();
  return woche.length ? (woche.reduce((s, a) => s + dauerMin(l, a), 0) + 5040) / woche.length : Infinity;
}

/** Ketten aus einer bis drei Fähren, die von A nach B führen, nach geschätzter Reisezeit geordnet. */
export function ketten(von, nach, { max = 6, datum = '2027-01-20' } = {}) {
  const lohnt = (l) => schiffszeit(l, datum) + transferMin(l.von) + checkinMin(l) + transferMin(l.nach) + (l.fusspassagiere ? 0 : UNKLAR_MIN) + ohneBahn(l.von) + ohneBahn(l.nach);
  const zwischen = (a, b) => { const x = dazwischen(a, b); return x ? x.minuten + x.wartenMin : landweg(halt(a), halt(b)); };
  const fahrend = LINIEN.filter((l) => fahrplan(l) && Number.isFinite(schiffszeit(l, datum)));
  // Kennt die Tabelle für diese Woche den Fahrplan einer Reederei, sind die Richtwerte einer anderen auf der gleichen Strecke überflüssig
  const strecke = (l) => `${l.von.ort}>${l.nach.ort}`;
  const richtwert = new Map(fahrend.map((l) => [l, Array.from({ length: 7 }, (_, n) => abfahrtenAm(l, datumPlus(datum, n))).flat().every((a) => a.vom)]));
  const belegte = new Set(fahrend.filter((l) => !richtwert.get(l)).map(strecke));
  const linien = fahrend.filter((l) => !richtwert.get(l) || !belegte.has(strecke(l)));
  // Türkische Häfen zählen für sich: Über sie geht es nur auf die griechischen Inseln, nicht zurück nach Westeuropa
  const seite = (h) => (h.land === 'TR' ? 'TR' : gebiet(h));
  const verbinde = (start, ziel) => {
    const erste = linien.filter((l) => seite(l.von) === start);
    const letzte = linien.filter((l) => seite(l.nach) === ziel);
    const eins = erste.filter((l) => seite(l.nach) === ziel).map((l) => ({ linien: [l], schaetzung: landweg(von, halt(l.von)) + lohnt(l) + landweg(halt(l.nach), nach) }));
    if (eins.length) return eins;
    const zwei = erste.flatMap((a) => letzte.filter((b) => seite(b.von) === seite(a.nach) && b.von.ort !== a.von.ort)
      .map((b) => ({ linien: [a, b], schaetzung: landweg(von, halt(a.von)) + lohnt(a) + zwischen(a.nach, b.von) + lohnt(b) + landweg(halt(b.nach), nach) })));
    if (zwei.length) return zwei;
    // Drei Schiffe, etwa nach Kastellorizo: Italien–Griechenland, Piräus–Rhodos und das kleine zur Insel
    const nachSeite = Map.groupBy(linien, (l) => seite(l.nach));
    return letzte.flatMap((c) => (nachSeite.get(seite(c.von)) ?? []).filter((b) => ![start, ziel, seite(c.von)].includes(seite(b.von)))
      .flatMap((b) => (nachSeite.get(seite(b.von)) ?? []).filter((a) => seite(a.von) === start)
        .map((a) => ({ linien: [a, b, c], schaetzung: landweg(von, halt(a.von)) + lohnt(a) + zwischen(a.nach, b.von) + lohnt(b) + zwischen(b.nach, c.von) + lohnt(c) + landweg(halt(c.nach), nach) }))));
  };
  let [start, ziel] = [gebietVon(von), gebietVon(nach)];
  // Fährt zur griechischen Insel gerade nichts, geht es wenigstens bis zum Festland
  if (griechisch(ziel) && !linien.some((l) => seite(l.nach) === ziel)) ziel = 'GR';
  if (griechisch(start) && !linien.some((l) => seite(l.von) === start)) start = 'GR';
  // Von und zu der türkischen Küste führt der kurze Weg über die griechischen Inseln
  const kueste = (ort) => ort.land === 'TR' && linien.some((l) => [l.von, l.nach].some((h) => h.land === 'TR' && distanzKm(h, ort) < TUERKEI_KM));
  const ueberInseln = (ort, anderer, g) => ort.land === 'TR' && anderer.land !== 'TR' && (griechisch(g) || (kueste(ort) && distanzKm(anderer, ISTANBUL) > 1000));
  const tuerkei = [ueberInseln(von, nach, ziel) ? 'TR' : start, ueberInseln(nach, von, start) ? 'TR' : ziel];
  let alle = tuerkei.includes('TR') ? verbinde(...tuerkei) : [];
  if (alle.length) [start, ziel] = tuerkei;
  else alle = verbinde(start, ziel);
  alle = alle.sort((a, b) => a.schaetzung - b.schaetzung);
  // Ein Schiff, das den grössten Teil des Wegs abdeckt (Kiel–Oslo, Stockholm–Tallinn), bleibt immer: Die Schätzung über Land weiss nichts vom Meer
  const decktWeg = ({ linien: [l, zweite] }) => !zweite && distanzKm(von, halt(l.von)) + distanzKm(halt(l.nach), nach) < distanzKm(l.von, l.nach) / 4 + 30;
  if (start === ziel) { // Fähre freiwillig: nur, wenn sie nicht völlig abwegig ist
    const direkt = landweg(von, nach);
    // Ein Schiff bis ins Ziel zählt auch, wenn sein Hafen weiter weg liegt als das Ziel (Salerno–Positano)
    const amZiel = (l) => distanzKm(l.nach, nach) < NAH_KM || distanzKm(l.von, von) < NAH_KM;
    const vorwaerts = (l) => amZiel(l) || (distanzKm(l.nach, nach) < distanzKm(l.von, nach) && distanzKm(l.von, von) < distanzKm(l.nach, von));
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

const SUCHWOCHEN = 45;
/**
 * Warum es an diesem Datum ohne Schiff nicht geht. pause: bis das nächste fährt, vorbei: danach ist noch kein Fahrplan bekannt,
 * ohne: die Linie steht in der Tabelle, aber ohne Fahrplan, keins: Zu dieser Insel steht keine Linie. null: Schiffe fahren, es liegt an etwas anderem.
 */
export function schiffsluecke(von, nach, datum) {
  const kette = (tag) => ketten(von, nach, { max: 1, datum: tag })[0];
  if (kette(datum)) return null;
  const zeig = (l) => ({ reederei: l.reederei, von: ohneKlammer(l.von.ort), nach: ohneKlammer(l.nach.ort), url: l.buchung });
  const [start, ziel] = [gebietVon(von), gebietVon(nach)];
  for (const [ort, g, linien] of [[nach, ziel, LINIEN.filter((l) => gebiet(l.nach) === ziel)], [von, start, LINIEN.filter((l) => gebiet(l.von) === start)]]) {
    if (g !== 'KONTINENT' && !linien.some(fahrplan)) return linien.length ? { art: 'ohne', ...zeig(linien[0]) } : { art: 'keins', ort: ort.name };
  }
  // Alle Schiffe über das Meer hierher ohne Fahrplan: Schiffe von Insel zu Insel helfen dann nicht (Malta und Gozo)
  const direkt = LINIEN.filter((l) => gebiet(l.von) === start && gebiet(l.nach) === ziel);
  if (direkt.length && !direkt.some(fahrplan)) return { art: 'ohne', ...zeig(direkt[0]) };
  const [hinaus, hinein] = [LINIEN.filter((l) => gebiet(l.von) === start && gebiet(l.nach) !== start), LINIEN.filter((l) => gebiet(l.nach) === ziel && gebiet(l.von) !== ziel)];
  const woche = (n) => { // erst schnell schauen, ob überhaupt etwas fährt
    const tag = datumPlus(datum, 7 * n);
    return [hinaus, hinein].every((liste) => liste.some((l) => Number.isFinite(schiffszeit(l, tag)))) ? kette(tag) : null;
  };
  const angabe = (k) => k.linien.find((l) => !Number.isFinite(schiffszeit(l, datum))) ?? k.linien[0];
  const tagMit = (l, ab, schritt) => {
    const tage = Array.from({ length: 36 }, (_, n) => datumPlus(ab, n * schritt));
    return tage.find((t) => abfahrtenAm(l, t).some((a) => a.gesichert)) ?? tage.find((t) => abfahrtenAm(l, t).length);
  };
  for (let n = 1; n <= SUCHWOCHEN; n += 1) {
    const k = woche(n);
    if (!k) continue;
    const l = angabe(k);
    const ab = tagMit(l, datumPlus(datum, 7 * (n - 1)), 1);
    const anreise = landweg(von, halt(k.linien[0].von)); // Minuten
    return { art: 'pause', ...zeig(l), ab, bis: l.saisonBis && l.saisonBis > ab ? l.saisonBis : null, suchtag: datumPlus(ab, -(anreise < 180 ? 0 : Math.ceil(anreise / 720))) };
  }
  for (let n = 1; n <= SUCHWOCHEN; n += 1) {
    const k = woche(-n);
    if (k) { const l = angabe(k); return { art: 'vorbei', ...zeig(l), bis: tagMit(l, datumPlus(datum, -7 * (n - 1)), -1) }; }
  }
  // Zur zweiten Insel fährt ein Schiff, nur für den Weg zur ersten fehlt der Fahrplan (Gozo über Malta)
  const fehlt = hinaus.find((l) => !fahrplan(l) && hinein.some((x) => gebiet(x.von) === gebiet(l.nach))) ?? hinein.find((l) => !fahrplan(l) && hinaus.some((x) => gebiet(x.nach) === gebiet(l.von)));
  return fehlt ? { art: 'ohne', ...zeig(fehlt) } : null;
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

const WEITERWEG_KM = 500; // weiter vom Hafen weg hilft ein Vorschlag ohne Anschluss nicht
const zuFern = (hafen, ort) => !bekannt(hafen, ort) && distanzKm(halt(hafen), ort) > WEITERWEG_KM;
const beginn = (i) => Date.parse(i.legs[0]?.startTime);
const ende = (i) => Date.parse(i.legs.at(-1)?.endTime);
// Spät losfahren ist gut, aber jeder Umstieg wiegt so viel wie eine Stunde
const bequem = (i) => beginn(i) - 60 * MIN * (i.legs.filter((l) => l.mode !== 'WALK').length - 1);
// Zuerst was sicher klappt, dann ohne Nacht auf Bahnsteigen, dann was bequem ist
const nachRuhe = (heikel) => (a, b) => heikel(a) - heikel(b) || strapazen(a) - strapazen(b) || bequem(b) - bequem(a);
const LANGE_WARTEN_MIN = 30 * 60; // mehr als eine Nacht im Hafenort ist zu viel
const RESERVE_MIN = 120;
const RESERVE_ZUG_MIN = 30; // so viel darf der Zug zum Hafen mindestens verspätet sein, sonst nimmt das Tool das nächste Schiff
const VIEL_SPAETER_MIN = 360; // fährt das nächste erst so viel später, zeigt das Tool auch die knappe Reise, mit Warnung
const SPAETER_MIN = 240; // so lang ist das Fenster, in dem der Dienst Abfahrten sucht
const PUFFER_MIN = 60; // so viel Reserve vor dem Check-in ist erwünscht

// Strecken, zu denen der Fahrplandienst nichts weiss, wohl aber eine andere Quelle: spart Abfragen
const bekannt = (hafen, ort) => ANSCHLUESSE.filter((x) => x.hafen === hafen.ort && distanzKm(x.ort, ort) < 25).sort((a, b) => distanzKm(a.ort, ort) - distanzKm(b.ort, ort))[0];
/** Weg zwischen zwei Häfen über Land, etwa von Patras nach Piräus. Die Angaben gelten in beide Richtungen. */
const dazwischen = (a, b) => bekannt(a, halt(b)) ?? bekannt(b, halt(a));
/** Metro oder Stadtbus, die alle paar Minuten fahren: gehört zur Reise, ohne Abfahrtszeit. */
function imTakt(hafen, ort, richtung, zeit) {
  const x = bekannt(hafen, ort);
  if (!x?.takt) return null;
  const [stadt, bahnhof] = [{ name: ort.name, lat: ort.lat, lon: ort.lon, tz: ort.tz ?? hafen.tz }, stelle({ ...halt(hafen), tz: hafen.tz }, halt(hafen).name)];
  const [ab, an] = richtung === 'hin' ? [+zeit - x.minuten * MIN, +zeit] : [+zeit, +zeit + x.minuten * MIN];
  return { mode: 'TRANSFER', displayName: x.takt, hinweis: x.text, from: richtung === 'hin' ? stadt : bahnhof, to: richtung === 'hin' ? bahnhof : stadt, startTime: iso(ab), endTime: iso(an), minuten: x.minuten };
}
// Kein Anschluss im Fahrplan gefunden: Das Tool sagt es und nennt, was es über die Weiterreise weiss
function offenAb(hafen, ort, wo = 'Ziel', an = null, belegt = bekannt(hafen, ort)) {
  const km = distanzKm(halt(hafen), ort);
  const strecke = wo === 'Start' ? `von ${ort.name} nach ${hafen.ort}` : `von ${hafen.ort} nach ${ort.name}`;
  const ab = ANSCHLUESSE.filter((x) => x.hafen === hafen.ort);
  let a = belegt;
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

/** Erreicht auch ein späteres Schiff die gleiche Abfahrt des letzten, beginnt die Reise mit diesem: gleiche Ankunft, weniger lang unterwegs. */
function spaetestes(l, danach, erstes, versatz) {
  const letztes = (f) => { // Abfahrt des letzten Schiffs, dessen Hafen vom vorigen aus bekannt ist
    let ab = null; let von = l;
    for (const x of danach) {
      const nah = distanzKm(halt(von.nach), halt(x.von)) < NAH_KM;
      const landweg = nah ? null : dazwischen(von.nach, x.von);
      if (!nah && !landweg) break;
      const t = +f.an + (VONBORD_MIN + transferMin(von.nach)) * MIN;
      const weg = nah ? 0 : offenAb(von.nach, { ...halt(x.von), name: x.von.ort }, 'Mitte', t, landweg).minuten;
      f = naechste(x, new Date(t + (weg + transferMin(x.von) + checkinMin(x)) * MIN), { versatz });
      if (!f) return null;
      ab = +f.ab; von = x;
    }
    return ab;
  };
  const ziel = letztes(erstes);
  let f = erstes;
  for (let i = 0; i < 10 && ziel; i += 1) {
    const n = naechste(l, new Date(+f.ab + MIN), { versatz });
    if (!n || letztes(n) !== ziel) break;
    f = n;
  }
  return f;
}

/**
 * nurSicher: nur Anreisen ohne zu knappen Umstieg, notfalls mit einem späteren Schiff.
 * reserve: Minuten zwischen Zug und Schiff über das Nötige hinaus. verpasst(linien): Ohne Reserve ginge es viel früher.
 */
async function vorwaerts(linien, { von, nach, zeit, versatz, fahrt, heikel, nurSicher = false, reserve = RESERVE_ZUG_MIN, verpasst = () => {} }) {
  const zuWeit = (o) => distanzKm(o, nach) > Math.min(distanzKm(von, nach) / 2, WEITERWEG_KM); // ein Schiff, das auf halbem Weg endet, ist kein Vorschlag
  let ort = von;
  let t = zeit;
  const legs = [];
  let offen = null;
  for (const [nr, l] of linien.entries()) {
    const ziel = halt(l.von);
    let nah = distanzKm(ort, ziel) < NAH_KM;
    const vorHafen = (transferMin(l.von) + checkinMin(l)) * MIN;
    const takt = !nah && !nr ? imTakt(l.von, von, 'hin', t) : null;
    const landweg = nr && !nah ? dazwischen(linien[nr - 1].nach, l.von) : null;
    let angebote = nah || landweg || (!nr && bekannt(l.von, von)) ? [] : await fahrt({ von: ort, nach: ziel, zeit: t });
    if (nurSicher && angebote.length) {
      const sicher = angebote.filter((a) => !heikel(a));
      angebote = sicher.length ? sicher : (await fahrt({ von: ort, nach: ziel, zeit: new Date(+t + SPAETER_MIN * MIN) })).filter((a) => !heikel(a));
      if (!angebote.length) return [];
    }
    if (takt) { t = new Date(+t + takt.minuten * MIN); nah = true; }
    else if (landweg) { // von Hafen zu Hafen, dazu gibt es nur die Beschreibung
      if (offen) return []; // zwei Lücken in einer Reise sind kein Vorschlag
      offen = { ...offenAb(linien[nr - 1].nach, { ...ziel, name: ohneKlammer(l.von.ort) }, 'Mitte', +t, landweg), vor: l.id };
      t = new Date(+t + offen.minuten * MIN); nah = true;
    } else if (!nah && !angebote.length && nr) { // zwischen zwei Häfen kennt der Fahrplan nichts: eine Lücke mit geschätzter Zeit
      if (offen || distanzKm(halt(linien[nr - 1].nach), ziel) > WEITERWEG_KM) return [];
      offen = { ...offenAb(linien[nr - 1].nach, { ...ziel, name: ohneKlammer(l.von.ort) }, 'Mitte', +t), vor: l.id };
      t = new Date(+t + offen.minuten * MIN); nah = true;
    } else if (!nah && !angebote.length) { // zum ersten Hafen kennt der Fahrplan nichts: die Reise beginnt am Hafen
      offen = offenAb(l.von, von, 'Start');
      if (offen.minuten > 1500 || zuFern(l.von, von)) return [];
      t = new Date(+t + offen.minuten * MIN);
      nah = true;
    }
    const frueheste = nah ? null : angebote.reduce((a, b) => (ende(b) < ende(a) ? b : a));
    let f = naechste(l, new Date((nah ? +t : ende(frueheste) + reserve * MIN) + vorHafen), { versatz });
    if (!f) return [];
    const knapp = nah || !reserve ? null : naechste(l, new Date(ende(frueheste) + vorHafen), { versatz });
    if (knapp && +f.ab - knapp.ab > VIEL_SPAETER_MIN * MIN) verpasst(linien);
    if (linien[nr + 1]) f = spaetestes(l, linien.slice(nr + 1), f, versatz);
    if (takt) legs.push(imTakt(l.von, von, 'hin', new Date(+f.ab - vorHafen)));
    if (!nah) {
      const spaetestens = +f.ab - vorHafen - PUFFER_MIN * MIN;
      const rechtzeitig = angebote.filter((a) => ende(a) <= spaetestens).sort(nachRuhe(heikel));
      let wahl = rechtzeitig[0] ?? frueheste;
      let spaeter = [];
      if (spaetestens - ende(wahl) > 180 * MIN) { // lieber später losfahren als lange am Hafen warten
        spaeter = (await fahrt({ von: ort, nach: ziel, zeit: new Date(spaetestens), ankunft: true })).filter((a) => beginn(a) >= +t).sort(nachRuhe(heikel));
        if (spaeter.length && strapazen(spaeter[0]) <= strapazen(wahl)) wahl = spaeter[0]; // aber nicht auf Kosten einer Nacht
      }
      const zuFrueh = spaetestens - ende(wahl) > LANGE_WARTEN_MIN * MIN;
      if (gebiet(l.von) === 'KONTINENT' && (strapazen(wahl) || zuFrueh || brauchtHotel(wahl))) {
        // Fährt das Schiff nicht täglich, soll eine Verspätung unterwegs nicht die ganze Reise kosten
        const bis = spaetestens - (new Set(l.abfahrten.flatMap((a) => a.tage)).size < 7 ? RESERVE_MIN * MIN : 0);
        const gut = !strapazen(wahl) && !zuFrueh;
        const ruhig = await ausgeruht({ von: { ...ort, tz: ort.tz ?? l.von.tz }, nach: ziel, fruehestens: +t, spaetestens: bis, fahrt, heikel });
        if (gut) wahl = ruhig && aufwand(ruhig, bis) < aufwand(wahl, bis) ? ruhig : wahl;
        else wahl = ruhig ?? await mitHotel([...rechtzeitig, ...spaeter], { nach: ziel, spaetestens: bis, fahrt }) ?? (zuFrueh && spaeter[0] ? spaeter[0] : wahl);
      }
      legs.push(...wahl.legs);
    }
    legs.push(...ueberfahrt(l, f));
    t = new Date(+f.an + (VONBORD_MIN + transferMin(l.nach)) * MIN);
    ort = halt(l.nach);
  }
  const mitOffen = (i, o = offen) => (o ? { ...i, offen: o } : i);
  if (distanzKm(ort, nach) < NAH_KM) return [mitOffen({ legs })];
  const letzter = linien.at(-1).nach;
  const takt = imTakt(letzter, nach, 'her', t);
  if (takt) return [mitOffen({ legs: [...legs, takt] })];
  const weiter = bekannt(letzter, nach) ? [] : await ruhigWeiter(ort, nach, t, fahrt);
  if (!weiter.length) return offen || zuWeit(ort) ? [] : [mitOffen({ legs }, offenAb(letzter, nach, 'Ziel', +t))];
  return weiter.slice(0, 2).map((w) => mitOffen({ legs: [...legs, ...w.legs] }));
}

/** Die Weiterreise nach dem Schiff. Geht sie nur mitten durch die Nacht, dann lieber am Hafen oder in einer Stadt auf dem Weg schlafen. */
async function ruhigWeiter(ort, nach, zeit, fahrt) {
  const weiter = [...await fahrt({ von: ort, nach, zeit })].sort((a, b) => strapazen(a) - strapazen(b));
  if (!weiter.length || !strapazen(weiter[0])) return weiter;
  const da = ortszeit(zeit.toISOString(), ort.tz);
  const amHafen = () => amMorgen(ort, da.datum, { nach, fahrt });
  const ruhig = da.zeit >= '17:00' ? await amHafen() ?? await mitHotel(weiter, { nach, fahrt }) : await mitHotel(weiter, { nach, fahrt }) ?? await amHafen();
  return ruhig ? [ruhig] : weiter;
}

async function rueckwaerts(linien, { von, nach, zeit, versatz, fahrt, heikel }) {
  const zuWeit = (o) => distanzKm(o, nach) > Math.min(distanzKm(von, nach) / 2, WEITERWEG_KM);
  let ort = nach;
  let t = zeit;
  let offen = null;
  let legs = [];
  for (const [nr, l] of [...linien.entries()].reverse()) {
    const start = halt(l.nach);
    const nah = distanzKm(ort, start) < NAH_KM;
    const nachHafen = (VONBORD_MIN + transferMin(l.nach)) * MIN;
    const danach = linien[nr + 1];
    const landweg = danach && !nah ? dazwischen(l.nach, danach.von) : null;
    const takt = !nah && !danach ? imTakt(l.nach, nach, 'her', t) : null;
    let wahl = null;
    if (takt) t = new Date(+t - takt.minuten * MIN);
    else if (landweg) {
      if (offen) return [];
      offen = { ...offenAb(l.nach, { ...ort, name: ohneKlammer(danach.von.ort) }, 'Mitte', null, landweg), vor: danach.id };
      t = new Date(+t - offen.minuten * MIN);
    } else if (!nah) {
      const angebote = !danach && bekannt(l.nach, nach) ? [] : await fahrt({ von: start, nach: ort, zeit: t, ankunft: true });
      if (angebote.length) wahl = [...angebote].sort((a, b) => strapazen(a) - strapazen(b) || beginn(b) - beginn(a))[0];
      else if (!danach && !zuWeit(start)) { offen = offenAb(l.nach, nach); t = new Date(+t - offen.minuten * MIN); }
      else if (danach && !offen && distanzKm(start, ort) <= WEITERWEG_KM) { offen = { ...offenAb(l.nach, { ...ort, name: ohneKlammer(danach.von.ort) }, 'Mitte'), vor: danach.id }; t = new Date(+t - offen.minuten * MIN); }
      else return [];
    }
    const f = naechste(l, new Date((wahl ? beginn(wahl) : +t) - nachHafen), { versatz, rueckwaerts: true });
    if (!f) return [];
    legs = [...ueberfahrt(l, f), ...(takt ? [imTakt(l.nach, nach, 'her', new Date(+f.an + nachHafen))] : []), ...(wahl?.legs ?? []), ...legs];
    t = new Date(+f.ab - (checkinMin(l) + transferMin(l.von) + PUFFER_MIN) * MIN);
    ort = halt(l.von);
  }
  const mitOffen = (i) => (offen ? { ...i, offen } : i);
  if (distanzKm(von, ort) < NAH_KM) return [mitOffen({ legs })];
  const takt = imTakt(linien[0].von, von, 'hin', new Date(+t + PUFFER_MIN * MIN));
  if (takt) return [mitOffen({ legs: [takt, ...legs] })];
  const anreise = [...await fahrt({ von, nach: ort, zeit: t, ankunft: true })].sort(nachRuhe(heikel));
  if (!anreise.length && zuFern(linien[0].von, von)) return [];
  if (!anreise.length && !offen) return [{ legs, offen: offenAb(linien[0].von, von, 'Start') }];
  const ruhig = anreise.length && strapazen(anreise[0]) ? await mitHotel(anreise, { nach: ort, spaetestens: +t, fahrt }) : null;
  return (ruhig ? [ruhig] : anreise.slice(0, 2)).map((w) => mitOffen({ legs: [...w.legs, ...legs] }));
}

/**
 * heikel: 1, wenn ein Umstieg in der Anreise zu knapp ist, sonst 0.
 * Rohe Verbindungen mit Fähre, im gleichen Aufbau wie vom Fahrplandienst.
 */
export async function sucheMitFaehre({ von, nach, zeit, ankunft, versatz = 0, fahrt, heikel = () => 0 }) {
  const wahl = ketten(von, nach, { datum: datumPlus(ortszeit(zeit.toISOString(), von.tz).datum, versatz - (ankunft ? 4 : 0)) });
  const knappe = new Set();
  const frage = { von, nach, zeit, versatz, fahrt, heikel, verpasst: (linien) => knappe.add(linien) };
  const teile = (await Promise.all(wahl.map((k) => (ankunft ? rueckwaerts : vorwaerts)(k.linien, frage)))).flat();
  // Klappt keine Anreise ohne zu knappen Umstieg, gehört eine dazu, die sicher ist, auch wenn sie später ankommt
  if (!ankunft && teile.length && teile.every(heikel)) for (const k of wahl.slice(0, 2)) teile.push(...await vorwaerts(k.linien, { ...frage, nurSicher: true }));
  for (const linien of [...knappe].slice(0, 2)) teile.push(...await vorwaerts(linien, { ...frage, reserve: 0, verpasst: undefined }));
  return teile;
}
