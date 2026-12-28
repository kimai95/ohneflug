// Preise: Spannen der SNCF für Züge in Frankreich und Wechselkurse der Europäischen Zentralbank.
import ROH from '../daten/preise-frankreich.json' with { type: 'json' };
import { distanzKm } from './land.mjs';
import { lies, schreibe } from './speicher.mjs';
import { Fahrplanfehler } from './fahrplan.mjs';

const UMKREIS_KM = 1;
const ORTE = ROH.orte.map(([name, lat, lon], nr) => ({ nr, name, lat, lon }));

/** Bahnhöfe der Preisliste bei diesem Halt, der nächste zuerst. In Paris liegen zwei Bahnhöfe nahe beisammen. */
const beim = (ort) => ORTE.map((o) => ({ ...o, km: Math.abs(o.lat - ort.lat) > 0.02 || Math.abs(o.lon - ort.lon) > 0.03 ? Infinity : distanzKm(o, ort) }))
  .filter((o) => o.km <= UMKREIS_KM).sort((a, b) => a.km - b.km);

const ARTEN = (z) => {
  if (z.produkt.art === 'OUIGO') return /tc|classique/i.test(z.zug.replace(/ouigo/i, '')) ? ['ouigoZug'] : ['ouigo'];
  if (z.produkt.art === 'TGV INOUI') return /tgv|inoui/i.test(z.zug) ? ['inoui'] : []; // ein ICE in Frankreich steht nicht in der Liste
  if (z.produkt.art === 'Intercités') return z.modus === 'NIGHT_RAIL' || /^icn|nuit/i.test(z.zug) ? ['nachtSitz'] : ['ic'];
  return [];
};

/** Tiefster und höchster Preis eines Zugs, 2. Klasse, Normaltarif, eine Person. null, wenn die SNCF dazu nichts veröffentlicht. */
export function spanneVon(z) {
  if (z.von.land !== 'FR' || z.nach.land !== 'FR' || !/sncf/i.test(z.betreiber ?? '')) return null;
  const [a, b] = [beim(z.von)[0], beim(z.nach)[0]];
  if (!a || !b || a.nr === b.nr) return null;
  const name = a.nr < b.nr ? `${a.nr}-${b.nr}` : `${b.nr}-${a.nr}`;
  const art = ARTEN(z).find((x) => ROH.preise[x]?.[name]);
  if (!art) return null;
  const [von, bis] = ROH.preise[art][name];
  const liege = art === 'nachtSitz' ? ROH.preise.nachtLiege[name] ?? null : null;
  return { zug: z.zug, von, bis, waehrung: 'EUR', liege: liege && { von: liege[0], bis: liege[1] }, stand: ROH.stand };
}

// ---------- Wechselkurse ----------

const EZB = process.env.ZUGSUCHE_KURSE || 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';

/** Referenzkurse der EZB: Wie viel ein Euro in der anderen Währung kostet. */
export function kurseAus(xml) {
  const datum = /time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1];
  const jeEuro = { EUR: 1 };
  for (const [, waehrung, kurs] of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) if (Number(kurs) > 0) jeEuro[waehrung] = Number(kurs);
  return datum && jeEuro.CHF ? { datum, jeEuro } : null;
}

let geladen = null;
/** Einmal am Tag holen, dann aus dem Speicher. */
export async function kurse() {
  if (geladen && geladen.bis > Date.now()) return geladen.kurse;
  let k = lies(EZB);
  if (!k) {
    try {
      const r = await fetch(EZB, { signal: AbortSignal.timeout(10000) });
      k = r.ok ? kurseAus(await r.text()) : null;
    } catch { /* unten gemeldet */ }
    if (!k) throw new Fahrplanfehler('Die Wechselkurse sind gerade nicht erreichbar.');
    schreibe(EZB, k);
  }
  geladen = { kurse: k, bis: Date.now() + 6 * 3600e3 };
  return k;
}
