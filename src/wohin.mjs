// «Wohin?»: alle Ziele, die man ab einem Ort in einer bestimmten Zeit mit der Bahn erreicht.
// Eine einzige Abfrage liefert alles. Die Antwort ist rund 45 MB gross, darum wird sie beim Eintreffen in Stücken gelesen
// und gleich auf das Nötige verkleinert: ein Raster von Punkten für die Karte und die Zeit zu den Zielen aus daten/ziele.json.
import ZIELE from '../daten/ziele.json' with { type: 'json' };
import { strom, Fahrplanfehler } from './fahrplan.mjs';
import { lies, schreibe } from './speicher.mjs';
import { distanzKm } from './land.mjs';
import { Eingabefehler, schaetzung, vergleichstag } from './suche.mjs';
import { naechsteStadt } from './orte.mjs';
import { ortszeit, ortszeitNachUtc, tageZwischen, datumPlus } from './zeit.mjs';

export const HOECHSTENS_STUNDEN = 14;
const BAHN = /RAIL|LONG_DISTANCE|SUBURBAN/;
const KURZ_VORAUS = 27; // SNCF, Renfe und PKP liefern nur so weit voraus, siehe suche.mjs
// In Weltstädten endet die Reise an verschiedenen Bahnhöfen, sonst zählt nur der Bahnhof des Ziels
const UMKREIS_KM = { gross: 6, sonst: 2.2 };

/** Liest die Antwort Stück für Stück. zeile(lat, lon, minuten, umstiege) je Halt mit Bahn. Gibt die Zahl aller Halte zurück. */
export async function leseHalte(koerper, zeile) {
  const text = new TextDecoder();
  const MARKE = '{"place":';
  let rest = ''; let gelesen = 0;
  const nimm = (s) => {
    const dauer = /"duration":([\d.]+)/.exec(s);
    if (!dauer) return;
    gelesen += 1;
    const modi = /"modes":\[([^\]]*)\]/.exec(s);
    if (!modi || !BAHN.test(modi[1])) return;
    const ort = /"lat":([-+\d.Ee]+),"lon":([-+\d.Ee]+)/.exec(s);
    const k = /"k":(\d+)/.exec(s);
    if (ort) zeile(Number(ort[1]), Number(ort[2]), Number(dauer[1]), k ? Math.max(0, Number(k[1]) - 1) : 0);
  };
  const teile = (ende) => {
    let von = rest.indexOf(MARKE);
    if (von < 0) { if (rest.length > 1e6) rest = ''; return; }
    for (;;) {
      const bis = rest.indexOf(MARKE, von + MARKE.length);
      if (bis < 0) break;
      nimm(rest.slice(von, bis));
      von = bis;
    }
    if (ende) nimm(rest.slice(von)); else rest = rest.slice(von);
  };
  for await (const stueck of koerper) { rest += text.decode(stueck, { stream: true }); teile(false); }
  rest += text.decode();
  teile(true);
  return gelesen;
}

/** Sammelt je Rasterfeld die kürzeste Zeit und je Ziel den schnellsten Bahnhof. */
export function sammler(ziele = ZIELE) {
  const RASTER = 20; // Felder je Grad, das sind rund 4 bis 5 km
  const felder = new Map();
  const nah = new Map(); // Ziele je ganzem Grad, damit nicht jeder Halt mit jedem Ziel verglichen wird
  ziele.forEach((z, i) => {
    for (let y = -1; y <= 1; y += 1) for (let x = -1; x <= 1; x += 1) {
      const f = `${Math.floor(z.lat * 5) + y}|${Math.floor(z.lon * 5) + x}`;
      nah.set(f, [...(nah.get(f) ?? []), i]);
    }
  });
  const beste = new Map();
  return {
    zeile(lat, lon, minuten, umstiege) {
      const f = Math.round(lat * RASTER) * 100000 + Math.round((lon + 180) * RASTER);
      const alt = felder.get(f);
      if (!alt || minuten < alt[2]) felder.set(f, [Math.round(lat * 100), Math.round(lon * 100), minuten]);
      for (const i of nah.get(`${Math.floor(lat * 5)}|${Math.floor(lon * 5)}`) ?? []) {
        const [z, b] = [ziele[i], beste.get(i)];
        if (b && b.minuten <= minuten) continue;
        if (distanzKm(z, { lat, lon }) <= (z.art.includes('gross') ? UMKREIS_KM.gross : UMKREIS_KM.sonst)) beste.set(i, { minuten, umstiege });
      }
    },
    /** punkte: [Breite × 100, Länge × 100, Minuten, …], das Weiteste zuerst, damit Nahes oben liegt. */
    fertig: () => ({
      punkte: [...felder.values()].sort((a, b) => b[2] - a[2]).flat(),
      ziele: [...beste].map(([i, b]) => ({ i, ...b })).sort((a, b) => a.minuten - b.minuten),
    }),
  };
}

/** Die Karte rechnet nur mit der Bahn. Alle Buslinien Europas wären zu viel auf einmal. */
const ohneBahn = (von) => { const s = naechsteStadt(von); return new Eingabefehler(`In ${von.name} fährt keine Bahn, und diese Karte rechnet nur mit Zügen. Nimm als Startort eine Stadt mit Bahnhof${s ? `, zum Beispiel ${s.name}` : ''}.`); };

export async function wohin({ von, datum, zeit = '07:00' }, { jetzt = new Date(), hole = strom } = {}) {
  if (!von || typeof von.name !== 'string' || !Number.isFinite(von.lat) || !Number.isFinite(von.lon) || Math.abs(von.lat) > 90 || Math.abs(von.lon) > 180) throw new Eingabefehler('Wähl den Startort aus der Vorschlagsliste.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum ?? '') || !/^\d{2}:\d{2}$/.test(zeit) || Number.isNaN(Date.parse(`${datum}T${zeit}:00Z`))) throw new Eingabefehler('Gib ein Datum und eine Zeit ein.');
  const heute = ortszeit(jetzt.toISOString(), 'Europe/Zurich').datum;
  if (datum < heute) throw new Eingabefehler('Das Datum liegt in der Vergangenheit.');
  if (tageZwischen(heute, datum) > 365) throw new Eingabefehler('Such höchstens ein Jahr im Voraus.');
  let tz = 'Europe/Zurich';
  if (typeof von.tz === 'string') { try { ortszeit(jetzt.toISOString(), von.tz); tz = von.tz; } catch { /* unbekannte Zeitzone: Schweizer Zeit */ } }

  const tag = vergleichstag(datum, heute, KURZ_VORAUS);
  const abfahrt = ortszeitNachUtc(tag, zeit, tz);
  const params = {
    one: `${von.lat.toFixed(5)},${von.lon.toFixed(5)}`, time: abfahrt.toISOString(), maxTravelTime: String(HOECHSTENS_STUNDEN * 60),
    transitModes: 'HIGHSPEED_RAIL,LONG_DISTANCE,NIGHT_RAIL,REGIONAL_RAIL,SUBURBAN', maxTransfers: '5', maxPreTransitTime: '900', maxPostTransitTime: '0',
  };
  const schluessel = `wohin|3|${new URLSearchParams(params)}`;
  let r = lies(schluessel);
  if (!r) {
    const s = sammler();
    const gelesen = await leseHalte(await hole('/v1/one-to-all', params), s.zeile);
    if (!gelesen && von.linienbus) throw ohneBahn(von);
    if (!gelesen) throw new Fahrplanfehler('Der Fahrplandienst hat keine Ziele geliefert. Versuch es in ein paar Minuten nochmals.');
    r = s.fertig();
    schreibe(schluessel, r);
  }
  if (!r.ziele.length && von.linienbus) throw ohneBahn(von);
  const versatz = tageZwischen(tag, datum);
  const ziele = r.ziele
    .map(({ i, minuten, umstiege }) => ({ ...ZIELE[i], minuten, umstiege }))
    .filter((z) => distanzKm(z, von) > 8)
    .map((z) => { const an = ortszeit(new Date(+abfahrt + z.minuten * 60000).toISOString(), z.tz); return { ...z, an: { datum: datumPlus(an.datum, versatz), zeit: an.zeit } }; });
  return { von: von.name, datum, zeit, geschaetzt: tag === datum ? null : tag, schaetzung: tag === datum ? null : schaetzung(datum, heute, tag, KURZ_VORAUS), hoechstens: HOECHSTENS_STUNDEN, punkte: r.punkte, ziele };
}
