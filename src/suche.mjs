import { sucheVerbindungen, sucheTeil, sucheLand } from './fahrplan.mjs';
import { sucheMitFaehre, schiffsluecke } from './faehren.mjs';
import { naechsteStadt } from './orte.mjs';
import { gebietVon, distanzKm, griechisch, LANDNAMEN } from './land.mjs';
import { sucheMitNacht } from './uebernachtung.mjs';
import { analysieren, auswaehlen, auswaehlenMitUnterbruch, reparaturen } from './empfehlung.mjs';
import { ortszeitNachUtc, ortszeit, tageZwischen, datumPlus, fahrplanwechsel } from './zeit.mjs';
import { sucheUeber, HOECHSTENS, WEITER_AB } from './via.mjs';
import { vergleichstag, verschiebe, inWoche, langeVoraus, GESICHERT_TAGE, VORAUS_TAGE, KURZ_VORAUS } from './woche.mjs';
import { Fahrplanfehler } from './fahrplan.mjs';
import { pruefeReisende, Reisendenfehler, EINE_PERSON } from './reisende.mjs';
import { pruefeFilter, istAktiv, passt, Filterfehler } from './filter.mjs';

export class Eingabefehler extends Error {}

function pruefeOrt(o, feld) {
  if (!o || typeof o.name !== 'string' || !Number.isFinite(o.lat) || !Number.isFinite(o.lon) || Math.abs(o.lat) > 90 || Math.abs(o.lon) > 180) {
    throw new Eingabefehler(`Wähl den ${feld} aus der Vorschlagsliste.`);
  }
}

export { vergleichstag };
// Griechenland und die Türkei waren am 26.12.2026 nur bis Ende Jahr geladen: Dort hilft höchstens die laufende Woche
const NUR_DIESE_WOCHE = new Set(['GR', 'TR']);
const WOCHE_TAGE = 6;
const HOECHSTENS_TAGE = 365;

/**
 * Was zu Zeiten von einem anderen Tag zu sagen ist. fern: Für das Reisedatum gibt es noch gar keinen Fahrplan, die Zeiten sind nur ein Richtwert.
 * echtAb: etwa ab diesem Tag kennt das Tool die echten Zeiten, null heisst jederzeit.
 */
export function schaetzung(datum, heute, stammtVom, vorausTage = VORAUS_TAGE) {
  const echtAb = datumPlus(datum, -vorausTage);
  return { fern: tageZwischen(heute, datum) > VORAUS_TAGE || fahrplanwechsel(stammtVom, datum), echtAb: echtAb > heute ? echtAb : null };
}
/** So lange im Voraus kennt das Tool alle Züge dieser Verbindungen. */
function vorausTage({ meer, verbindungen }) {
  const laender = new Set(verbindungen.flatMap((v) => v.laender));
  if ([...NUR_DIESE_WOCHE].some((l) => laender.has(l))) return WOCHE_TAGE;
  const beide = (z) => [[z.ab, z.weg[0]], [z.an, z.weg.at(-1)]].every(([p, w]) => w && langeVoraus({ land: p.land, lat: w[0], lon: w[1] }));
  if (meer) return verbindungen.every((v) => v.zuege.every((z) => z.faehre || beide(z))) ? VORAUS_TAGE : GESICHERT_TAGE;
  return [...KURZ_VORAUS].some((l) => laender.has(l)) ? GESICHERT_TAGE : VORAUS_TAGE;
}

/**
 * Von welchem Tag die Züge stammen. tag: der abgefragte Reisetag. Ein Teilstück kann aus einer noch früheren Woche kommen (zurueck),
 * etwa die Busse in Island. aeltere nennt dann, wo das ist.
 */
function herkunft(verbindungen, tag, datum) {
  const zuege = verbindungen.flatMap((v) => v.zuege).filter((z) => !z.faehre);
  const zurueck = zuege.map((z) => z.zurueck ?? 0);
  const [min, max] = [Math.min(...zurueck), Math.max(...zurueck)];
  if (!zuege.length || (tag === datum && !max)) return { geschaetzt: tag === datum ? null : tag };
  if (tag === datum && !min) return { geschaetzt: datumPlus(tag, -max) };
  const alt = new Map();
  for (const z of zuege) if ((z.zurueck ?? 0) - min > 14 && !alt.has(z.ab.land)) alt.set(z.ab.land, datumPlus(z.ab.datum, tageZwischen(datum, tag) - z.zurueck));
  return { geschaetzt: datumPlus(tag, -min), ...(alt.size ? { aeltere: [...alt].map(([land, vom]) => ({ land: LANDNAMEN[land] ?? land, vom })) } : {}) };
}

/**
 * zwischenhalt: null, 'auto' oder ein Ort für eine Übernachtung unterwegs.
 * reisende: { ohne, halbtax, ga }. rueckfahrt: { richtung: 'hin' | 'zurueck', datum der Rückreise } oder null.
 * via: null oder { ort, stunden, naechte, ab }: über diesen Ort, auf Wunsch mit einem Unterbruch von Stunden oder Nächten, danach weiter ab dieser Zeit.
 */
export async function suche({ zwischenhalt = null, via = null, reisende: roh, ...frage }, werkzeug = {}) {
  let reisende;
  try { reisende = pruefeReisende(roh); } catch (e) { throw e instanceof Reisendenfehler ? new Eingabefehler(e.message) : e; }
  const r = frage.rueckfahrt;
  if (r && (!['hin', 'zurueck'].includes(r.richtung) || !/^\d{4}-\d{2}-\d{2}$/.test(r.datum ?? ''))) throw new Eingabefehler('Das Datum der Rückfahrt ist ungültig.');
  if (r?.richtung === 'hin' && r.datum < frage.datum) throw new Eingabefehler('Die Rückfahrt liegt vor der Hinfahrt. Prüf die beiden Daten.');
  const w = mitSchritt(werkzeug);
  const ergebnis = await (via ? mitVia({ ...frage, reisende }, via, w) : zwischenhalt ? mitNacht({ ...frage, reisende }, zwischenhalt, w) : einfach({ ...frage, reisende }, w));
  const heute = ortszeit((werkzeug.jetzt ?? new Date()).toISOString(), 'Europe/Zurich').datum;
  return { ...ergebnis, schaetzung: ergebnis.geschaetzt ? schaetzung(frage.datum, heute, ergebnis.geschaetzt, vorausTage(ergebnis)) : null, reisende };
}

const still = () => {};
/** Vor jeder Abfrage prüfen, ob noch jemand auf das Ergebnis wartet. */
const mitSchritt = ({ schritt = still, hole = sucheVerbindungen, teil = sucheTeil, land = sucheLand, ...rest }) => ({
  ...rest, schritt,
  hole: (x) => { schritt(); return hole(x); },
  teil: (x) => { schritt(); return teil(x); },
  land: (...wie) => { const fahrt = land(...wie); return (x) => { schritt(); return fahrt(x); }; },
});

async function mitNacht(frage, zwischenhalt, werkzeug) {
  const auto = zwischenhalt === 'auto';
  const { von, nach, bus = false } = frage;
  pruefeOrt(von, 'Startort');
  pruefeOrt(nach, 'Zielort');
  if (!auto) {
    pruefeOrt(zwischenhalt, 'Ort für die Übernachtung');
    if ([von, nach].some((o) => distanzKm(o, zwischenhalt) < 5)) throw new Eingabefehler('Übernachten kannst du nur unterwegs. Wähl einen Ort zwischen Start und Ziel.');
  }
  if (frage.filter?.nacht === 'nur') throw new Eingabefehler('Nachtzug und Übernachtung im Hotel passen nicht zusammen. Schalte eines davon aus.');
  const meer = gebietVon(von) !== gebietVon(nach);
  if (auto && meer) throw new Eingabefehler('Für Reisen mit Fähre schlage ich keine Stadt vor. Gib beim Via-Ort selbst eine ein, zum Beispiel in der Nähe des Hafens.');
  // Bei eigenen Vorschlägen zählt die Bahn: ohne Nachtzug, und Fernbusse nur auf Wunsch
  const filter = auto ? { ...frage.filter, nacht: 'ohne' } : frage.filter;
  const { hole, schritt } = werkzeug;
  const etappenWerkzeug = { ...werkzeug, schritt: still, dieseWoche: { hilft: true } };
  const tag = (etappe, { grob = false, bus: mitBus = bus }) => einfach({ ...frage, ...etappe, bus: mitBus, filter }, grob ? { ...etappenWerkzeug, hole: (x) => hole({ ...x, grob: true }), teil: async () => [] } : etappenWerkzeug);
  const { datum, zeit = '07:00', ankunft = false } = frage;
  const r = await sucheMitNacht({ von, nach, datum, zeit, ankunft, stadt: auto ? null : zwischenhalt }, tag, { schritt });
  const eigener = pruefeFilter(frage.filter);
  if (auto && !r.verbindungen.length) { // zu weit für zwei Tage: lieber die Reise ohne Hotel zeigen als gar nichts
    schritt('Mit einer Nacht im Hotel geht es nicht. Ich suche ohne.');
    const ohne = await einfach(frage, { ...werkzeug, schritt: still });
    if (ohne.verbindungen.length) return { ...ohne, ohneHotel: true };
  }
  return { von: von.name, nach: nach.name, datum, zeit, ankunft, bus, nurFaehre: false, meer, filter: eigener, gefiltert: istAktiv(eigener), zwischenhalt: { auto, stadt: auto ? null : zwischenhalt.name }, ...r };
}

/** Zu jeder gefundenen Verbindung die rohe, mit den echten Reisedaten. Damit setzt mitVia zwei Teilreisen zusammen. */
const rohe = new WeakMap();
function merkeRoh({ i, v }, versatz, linienbus) {
  const haupt = new Set(v.zuege.map((z) => z.ab.iso));
  const legs = i.legs.map((l) => (haupt.has(l.scheduledStartTime || l.startTime) ? { ...l, haupt: true } : l)); // eine S-Bahn bis zum Via-Ort bleibt ein Teil der Reise
  rohe.set(v, { i: versatz ? verschiebe({ ...i, legs }, versatz) : { ...i, legs }, linienbus });
}

function pruefeVia(via, von, nach) {
  pruefeOrt(via.ort, 'Via-Ort');
  if ([von, nach].some((o) => distanzKm(o, via.ort) < 5)) throw new Eingabefehler('Der Via-Ort liegt beim Start oder beim Ziel. Wähl einen Ort dazwischen.');
  const { stunden = 0, naechte = 0, ab = WEITER_AB } = via;
  const gut = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
  if (!gut(stunden, HOECHSTENS.stunden) || !gut(naechte, HOECHSTENS.naechte) || (stunden && naechte) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(ab)) throw new Eingabefehler('Der Unterbruch ist ungültig.');
  return { ort: { ...via.ort, tz: via.ort.tz || 'Europe/Zurich' }, stunden, naechte, ab };
}

async function mitVia(frage, via, werkzeug) {
  const { von, nach, datum, zeit = '07:00', ankunft = false, bus = false, reisende = EINE_PERSON, rueckfahrt = null } = frage;
  pruefeOrt(von, 'Startort');
  pruefeOrt(nach, 'Zielort');
  const halt = pruefeVia(via, von, nach);
  let filter;
  try { filter = pruefeFilter(frage.filter); } catch (e) { throw e instanceof Filterfehler ? new Eingabefehler(e.message) : e; }
  const heute = ortszeit((werkzeug.jetzt ?? new Date()).toISOString(), 'Europe/Zurich').datum;
  if (ankunft && halt.naechte && datumPlus(datum, -halt.naechte) < heute) throw new Eingabefehler(`Bis zum ${datum.split('-').reverse().map(Number).join('.')} reicht es nicht für ${halt.naechte} Nächte in ${halt.ort.name}. Wähl ein späteres Datum oder weniger Nächte.`);
  // Einen Nachtzug braucht es nur in einem der beiden Teile, das prüft erst die ganze Reise
  const teilfilter = { ...filter, nacht: filter.nacht === 'nur' ? 'egal' : filter.nacht };
  const etappe = (x) => einfach({ ...frage, ...x, filter: teilfilter }, { ...werkzeug, schritt: still, dieseWoche: { hilft: true } });
  const r = await sucheUeber({ von, nach, datum, zeit, ankunft, halt }, etappe, { roh: (v) => rohe.get(v).i, schritt: werkzeug.schritt });
  const wunsch = ortszeitNachUtc(datum, zeit, (ankunft ? nach.tz : von.tz) || 'Europe/Zurich');
  const ctx = { heute, versatzTage: 0, ankunft, wunschzeit: wunsch.toISOString(), vonStadt: von.art === 'stadt' && !von.linienbus, nachStadt: nach.art === 'stadt' && !nach.linienbus, orte: { Start: von.linienbus && von, Ziel: nach.linienbus && nach }, reisende, rueckfahrt };
  const teile = new Map();
  for (const [a, b, i] of r.paare ?? []) {
    const v = analysieren(i, { ...ctx, linienbus: rohe.get(a).linienbus || rohe.get(b).linienbus });
    if (v && passt(filter, v)) teile.set(v, [`1|${a.schluessel}`, `2|${b.schluessel}`]);
  }
  const alle = [...teile.keys()];
  const verbindungen = halt.stunden || halt.naechte ? auswaehlenMitUnterbruch(alle, (v) => teile.get(v)) : auswaehlen(alle, { mitFaehre: Boolean(frage.faehre) });
  const einer = (feld) => r.teile.some((t) => t[feld]);
  const nichts = r.fehlt ?? (alle.length ? null : 'passt');
  return {
    von: von.name, nach: nach.name, datum, zeit, ankunft, bus, nurFaehre: einer('nurFaehre'), ersatzBus: einer('ersatzBus'), linienbus: einer('linienbus'), meer: einer('meer'), filter, gefiltert: istAktiv(filter),
    ...(verbindungen.length ? herkunft(verbindungen, datum, datum) : { geschaetzt: null }), luecke: r.fehlt ? r.teile.at(-1).luecke ?? null : null,
    via: { name: halt.ort.name, stunden: halt.stunden, naechte: halt.naechte, ab: halt.ab, ...(nichts ? { fehlt: nichts, strecke: nichts === 'weiter' ? [halt.ort.name, nach.name] : [von.name, halt.ort.name] } : {}) }, verbindungen,
  };
}

async function einfach({ von, nach, datum, zeit = '07:00', ankunft = false, bus = false, faehre = false, filter: rohFilter, reisende = EINE_PERSON, rueckfahrt = null }, { jetzt = new Date(), hole, teil, land, schritt, dieseWoche = { hilft: true } }) {
  pruefeOrt(von, 'Startort');
  pruefeOrt(nach, 'Zielort');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum ?? '') || !/^\d{2}:\d{2}$/.test(zeit)) throw new Eingabefehler('Gib ein Datum und eine Zeit ein.');
  if (Number.isNaN(Date.parse(`${datum}T${zeit}:00Z`))) throw new Eingabefehler('Datum oder Zeit ist ungültig.');
  const heute = ortszeit(jetzt.toISOString(), 'Europe/Zurich').datum;
  if (datum < heute) throw new Eingabefehler('Das Datum liegt in der Vergangenheit.');
  if (tageZwischen(heute, datum) > HOECHSTENS_TAGE) throw new Eingabefehler('Such höchstens ein Jahr im Voraus.');
  if (Math.abs(von.lat - nach.lat) < 0.005 && Math.abs(von.lon - nach.lon) < 0.005) throw new Eingabefehler('Start und Ziel sind gleich.');

  let filter;
  try { filter = pruefeFilter(rohFilter); } catch (e) { throw e instanceof Filterfehler ? new Eingabefehler(e.message) : e; }
  const gefiltert = istAktiv(filter);

  // Ohne Landweg geht es nur mit der Fähre. Sonst kommt sie auf Wunsch dazu.
  const gebiet = gebietVon(von);
  const meer = gebiet !== gebietVon(nach);
  // Griechenland und Albanien haben keinen Bahnanschluss, aber einen Landweg mit Fernbussen
  const nurFaehre = meer && ![gebiet, gebietVon(nach)].every((g) => UEBER_LAND.has(g));
  // Zwischen griechischen Häfen kennt der Fahrplandienst für die nächsten Tage auch Schiffe, die in der Tabelle fehlen
  const inGriechenland = [gebiet, gebietVon(nach)].every(griechisch);
  const nurMeer = nurFaehre && !inGriechenland;
  // Start oder Ziel hat vielleicht keinen Bahnhof: Linienbus und kleine Fähre gehören von Anfang an dazu
  const linienbus = Boolean(von.linienbus || nach.linienbus);

  let ersatzBus = false;
  const lauf = async (tag) => {
    let alles = linienbus || meer; // zum Hafen und auf der Insel fährt oft nur ein Bus
    const wunsch = ortszeitNachUtc(tag, zeit, (ankunft ? nach.tz : von.tz) || 'Europe/Zurich');
    const ctx = { heute, versatzTage: tageZwischen(tag, datum), ankunft, wunschzeit: wunsch.toISOString(), vonStadt: von.art === 'stadt' && !von.linienbus, nachStadt: nach.art === 'stadt' && !nach.linienbus, linienbus: alles,
      orte: { Start: von.linienbus && von, Ziel: nach.linienbus && nach }, reisende, rueckfahrt };
    const heikel = (i) => (analysieren(i, ctx)?.umstiege.some((u) => u.stufe === 'kritisch') ? 1 : 0);
    const mitFaehre = (mitBus = bus, weit = false) => { schritt(weit ? 'Mit dem Zug komme ich nicht zum Hafen. Ich suche auch mit dem Bus.' : 'Ich prüfe Fähren und die Züge zum Hafen.'); return sucheMitFaehre({ von, nach, zeit: wunsch, ankunft, versatz: ctx.versatzTage, fahrt: inWoche(heute, (f) => land(gebietVon(f.von), mitBus, filter)(weit ? { ...f, von: { ...f.von, linienbus: true } } : f)), heikel }); };
    let schiffe = meer || faehre ? await mitFaehre() : [];
    if (nurFaehre && !schiffe.length && !gefiltert) schiffe = await mitFaehre(true, true);
    let roh = meer ? [] : await hole({ von, nach, zeit: wunsch, ankunft, bus, gebiet, filter, linienbus });
    // Nur mit der Bahn geht es nicht: Fernbus und Fähre dazunehmen. Mit Filter sagt das Tool lieber, dass nichts passt.
    if (!roh.length && (!nurFaehre || (inGriechenland && !schiffe.length)) && (meer || !gefiltert)) {
      schritt(linienbus ? 'So kurzfristig fährt nichts. Ich suche über eine längere Zeit.' : 'Nur mit der Bahn geht es nicht. Ich suche mit Bus und Fähre.');
      roh = await hole({ von, nach, zeit: wunsch, ankunft, bus: true, gebiet, weit: true, filter, linienbus: true });
      alles = true; ctx.linienbus = true;
      if (!schiffe.length) schiffe = await mitFaehre(true);
      ersatzBus = !bus && !linienbus && roh.length > 0;
    }
    const bewertet = (liste) => liste.map((i) => ({ i, v: analysieren(i, ctx) })).filter((f) => f.v && passt(filter, f.v));
    const alle = bewertet([...roh, ...schiffe]);
    // Der Dienst schaut manchmal auch vor der gewünschten Abfahrt. Das zählt nur, wenn es sonst nichts gibt.
    const puenktlich = alle.filter((f) => ankunft || Date.parse(f.v.abIso) >= wunsch.getTime());
    const faelle = puenktlich.length ? puenktlich : alle;
    await verbessere(faelle, { von, nach, bus: bus || ersatzBus, wunsch, ankunft, ctx, teil: nurMeer ? inWoche(heute, teil) : teil, filter, linienbus: alles });
    const wahl = auswaehlen(faelle.map((f) => f.v), { mitFaehre: faehre });
    for (const f of faelle) if (wahl.includes(f.v)) merkeRoh(f, ctx.versatzTage, alles);
    return wahl;
  };

  // Mit Schiff wählt jedes Teilstück seine Woche selbst
  const spaeteste = vergleichstag(datum, heute, VORAUS_TAGE);
  const ersatz = nurMeer ? spaeteste : vergleichstag(datum, heute);
  let verbindungen = await lauf(ersatz);
  let geschaetzt = ersatz === datum ? null : ersatz;
  let aeltere;
  if (nurMeer) ({ geschaetzt, aeltere } = herkunft(verbindungen, ersatz, datum));
  // Ausserhalb der Länder mit kurzem Vorlauf ist der echte Tag besser, solange er geladen ist. Sonst der letzte Tag, der es ist: Er liegt am nächsten.
  if (geschaetzt && !meer && spaeteste !== ersatz && !verbindungen.some((v) => v.laender.some((l) => KURZ_VORAUS.has(l)))) {
    const spaeter = await lauf(spaeteste).catch((e) => { if (e instanceof Fahrplanfehler) return []; throw e; });
    if (spaeter.length) { verbindungen = spaeter; geschaetzt = spaeteste === datum ? null : spaeteste; }
  }
  if (!verbindungen.length && dieseWoche.hilft && [von, nach].some((o) => NUR_DIESE_WOCHE.has(o.land))) {
    const nah = vergleichstag(datum, heute, WOCHE_TAGE);
    if (nah !== ersatz) { verbindungen = await lauf(nah); geschaetzt = nah; dieseWoche.hilft = verbindungen.length > 0; }
  }
  return { von: von.name, nach: nach.name, datum, zeit, ankunft, bus, nurFaehre, ersatzBus, linienbus, meer, filter, gefiltert, geschaetzt: verbindungen.length ? geschaetzt : null, ...(aeltere && verbindungen.length ? { aeltere } : {}), luecke: verbindungen.length ? null : lueckeZu({ von, nach, datum, meer }), verbindungen };
}

/** Findet das Tool nichts, soll es sagen, woran es liegt und was stattdessen geht. */
function lueckeZu({ von, nach, datum, meer }) {
  if (meer) return schiffsluecke(von, nach, datum);
  const ort = [nach, von].find((o) => o.linienbus);
  const stadt = ort && naechsteStadt(ort);
  return stadt ? { art: 'ort', ort: ort.name, start: ort === von, stadt } : null;
}

const UEBER_LAND = new Set(['KONTINENT', 'GR', 'AL']);
const VERSUCHE = 2; // je Versuch höchstens zwei zusätzliche Abfragen

/** Sucht zu den besten Verbindungen mit zu knappem Umstieg einen Zug früher oder später. */
async function verbessere(faelle, { von, nach, bus, wunsch, ankunft, ctx, teil, filter, linienbus }) {
  const erledigt = new Set();
  for (let n = 0; n < VERSUCHE; n += 1) {
    const kritisch = (f) => f.v.umstiege.some((u) => u.stufe === 'kritisch');
    const fall = faelle.filter((f) => kritisch(f) && !erledigt.has(f.v.schluessel)).sort((a, b) => a.v.punkte - b.v.punkte)[0];
    if (!fall) return;
    erledigt.add(fall.v.schluessel);
    const neu = await Promise.all(reparaturen(fall.i, fall.v).map(async (r) => {
      // Nur Varianten behalten, die den Wunsch für Abfahrt oder Ankunft einhalten
      const teile = await teil({ bus, filter, linienbus, ...r.frage, von: r.frage.von ?? von, nach: r.frage.nach ?? nach }).catch(() => []);
      return teile.map(r.baue).map((i) => ({ i, v: analysieren(i, ctx) })).filter((f) => f.v && passt(filter, f.v)
        && (ankunft ? Date.parse(f.v.anIso) <= wunsch.getTime() : Date.parse(f.v.abIso) >= wunsch.getTime()));
    }));
    faelle.push(...neu.flat());
  }
}
