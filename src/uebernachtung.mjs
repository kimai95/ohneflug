// Lange Reisen auf zwei Tage verteilen: am ersten Tag bis zu einer Stadt unterwegs, am nächsten Morgen weiter.
import STAEDTELISTE from '../daten/staedte.json' with { type: 'json' };
import { distanzKm, gebietVon } from './land.mjs';
import { datumPlus, dauerText, tageZwischen } from './zeit.mjs';
import { kaufplan } from './empfehlung.mjs';

const STAEDTE = STAEDTELISTE;
const alsOrt = (s) => ({ art: 'stadt', name: s.name, land: s.land, lat: s.lat, lon: s.lon, tz: s.tz });

// Grosse Knoten haben am Abend und am Morgen die meisten Fernzüge, sie kommen darum vor kleineren Städten
const KNOTEN = new Set(['Paris', 'Lyon', 'Madrid', 'Barcelona', 'Berlin', 'Hamburg', 'München', 'Köln', 'Frankfurt', 'Wien', 'Budapest', 'Prag', 'Warschau', 'Mailand', 'Rom', 'Bologna', 'Kopenhagen', 'Stockholm', 'London', 'Brüssel', 'Amsterdam', 'Zagreb', 'Belgrad', 'Bukarest']);
const BONUS = 0.2;
const UMWEG = 1.4; // höchstens so viel länger als die Luftlinie
const ABSTAND_KM = 130; // zwei Vorschläge sollen nicht nebeneinander liegen
const TAGESSTRECKE_KM = 1250; // mehr schafft auch ein Schnellzug kaum an einem Tag
export const SPAETESTENS = '23:30';
export const MORGENS = '07:00';
const RUHE_MIN = 8 * 60;
const FRUEHESTENS = '06:00';
const LANGER_TAG_MIN = 12 * 60;

/** Städte auf dem Weg, die beste Aufteilung zuerst. */
export function staedteUnterwegs(von, nach, anzahl = 5) {
  const direkt = distanzKm(von, nach);
  const wahl = [];
  const sortiert = STAEDTE.map((s) => {
    const [a, b] = [distanzKm(von, s), distanzKm(s, nach)];
    return { s, a, b, umweg: (a + b) / direkt, laengste: Math.max(a, b) / direkt - (KNOTEN.has(s.name) ? BONUS : 0) };
  }).filter((k) => Math.min(k.a, k.b) > Math.max(80, 0.15 * direkt) && k.umweg <= UMWEG && Math.max(k.a, k.b) <= TAGESSTRECKE_KM && gebietVon(k.s) === 'KONTINENT')
    .sort((x, y) => (x.umweg + x.laengste) - (y.umweg + y.laengste));
  for (const k of sortiert) {
    if (wahl.every((w) => distanzKm(w, k.s) >= ABSTAND_KM)) wahl.push(k.s);
    if (wahl.length === anzahl) break;
  }
  return wahl.map(alsOrt);
}

const minuten = (z) => Number(z.slice(0, 2)) * 60 + Number(z.slice(3));
/** Zeit zwischen Ankunft am Abend und Abfahrt am Morgen, beides in der Ortszeit derselben Stadt. */
export const nachtMinuten = (a, b) => tageZwischen(a.an.datum, b.ab.datum) * 1440 + minuten(b.ab.zeit) - minuten(a.an.zeit);

/** Setzt zwei Tagesreisen zu einer Reise mit Übernachtung zusammen. */
export function verbinde(a, b, stadt) {
  const pause = nachtMinuten(a, b);
  const n = a.kaeufe.length;
  const kaeufe = [...a.kaeufe, ...b.kaeufe.map((k) => ({ ...k, nr: k.nr + n }))];
  const wechsel = a.an.ort !== b.ab.ort ? ` Du kommst in ${a.an.ort} an und fährst ab ${b.ab.ort} weiter. Such ein Hotel dazwischen.` : ' Such ein Hotel beim Bahnhof.';
  const hotel = {
    ort: a.an.ort, nachOrt: null, minuten: pause, stufe: 'hotel', getrennt: true, zugbindung: true, nachts: false, quellen: [], bedarf: null,
    text: `Ankunft um ${a.an.zeit}, Weiterfahrt am nächsten Tag um ${b.ab.zeit}.${wechsel}`,
  };
  const dauerMin = a.dauerMin + pause + b.dauerMin;
  return {
    ...a, schluessel: `${a.schluessel}||${b.schluessel}`, an: b.an, anIso: b.anIso, dauerMin, dauer: dauerText(dauerMin), fahrtMin: a.dauerMin + b.dauerMin,
    punkte: a.punkte + b.punkte + (a.an.zeit > '22:00' ? 60 : 0) + (b.ab.zeit < MORGENS ? 60 : 0) + [a, b].reduce((n, t) => n + Math.max(0, t.dauerMin - LANGER_TAG_MIN) / 2, 0), laender: [...new Set([...a.laender, ...b.laender])],
    zuege: [...a.zuege, ...b.zuege.map((z) => ({ ...z, kauf: z.kauf + n }))], umstiege: [...a.umstiege, hotel, ...b.umstiege],
    kaeufe, ticketzahl: a.ticketzahl + b.ticketzahl, plan: kaufplan(kaeufe), offen: a.offen ?? (b.offen?.vorZug > 0 ? { ...b.offen, vorZug: b.offen.vorZug + a.zuege.length } : b.offen), warnung: a.warnung || b.warnung, etiketten: [],
    zubringer: [...a.zubringer.map((z) => (z.wo === 'Ziel' ? { ...z, wo: 'Nacht' } : z)), ...b.zubringer.map((z) => (z.wo === 'Start' ? { ...z, wo: 'Nacht' } : z))],
    uebernachtung: { stadt: stadt.name, ort: stadt, tage: [a.dauer, b.dauer] },
  };
}

const amGleichenTag = (v) => v.an.datum === v.ab.datum;
const abendlich = (v) => amGleichenTag(v) && v.an.zeit <= SPAETESTENS;
const nachWert = (x, y) => Boolean(x.warnung) - Boolean(y.warnung) || x.punkte - y.punkte;

/** Beste Paare aus Hinweg am ersten und Weiterfahrt am zweiten Tag. Der Dienst liefert auch Fahrten vom Tag danach, die passen nicht. */
export function paare(ersterTag, zweiterTag, stadt, { tage: [erster, zweiter], max = 2, gleicherTag = true }) {
  return ersterTag.filter((a) => abendlich(a) && a.ab.datum === erster)
    .flatMap((a) => zweiterTag.filter((b) => !gleicherTag || amGleichenTag(b)).filter((b) => b.ab.datum === zweiter && b.ab.zeit >= FRUEHESTENS && nachtMinuten(a, b) >= RUHE_MIN).map((b) => verbinde(a, b, stadt)))
    .sort(nachWert).slice(0, max);
}

/**
 * Sucht eine Reise mit einer Nacht unterwegs.
 * stadt: gewünschter Ort oder null für Vorschläge. tag(etappe, { grob, bus }): Tagesreise suchen.
 * grob heisst: eine einzige schnelle Abfrage, um die Städte zu vergleichen.
 * schritt(text): meldet, was gerade geschieht.
 */
export async function sucheMitNacht({ von, nach, datum, zeit, ankunft, stadt }, tag, { staedte = staedteUnterwegs, schritt = () => {} } = {}) {
  // Bei «Ankunft bis» ist das Datum der Ankunftstag, die Reise beginnt am Tag davor
  const [erster, zweiter] = ankunft ? [datumPlus(datum, -1), datum] : [datum, datumPlus(datum, 1)];
  const tage = [erster, zweiter];
  const hin = (s) => ({ von, nach: s, datum: erster, zeit: ankunft ? MORGENS : zeit, ankunft: false });
  const weiter = (s) => ({ von: s, nach, datum: zweiter, zeit: ankunft ? zeit : MORGENS, ankunft });
  const geschaetzt = [];
  const hole = async (etappe, wie) => { const r = await tag(etappe, wie); if (r.verbindungen.length && r.geschaetzt) geschaetzt.push(r.geschaetzt); return r.verbindungen; };
  // Zuerst nur mit der Bahn. Wo ein Tag so nicht geht, darf er einen Fernbus brauchen.
  // Der Fahrplandienst bremst nach gut einem Dutzend Abfragen. Darum zählt, was näher beim Ziel schon nicht ging, auch für weiter entfernte Städte.
  const ohneBahn = []; const sackgassen = [];
  const bahnVorBus = async (etappe, taugt, km) => {
    if (!ohneBahn.some((k) => k <= km)) {
      const bahn = await hole(etappe, { grob: true });
      if (bahn.some(taugt)) return bahn;
      ohneBahn.push(km);
    }
    return hole(etappe, { grob: true, bus: true });
  };
  const aussichtslos = (km) => { const nah = sackgassen.filter((g) => g.km <= km * 1.05); return nah.length > 1 || nah.some((g) => g.knoten); };

  let verbindungen = [];
  if (stadt) {
    schritt(`Ich suche eine Reise mit einer Nacht in ${stadt.name}.`);
    // hier nimmt schon die Tagesreise einen Fernbus, wenn die Bahn fehlt
    const a = await hole(hin(stadt), {});
    if (a.some(abendlich)) verbindungen = paare(a, await hole(weiter(stadt), {}), stadt, { tage, max: 4, gleicherTag: false });
  } else {
    const faelle = [];
    const auswahl = staedte(von, nach);
    for (const [i, s] of auswahl.entries()) {
      const km = distanzKm(s, nach);
      if (aussichtslos(km)) continue;
      schritt(`Ich prüfe eine Nacht in ${s.name}, Stadt ${i + 1} von ${auswahl.length}.`);
      const a = await hole(hin(s), { grob: true });
      if (!a.some(abendlich)) continue;
      const b = await bahnVorBus(weiter(s), amGleichenTag, km);
      if (!b.some(amGleichenTag)) sackgassen.push({ km, knoten: KNOTEN.has(s.name) });
      const beste = paare(a, b, s, { tage, max: 1 })[0];
      if (beste) faelle.push({ s, a, beste });
    }
    const mitBus = (f) => f.beste.zuege.some((z) => z.bus);
    faelle.sort((x, y) => mitBus(x) - mitBus(y) || nachWert(x.beste, y.beste));
    const sicher = faelle.filter((f) => !f.beste.warnung);
    for (const f of (sicher.length >= 2 ? sicher : faelle).slice(0, 3)) {
      let v = f.beste;
      // Bei zu knappem Umstieg oder langer Busfahrt genauer suchen: Oft kommt der Zug näher ans Ziel
      if (v.warnung || mitBus(f)) {
        schritt(`Ich suche bessere Züge für die Nacht in ${f.s.name}.`);
        const [a, b] = [v.warnung ? await hole(hin(f.s), {}) : f.a, await hole(weiter(f.s), { bus: mitBus(f) })];
        v = [v, ...paare(a, b, f.s, { tage, max: 1 })].sort(nachWert)[0];
      }
      verbindungen.push(v);
    }
    verbindungen.sort(nachWert);
  }

  if (verbindungen.length) {
    if (!verbindungen[0].warnung) verbindungen[0].etiketten.push('Empfohlen');
    const kurz = Math.min(...verbindungen.map((v) => v.fahrtMin));
    if (verbindungen.length > 1) verbindungen.find((v) => v.fahrtMin === kurz).etiketten.push('Kürzeste Fahrzeit');
  }
  return { verbindungen, geschaetzt: verbindungen.length ? geschaetzt.sort()[0] ?? null : null, ersatzBus: verbindungen.some((v) => v.zuege.some((z) => z.bus)) };
}
