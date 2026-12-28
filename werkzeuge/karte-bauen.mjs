// Baut web/karte.json: die Küsten Europas und die Bahnhöfe als Punkte.
// Küsten: aus den Kartenbildern «Natural Earth II» (gemeinfrei, naturalearthdata.com), wie sie dem Paket cesium beiliegen.
// Aufruf: SHARP=<Projekt mit sharp in node_modules> node werkzeuge/karte-bauen.mjs <Ordner NaturalEarthII>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { BAHNHOEFE } from '../src/bahnhoefe.mjs';

const sharp = createRequire(path.join(process.env.SHARP ?? '.', 'package.json'))('sharp');
const GRAD = 0.17578125; // je Bildpunkt auf Stufe 2
const KACHEL = 256;
const [W, O, S, N] = [-40, 75, 12, 78];

const kacheln = [3, 4, 5].flatMap((x) => [3, 2].map((y) => ({ input: path.join(process.argv[2], '2', String(x), `${y}.jpg`), left: (x - 3) * KACHEL, top: (3 - y) * KACHEL })));
const breite = 3 * KACHEL;
const bild = await sharp({ create: { width: breite, height: 2 * KACHEL, channels: 3, background: '#000' } }).composite(kacheln).removeAlpha().raw().toBuffer();

// Wert je Bildpunkt: über 0 ist Land. Auf dem Wasser ist Blau immer deutlich stärker als Grün.
const [x0, y0] = [Math.round((W + 45) / GRAD), Math.round((90 - N) / GRAD)];
const [b, h] = [Math.round((O - W) / GRAD), Math.round((N - S) / GRAD)];
const wert = (x, y) => {
  if (x <= 0 || y <= 0 || x >= b - 1 || y >= h - 1) return -1; // Rand gilt als Wasser, damit jede Küste geschlossen ist
  const i = ((y + y0) * breite + x + x0) * 3;
  return Math.max(-1, Math.min(1, (bild[i + 1] - bild[i + 2] + 20) / 30));
};

// Küstenlinien zwischen den Bildpunkten verfolgen (marching squares)
const naechste = new Map();
const kante = (x, y, s) => `${x},${y},${s}`; // s: w waagrecht ab (x, y), l senkrecht ab (x, y)
const punkt = (k) => {
  const [x, y, s] = k.split(',').map((t, i) => (i < 2 ? Number(t) : t));
  const [a, c] = [wert(x, y), s === 'w' ? wert(x + 1, y) : wert(x, y + 1)];
  const t = a / (a - c);
  return [W + (x + (s === 'w' ? t : 0) + 0.5) * GRAD, N - (y + (s === 'l' ? t : 0) + 0.5) * GRAD];
};
for (let y = 0; y < h - 1; y += 1) {
  for (let x = 0; x < b - 1; x += 1) {
    const [lo, ro, ru, lu] = [wert(x, y), wert(x + 1, y), wert(x + 1, y + 1), wert(x, y + 1)].map((v) => v > 0);
    const [oben, rechts, unten, links] = [kante(x, y, 'w'), kante(x + 1, y, 'l'), kante(x, y + 1, 'w'), kante(x, y, 'l')];
    // Land liegt immer rechts der Laufrichtung
    const zug = (von, nach) => naechste.set(von, nach);
    if (lo && ru && !ro && !lu) { zug(oben, rechts); zug(unten, links); continue; }
    if (ro && lu && !lo && !ru) { zug(rechts, unten); zug(links, oben); continue; }
    const an = [[lo, ro, oben], [ro, ru, rechts], [ru, lu, unten], [lu, lo, links]];
    const von = an.find(([p, q]) => p && !q); const nach = an.find(([p, q]) => !p && q);
    if (von && nach) zug(von[2], nach[2]);
  }
}
const ringe = [];
while (naechste.size) {
  const [start] = naechste.keys();
  const ring = [];
  for (let k = start; naechste.has(k);) { const n = naechste.get(k); naechste.delete(k); ring.push(punkt(k)); k = n; }
  ringe.push(ring);
}

const flaeche = (r) => Math.abs(r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * y; }, 0) / 2);
/** Lässt Punkte weg, die weniger als `weit` Grad neben der Linie liegen (Douglas-Peucker). */
function vereinfacht(p, weit) {
  if (p.length < 3) return p;
  const [[ax, ay], [bx, by]] = [p[0], p.at(-1)];
  const l = Math.hypot(bx - ax, by - ay);
  let [m, wo] = [0, 0];
  p.forEach(([x, y], i) => { const d = l ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / l : Math.hypot(x - ax, y - ay); if (d > m) [m, wo] = [d, i]; });
  return m <= weit ? [p[0], p.at(-1)] : [...vereinfacht(p.slice(0, wo + 1), weit).slice(0, -1), ...vereinfacht(p.slice(wo), weit)];
}
const hundertstel = (r) => r.map((p) => p.map((v) => Math.round(v * 100)));
/** Erster Punkt ganz, danach nur die Schritte: das macht die Datei klein. */
const schritte = (punkte) => punkte.flatMap(([x, y], i) => (i ? [x - punkte[i - 1][0], y - punkte[i - 1][1]] : [x, y]));

const land = ringe.filter((r) => flaeche(r) > 0.06).sort((a, c) => flaeche(c) - flaeche(a))
  .map((r) => { const mitte = Math.floor(r.length / 2); return [...vereinfacht(r.slice(0, mitte + 1), 0.03).slice(0, -1), ...vereinfacht([...r.slice(mitte), r[0]], 0.03).slice(0, -1)]; })
  .map((r) => schritte(hundertstel(r)));

// Bahnhöfe: je Feld von rund 3 km einer, der wichtigste. Drei Klassen nach Bedeutung.
const felder = new Map();
for (const { x, y, g } of BAHNHOEFE) {
  const id = `${Math.round(x / 0.045)}|${Math.round(y / 0.03)}`;
  if (!(felder.get(id)?.g >= g)) felder.set(id, { x, y, g });
}
const klasse = (g) => (g >= 6 ? 2 : g >= 4 ? 1 : 0);
const bahnhoefe = [0, 1, 2].map((k) => schritte(hundertstel([...felder.values()].filter((f) => klasse(f.g) === k).map((f) => [f.x, f.y]).sort((a, c) => Math.round(a[1] * 2) - Math.round(c[1] * 2) || a[0] - c[0]))));

const text = JSON.stringify({ land, bahnhoefe });
fs.writeFileSync(new URL('../web/karte.json', import.meta.url), text);
console.log(`${land.length} Küsten mit ${land.reduce((n, r) => n + r.length / 2, 0)} Punkten, ${bahnhoefe.map((k) => k.length / 2).join(' + ')} Bahnhöfe, ${Math.round(text.length / 1024)} KB`);
