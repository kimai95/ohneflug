// Kaufreihenfolge für Hin- und Rückfahrt. Eigene Datei, damit die Tests sie auch laden können.
const datumText = (d) => { const [j, m, t] = d.split('-').map(Number); return `${t}.${m}.${j}`; };
const verkaufAb = (v) => v.kaeufe.filter((k) => !k.frei && k.verkauf.stufe === 'zu').map((k) => k.verkauf.ab).sort().at(-1) ?? null;

/** hin und zurueck: die empfohlenen Verbindungen. */
export function rueckplan(hin, zurueck) {
  const [a, b] = [verkaufAb(hin), verkaufAb(zurueck)];
  if (!a && !b) return 'Beide Richtungen sollten im Verkauf sein. Kauf sie direkt nacheinander, sobald deine Daten feststehen.';
  const spaet = [a, b].filter(Boolean).sort().at(-1);
  if (a && b) return `Kauf noch nichts. Ab etwa ${datumText(spaet)} bekommst du Hin- und Rückfahrt zusammen.`;
  if (b) return `Die Rückfahrt ist erst ab etwa ${datumText(b)} ganz im Verkauf. Kauf die Hinfahrt nur dann schon jetzt, wenn du sie auch ohne feste Rückfahrt willst.`;
  return `Die Hinfahrt ist erst ab etwa ${datumText(a)} ganz im Verkauf. Warte mit der Rückfahrt, bis du beides bekommst.`;
}
