// Lange Suchen laufen im Hintergrund. Die Seite fragt alle paar Sekunden kurz nach, statt auf eine einzige Antwort zu warten:
// Ein Handy bricht eine Anfrage nach einer Minute ab, und schon früher, wenn der Bildschirm sperrt.
import { createHash } from 'node:crypto';

const GEDULD_MS = 2500; // so lange wartet eine Nachfrage auf das Ergebnis
const BEHALTEN_MS = 10 * 60e3;
const HOECHSTENS = 30;

class Abgebrochen extends Error {}
export class Andrang extends Error {}
const auftraege = new Map();

function raeumeAuf() {
  for (const [id, a] of auftraege) if (a.fertigSeit && (Date.now() - a.fertigSeit > BEHALTEN_MS || auftraege.size > HOECHSTENS)) auftraege.delete(id);
}

/**
 * Startet eine Suche oder hängt sich an die gleiche, die schon läuft.
 * arbeit(schritt): schritt(text) meldet, was gerade geschieht, und bricht ab, wenn niemand mehr wartet.
 * grenze: { alle, eine, wer }. Laufen schon so viele Suchen, insgesamt oder von dieser Stelle, beginnt keine neue.
 * Alle teilen sich eine Schlange beim Fahrplandienst.
 */
export function starte(art, frage, arbeit, grenze = null) {
  raeumeAuf();
  const id = createHash('sha256').update(JSON.stringify([art, frage])).digest('hex').slice(0, 16);
  let a = auftraege.get(id);
  if (!a || a.fehler) {
    const laufend = [...auftraege.values()].filter((x) => !x.fertigSeit);
    if (grenze && (laufend.length >= grenze.alle || laufend.filter((x) => x.wer === grenze.wer).length >= grenze.eine)) throw new Andrang('Gerade laufen viele Suchen. Versuch es in einer Minute nochmals.');
    a = { id, wer: grenze?.wer, stand: '', wartende: 0, abgebrochen: false, daten: null, fehler: null, fertigSeit: null };
    const schritt = (text) => {
      if (a.abgebrochen) throw new Abgebrochen();
      if (text) a.stand = text;
    };
    a.ende = Promise.resolve().then(() => arbeit(schritt)).then((daten) => { a.daten = daten; }, (e) => { a.fehler = e; }).then(() => { a.fertigSeit = Date.now(); });
    auftraege.set(id, a);
  }
  a.wartende += 1;
  return a;
}
export const auftragMit = (id) => auftraege.get(id) ?? null;

/** Wartet kurz. Gibt die Daten zurück, null wenn die Suche noch läuft, und wirft den Fehler der Suche. */
export async function warteAuf(a, geduld = GEDULD_MS) {
  let uhr;
  await Promise.race([a.ende, new Promise((r) => { uhr = setTimeout(r, geduld); })]);
  clearTimeout(uhr);
  if (a.fehler) throw a.fehler;
  return a.daten;
}

/** Die Seite sucht etwas anderes. Wartet sonst niemand, hört die alte Suche auf und macht der neuen Platz. */
export function verwirf(id) {
  const a = auftraege.get(id);
  if (!a || a.fertigSeit) return;
  a.wartende -= 1;
  if (a.wartende > 0) return;
  a.abgebrochen = true;
  auftraege.delete(id);
}
