// Personenzahl, Halbtax und GA: Welches Ticket braucht es, und wo hilft das Abo?
// Grundlage sind die Angaben der SBB vom 26.12.2026 (QUELLEN.sbbbed, QUELLEN.sbbga).

export const HOECHSTENS = 9;
export class Reisendenfehler extends Error {}

/** Ergänzt fehlende Angaben. ohne, halbtax, ga: Anzahl Personen je Abo. */
export function pruefeReisende(roh) {
  const r = { ohne: 0, halbtax: 0, ga: 0, ...(roh ?? { ohne: 1 }) };
  const zahlen = [r.ohne, r.halbtax, r.ga];
  if (!zahlen.every((n) => Number.isInteger(n) && n >= 0)) throw new Reisendenfehler('Die Zahl der Reisenden ist ungültig. Lade die Seite neu.');
  const anzahl = zahlen.reduce((a, b) => a + b, 0);
  if (!anzahl) throw new Reisendenfehler('Gib mindestens eine Person an.');
  if (anzahl > HOECHSTENS) throw new Reisendenfehler(`Such für höchstens ${HOECHSTENS} Personen. Für grössere Gruppen haben die Bahnen eigene Angebote.`);
  return { ohne: r.ohne, halbtax: r.halbtax, ga: r.ga, anzahl };
}

export const EINE_PERSON = pruefeReisende();
export const personen = (n) => (n === 1 ? '1 Person' : `${n} Personen`);

const inland = (z) => z.von.land === 'CH' && z.nach.land === 'CH';
// Tageszüge ohne Platzpflicht darf man auf der Schweizer Strecke mit dem GA benützen, auch wenn sie ins Ausland weiterfahren
const freierZug = (z) => !z.produkt.nacht && !z.produkt.faehre && ['COACH', 'BUS'].every((m) => m !== z.modus) && ['freiwillig', 'keine'].includes(z.produkt.reservierung);
// Der Badische Bahnhof liegt in Basel, dort halten aber nicht alle Züge. Sicher ist Basel SBB.
const brauchbar = (h) => h.land === 'CH' && !/basel bad/i.test(h.name);

/**
 * Bahnhof, bis zu dem (oder ab dem) ein GA die Schweizer Strecke eines Auslandtickets abdeckt.
 * null, wenn das Ticket nicht genau einmal über die Grenze führt oder das GA nichts bringt.
 */
export function abostrecke(teil) {
  const hinaus = teil[0].von.land === 'CH';
  if (hinaus === (teil.at(-1).nach.land === 'CH')) return null;
  const zuege = hinaus ? teil : [...teil].reverse();
  const i = zuege.findIndex((z) => !inland(z));
  const grenzzug = zuege[i];
  // Halte in der Richtung von der Schweiz weg
  const halte = [{ ...grenzzug.von, zeit: grenzzug.ab }, ...(grenzzug.halte ?? []), { ...grenzzug.nach, zeit: grenzzug.an }];
  if (!hinaus) halte.reverse();
  if (halte[0].land !== 'CH') return null;
  let k = 0;
  if (freierZug(grenzzug)) while (halte[k + 1]?.land === 'CH' && (brauchbar(halte[k + 1]) || !brauchbar(halte[k]))) k += 1;
  if (i === 0 && k === 0) return null; // das Ticket beginnt schon an der Grenze oder am Einstieg in den Pflichtzug
  return { hinaus, halt: halte[k], imZug: k > 0, zuege: hinaus ? teil.slice(i) : teil.slice(0, teil.length - i) };
}

const ART = (z) => (z.produkt.art === 'TGV Lyria' ? 'lyria' : z.produkt.art === 'EuroCity' && [z.von.land, z.nach.land].includes('IT') ? 'eurocity' : /nightjet/i.test(z.produkt.art) ? 'nightjet' : null);

/** Was Halbtax und GA für ein Ticket bedeuten. */
export function aboFuer(teil, r) {
  const leer = { frei: false, texte: [], strecke: null, personen: r.anzahl, quellen: [], sbb: false };
  if (!r.halbtax && !r.ga) return leer;
  const nurGa = r.ga === r.anzahl;
  if (teil.every((z) => inland(z) && z.produkt.kern[0] === 'sbb')) {
    const texte = [];
    if (nurGa) texte.push('Mit dem GA brauchst du hier kein Ticket.');
    else if (r.ga) texte.push(`Mit GA braucht es hier kein Ticket. Kauf nur für ${personen(r.anzahl - r.ga)}.`);
    if (r.halbtax) texte.push(`Gib im Shop das Halbtax${r.anzahl - r.ga > 1 ? ` für ${personen(r.halbtax)}` : ''} an, dann ist das Ticket günstiger.`);
    return { ...leer, frei: nurGa, texte, personen: r.anzahl - r.ga, quellen: ['sbbga'] };
  }
  if (!teil.some((z) => (z.von.land === 'CH') !== (z.nach.land === 'CH'))) return leer;
  const texte = [];
  const strecke = abostrecke(teil);
  const ort = strecke?.halt.name;
  if (r.ga && strecke) {
    if (nurGa) texte.push(`${strecke.hinaus ? `Das GA gilt bis ${ort}, darum beginnt das Ticket erst dort.` : `Das GA gilt ab ${ort}, darum endet das Ticket schon dort.`}${strecke.imZug ? ` Du bleibst im gleichen Zug, eine Reservierung gilt aber nur ${strecke.hinaus ? 'ab' : 'bis'} ${ort}.` : ''}`);
    else texte.push(`Mit GA braucht es das Ticket nur ${strecke.hinaus ? 'ab' : 'bis'} ${ort}. Kauf für ${personen(r.ga)} ein eigenes Ticket.`);
  }
  const besondere = new Set(teil.map(ART).filter(Boolean));
  if (besondere.has('lyria')) {
    const l = teil.find((z) => ART(z) === 'lyria');
    const wo = teil.length > 1 ? `im TGV Lyria von ${l.von.name} nach ${l.nach.name}` : 'im TGV Lyria';
    if (r.ga) texte.push(`Mit GA gibt es bei der SBB bis zu 20 % Rabatt auf den Normalpreis ${wo}.`);
    if (r.halbtax) texte.push(`Mit Halbtax gibt es bei der SBB einen Rabatt auf den Normalpreis ${wo}.`);
    texte.push('Vergleich diesen Preis mit dem günstigsten ohne Abo.');
  }
  if (besondere.has('eurocity')) texte.push('Mit Halbtax oder GA ist der Normalpreis im EuroCity für die Schweizer Strecke tiefer, beim Sparpreis gibt es keinen Rabatt.');
  if (besondere.has('nightjet')) texte.push('Mit Halbtax oder GA gibt es beim Nightjet einen ermässigten Normalpreis, bei der Sparschiene keinen Rabatt.');
  if (!besondere.size && r.halbtax && strecke && teil.some((z) => z.produkt.preis === 'dynamisch')) {
    texte.push(`Beim Sparpreis ins Ausland zählt das Halbtax nicht. Vergleich zwei Wege: ein Ticket für die ganze Strecke, oder ein Schweizer Billett mit Halbtax ${strecke.hinaus ? `bis ${ort} und ab dort` : `ab ${ort} und bis dort`} ein eigenes.`);
  }
  return { frei: false, texte, strecke: r.ga ? strecke : null, nurGa, personen: strecke && r.ga && !nurGa ? r.anzahl - r.ga : r.anzahl, quellen: texte.length ? ['sbbbed', 'sbbga'] : [], sbb: besondere.has('lyria') || besondere.has('eurocity') };
}
