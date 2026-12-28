// «Wohin?»: Ziele nach Reisezeit ordnen. Reine Rechnung, ohne Seite, damit sie sich testen lässt.

export const MERKMALE = [['alle', 'Alle'], ['meer', 'Am Meer'], ['berge', 'In den Bergen'], ['see', 'Am See'], ['gross', 'Grosse Städte'], ['klein', 'Kleine Städte']];

/** Höchstens vier Zeitstufen bis zur Grenze, in Stunden: 8 → [2, 4, 6, 8]. Karte und Liste brauchen die gleichen. */
export function stufen(grenze) {
  const schritt = Math.ceil(grenze / 4);
  const aus = [];
  for (let s = schritt; s < grenze; s += schritt) aus.push(s);
  return [...aus, grenze];
}
export const stufeVon = (minuten, st) => st.findIndex((s) => minuten <= s * 60);

export const passende = (ziele, { grenze, art }) => ziele.filter((z) => z.minuten <= grenze * 60 && (art === 'alle' || z.art.includes(art)));

/** Ziele je Zeitstufe, das Nächste zuerst. Leere Stufen fallen weg. */
export function gruppen(ziele, { grenze, art }) {
  const st = stufen(grenze);
  const liste = passende(ziele, { grenze, art });
  return st
    .map((bis, i) => ({ stufe: i, von: i ? st[i - 1] : 0, bis, ziele: liste.filter((z) => stufeVon(z.minuten, st) === i) }))
    .filter((g) => g.ziele.length);
}
export const kurz = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
