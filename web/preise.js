// Preise, die du im Shop siehst und einträgst: lesen, umrechnen, zusammenzählen. Ohne Zugriff auf die Seite, damit es sich prüfen lässt.

export const WAEHRUNGEN = ['CHF', 'EUR', 'GBP', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'ISK', 'TRY'];
const JE_SHOP = [[/^SBB/, 'CHF'], [/National Rail|Eurostar|Translink|Stena Line Rail|SailRail/, 'GBP'], [/^SJ|Snälltåget/, 'SEK'], [/^Vy/, 'NOK'], [/^DSB/, 'DKK'], [/^PKP/, 'PLN'], [/ČD|RegioJet/, 'CZK'], [/MÁV/, 'HUF'], [/^CFR/, 'RON'], [/TCDD/, 'TRY']];
/** In dieser Währung zeigt der Shop meistens an. Im Feld lässt sie sich ändern. */
export const waehrungFuer = (k) => JE_SHOP.find(([r]) => r.test(k.shop?.name ?? ''))?.[1] ?? 'EUR';

/** Zahl aus der Eingabe: «79.99», «79,99», «1'234.50», «€ 1.234,50». Leer gibt null, Unlesbares NaN. */
export function betragAus(text) {
  const t = String(text).replace(/[\s\u00a0'’]|€|£|CHF|EUR|GBP|Fr\.?|kr|\.?[–-]+$/gi, '');
  if (!t) return null;
  if (!/^\d[\d.,]*$/.test(t)) return NaN;
  const teile = t.split(/[.,]/);
  const ende = teile.length > 1 && teile.at(-1).length !== 3 ? teile.pop() : ''; // drei Ziffern nach dem Zeichen sind Tausender
  if (ende.length > 2 || (teile.length > 1 && teile.slice(1).some((x) => x.length !== 3))) return NaN;
  return Number(`${teile.join('')}.${ende || 0}`);
}

/** Dasselbe Ticket kommt oft in mehreren Verbindungen vor. Mit diesem Schlüssel gilt der Preis überall. */
export const schluessel = (k, reisende = {}) => JSON.stringify([k.shop?.name ?? k.betreiberUrl ?? '', k.von, k.nach, k.datum, k.abzeit, k.zuege, reisende.ohne ?? 0, reisende.halbtax ?? 0, reisende.ga ?? 0]);

const zahl = (n, stellen) => n.toFixed(stellen).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
export const betragText = (betrag, waehrung) => `${waehrung} ${zahl(betrag, Number.isInteger(betrag) ? 0 : 2)}`;

/**
 * Zählt die Preise einer Verbindung zusammen. preisVon(ticket) gibt { betrag, waehrung } oder null.
 * franken ist null, solange ein Wechselkurs fehlt. Dann stehen die Beträge je Währung in teile.
 */
export function summe(v, preisVon, kurse) {
  const noetig = v.kaeufe.filter((k) => !k.frei);
  const mit = noetig.map((k) => [k, preisVon(k)]).filter(([, p]) => p);
  const teile = {};
  for (const [, p] of mit) teile[p.waehrung] = (teile[p.waehrung] ?? 0) + p.betrag;
  const kurs = (w) => (w === 'CHF' ? 1 : kurse?.jeEuro[w] ? kurse.jeEuro.CHF / kurse.jeEuro[w] : null);
  const inFranken = Object.entries(teile).map(([w, b]) => (kurs(w) === null ? null : b * kurs(w)));
  return {
    noetig: noetig.length, eingetragen: mit.length, fehlen: noetig.filter((k) => !preisVon(k)).map((k) => k.nr), ganz: noetig.length > 0 && mit.length === noetig.length,
    teile, umgerechnet: Object.keys(teile).some((w) => w !== 'CHF'), franken: inFranken.includes(null) ? null : inFranken.reduce((a, b) => a + b, 0),
  };
}

/** «rund CHF 214», ohne Kurs «EUR 79.90 und GBP 49.50». */
export function summenText(s) {
  if (s.franken === null) return Object.entries(s.teile).map(([w, b]) => betragText(Math.round(b * 100) / 100, w)).join(' und ');
  return s.umgerechnet ? `rund ${betragText(Math.round(s.franken), 'CHF')}` : betragText(Math.round(s.franken * 100) / 100, 'CHF');
}

/** Platz der günstigsten Verbindung, wenn mindestens zwei ganz ausgefüllt sind und eine klar vorne liegt, sonst -1. */
export function guenstigste(summen) {
  const ganze = summen.map((s, i) => ({ i, f: s.ganz ? s.franken : null })).filter((x) => x.f !== null).sort((a, b) => a.f - b.f);
  return ganze.length > 1 && Math.round(ganze[0].f) < Math.round(ganze[1].f) ? ganze[0].i : -1;
}
