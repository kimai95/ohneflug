// Neue Fährzeiten im Betrieb: Der Dienst holt daten/faehren.json aus dem öffentlichen Repository, prüft sie und rechnet damit weiter.
// Übernommen werden nur Fahrzeiten und Hinweise. Linien, Häfen, Reedereien und Buchungsadressen kommen immer aus dem Programm.
import { distanzKm } from './land.mjs';
import { ortszeitNachUtc } from './zeit.mjs';

const ZEIT = /^([01]\d|2[0-3]):[0-5]\d$/;
const TAG = /^\d{4}-\d{2}-\d{2}$/;
export const ERSTMALS = '2026-12-26'; // Linien ohne «gelesen» stammen von diesem Tag
/** Nur diese Felder ändern sich ohne neue Fassung des Programms. */
export const FELDER = ['abfahrten', 'spaeter', 'saisonBis', 'ausfall', 'quellen', 'bemerkung', 'beleg', 'gerechnet', 'fusspassagiere', 'checkinMin', 'kabine'];

const versatz = new Map(); // Abstand zur Weltzeit in Minuten, je Zeitzone und Tag: Die Türkei und Nordafrika kennen keine Sommerzeit
const vor = (tz, tag) => { const k = tz + tag; return versatz.get(k) ?? versatz.set(k, (Date.parse(`${tag}T12:00:00Z`) - ortszeitNachUtc(tag, '12:00', tz)) / 60000).get(k); };
const alsMinuten = (zeit) => Number(zeit.slice(0, 2)) * 60 + Number(zeit.slice(3));
/** Dauer einer Überfahrt in Minuten. */
export function minuten(l, a) {
  const tag = TAG.test(a.von) ? a.von : '2027-01-20';
  return a.anTag * 1440 + alsMinuten(a.an) - alsMinuten(a.ab) - vor(l.nach.tz, tag) + vor(l.von.tz, tag);
}

const wirt = (url) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.host : null; } catch { return null; } };

/** Was an einer Linie nicht stimmen kann, als Liste von Sätzen. */
export function maengel(l) {
  const aus = [];
  if (!l.id) return ['Kennung fehlt'];
  if (!/^https:\/\//.test(l.buchung ?? '')) aus.push('Buchungsadresse fehlt');
  if (!Array.isArray(l.quellen) || !l.quellen.length || l.quellen.length > 8 || l.quellen.some((q) => typeof q?.titel !== 'string' || !q.titel || q.titel.length > 120 || !wirt(q.url))) aus.push('Quelle fehlt');
  for (const h of [l.von, l.nach]) if (!h?.ort || !h.land || !Number.isFinite(h.lat) || !Number.isFinite(h.lon) || !h.tz) return [...aus, 'Hafen unvollständig'];
  for (const h of [l.von, l.nach]) if (h.bahnhof && distanzKm(h, h.bahnhof) > 40 && !h.bahnhof.weit) aus.push(`Bahnhof ${h.bahnhof.name} ist ${Math.round(distanzKm(h, h.bahnhof))} km vom Hafen weg`);
  if (typeof (l.bemerkung ?? '') !== 'string' || (l.bemerkung ?? '').length > 700) aus.push('Bemerkung zu lang');
  if (![true, false, null, undefined].includes(l.fusspassagiere)) aus.push('Fusspassagiere unklar');
  if (![true, false, undefined].includes(l.gerechnet)) aus.push('Ankunft gerechnet oder nicht, unklar');
  if (!['freiwillig', 'unbekannt', 'pflicht', 'keine', undefined].includes(l.kabine) || !['reederei', 'zweitquelle', undefined].includes(l.beleg)) aus.push('Kabine oder Beleg unbekannt');
  if (l.checkinMin !== null && l.checkinMin !== undefined && !(Number.isInteger(l.checkinMin) && l.checkinMin >= 0 && l.checkinMin <= 360)) aus.push('Check-in unlesbar');
  if ((l.saisonBis && !TAG.test(l.saisonBis)) || (l.ausfall !== undefined && !(Array.isArray(l.ausfall) && l.ausfall.every((t) => TAG.test(t))))) aus.push('Datum bei Saison oder Ausfall unlesbar');
  if (!Array.isArray(l.abfahrten) || l.abfahrten.length > 500) return [...aus, 'Abfahrten fehlen'];
  if (l.spaeter !== undefined && (!Array.isArray(l.spaeter) || !l.spaeter.length || l.spaeter.length > 200 || !l.abfahrten.length || l.spaeter.some((a) => !a?.von || !a.bis))) return [...aus, 'Spätere Abfahrten brauchen Anfang und Ende und einen heutigen Fahrplan'];
  const km = distanzKm(l.von, l.nach);
  for (const a of [...l.abfahrten, ...(l.spaeter ?? [])]) {
    if (!ZEIT.test(a?.ab) || !ZEIT.test(a.an) || !Number.isInteger(a.anTag) || !Array.isArray(a.tage) || !a.tage.length || a.tage.some((t) => !Number.isInteger(t) || t < 1 || t > 7)) { aus.push(`Abfahrt unlesbar ${JSON.stringify(a)}`); continue; }
    if ((a.von && !TAG.test(a.von)) || (a.bis && !TAG.test(a.bis)) || (a.von && a.bis && a.von > a.bis)) aus.push(`Gültigkeit unlesbar ${a.von} ${a.bis}`);
    const min = minuten(l, a); const kmh = km / (min / 60);
    if (min < (km < 12 ? 8 : 20) || kmh > 75 || kmh < (km < 12 ? 3 : 6)) aus.push(`Überfahrt ${a.ab}–${a.an} (+${a.anTag}) dauert ${Math.round(min / 6) / 10} Std. für ${Math.round(km)} km Luftlinie`);
  }
  return aus;
}

/** Quellen dürfen nur auf Websites zeigen, die in der Tabelle des Programms schon vorkommen, als Quelle oder als Buchungsseite der Reederei. */
export function fremdeQuellen(grund) {
  const bekannt = new Set(grund.flatMap((l) => [l.buchung, ...l.quellen.map((q) => q.url)].map(wirt)));
  return (l) => l.quellen.map((q) => wirt(q.url)).filter((h) => !bekannt.has(h));
}

/** Der Tag, an dem zuletzt eine Linie gelesen wurde. */
export const stand = (tabelle) => tabelle.reduce((s, l) => ((l.gelesen ?? ERSTMALS) > s ? l.gelesen : s), ERSTMALS);

/** Setzt neue Fahrzeiten in die Tabelle des Programms ein. Stimmt an einer Linie etwas nicht, gilt nichts davon. */
export function verbinde(grund, neu) {
  if (!Array.isArray(neu) || neu.length !== grund.length) throw new Error('andere Zahl von Linien');
  const nach = new Map(neu.map((l) => [l?.id, l]));
  const fremd = fremdeQuellen(grund);
  return grund.map((g) => {
    const n = nach.get(g.id);
    if (!n) throw new Error(`${g.id} fehlt`);
    const felder = [...FELDER, 'gelesen', 'versucht'];
    const l = { ...Object.fromEntries(Object.entries(g).filter(([f]) => !felder.includes(f))), ...Object.fromEntries(felder.filter((f) => f in n).map((f) => [f, n[f]])) };
    const schlecht = [...maengel(l), ...[l.gelesen, l.versucht].filter((t) => t !== undefined && !TAG.test(t)).map(() => 'Lesedatum unlesbar')];
    if (!schlecht.length) schlecht.push(...fremd(l).map((h) => `unbekannte Quelle ${h}`));
    if (schlecht.length) throw new Error(`${g.id}: ${schlecht[0]}`);
    return l;
  });
}

const STUNDE = 3600e3;
const HOECHSTENS = 4e6; // Zeichen der ganzen Tabelle
const ZEILE = 1.9e6; // Eine Zeile der Datenbank fasst 2 MB, Umlaute zählen dort doppelt
/** Für die Datenbank: nur, was sich ohne neue Fassung ändert. Häfen und Reedereien stehen im Programm. */
export const knapp = (tabelle) => JSON.stringify(tabelle.map((l) => Object.fromEntries(['id', ...FELDER, 'gelesen', 'versucht'].filter((f) => f in l).map((f) => [f, l[f]]))));
/**
 * Hält die Fährzeiten aktuell. Höchstens alle sechs Stunden fragt der Dienst nach, nach einem Fehler eine Stunde später.
 * ablage: { lies(), schreibe(z) } mit z = { etag, geholt, text }. nimm: bekommt die neue Tabelle.
 */
export function nachfuehrung({ grund, quelle, ablage, nimm, hole = (...a) => fetch(...a), jetzt = Date.now }) {
  const lage = { stand: stand(grund), geholt: null, fehler: null };
  let etag = null; let wieder = 0; let laeuft = null;
  const setzeEin = (text) => {
    const neu = verbinde(grund, JSON.parse(text));
    if (stand(neu) < stand(grund)) return; // das Programm ist jünger als die geholte Tabelle
    nimm(neu); lage.stand = stand(neu);
  };
  const alt = quelle ? ablage.lies() : null;
  if (alt) { try { setzeEin(alt.text); ({ etag } = alt); lage.geholt = alt.geholt; wieder = alt.geholt + 6 * STUNDE; } catch (e) { console.warn('Gespeicherte Fährzeiten passen nicht mehr', e.message); } }

  async function frage() {
    wieder = jetzt() + STUNDE;
    try {
      const r = await hole(quelle, { headers: { 'user-agent': 'ohne-flug', ...(etag && { 'if-none-match': etag }) }, signal: AbortSignal.timeout(20e3) });
      if (r.status !== 304) {
        if (!r.ok) throw new Error(`Antwort ${r.status}`);
        const text = await r.text();
        if (text.length > HOECHSTENS) throw new Error('Tabelle zu gross');
        setzeEin(text);
        const kurz = knapp(JSON.parse(text));
        if (new TextEncoder().encode(kurz).length > ZEILE) throw new Error('Tabelle zu gross für die Datenbank');
        etag = r.headers.get('etag');
        ablage.schreibe({ etag, geholt: jetzt(), text: kurz });
      }
      Object.assign(lage, { geholt: jetzt(), fehler: null }); wieder = jetzt() + 6 * STUNDE;
    } catch (e) { lage.fehler = e.message; console.error('Fährzeiten nicht übernommen', e.message); }
  }
  return {
    lage: () => ({ ...lage }),
    /** Fragt nach, wenn es Zeit ist. Gibt ein Versprechen zurück, solange etwas läuft, sonst null. */
    pflege() {
      if (!laeuft && quelle && jetzt() >= wieder) laeuft = frage().finally(() => { laeuft = null; });
      return laeuft;
    },
  };
}
