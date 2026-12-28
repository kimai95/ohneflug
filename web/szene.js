// Gezeichnete Bilder: die Szene mit Zug, Brücke und Schiff und je ein Bild für bekannte Städte.
// Alle Farben kommen aus stil.css (--s-… und --b0 bis --b6), darum wechseln Tag und Nacht ohne neues Bild.

const B = 1600; // Breite der Szene. Schmal ist nur die Mitte zu sehen, breit auch die Ränder.
const M = 605; // hier beginnt die Mitte
const reihe = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const zufall = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const r1 = (n) => Math.round(n * 10) / 10;
const zacken = (...punkte) => `M${punkte.map((p) => p.join(' ')).join('L')}Z`;

function sterne() {
  return reihe(230, (i) => {
    const [x, y] = [zufall(i * 2 + 1) * B, zufall(i * 2 + 2) * 205];
    const mitte = x > M && x < M + 390;
    if ((mitte && x < M + 318 && y < 112) || Math.hypot(x - 928, y - 164) < 40) return ''; // nicht hinter dem Titel und dem Mond
    return `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(0.5 + (i % 4) * 0.28)}" opacity="${r1(0.35 + (i % 5) * 0.14)}"/>`;
  });
}
/** Ein Berg mit Schnee: Spitze, halbe Breite, Fuss. */
const schnee = (x, y, g) => zacken([x, y], [x + 26 * g, y + 28 * g], [x + 16 * g, y + 32 * g], [x + 8 * g, y + 25 * g], [x, y + 36 * g], [x - 9 * g, y + 24 * g], [x - 19 * g, y + 28 * g]);

/** Der Zug: vorne und hinten derselbe Steuerwagen, einmal gespiegelt. Schmal hat er drei Wagen, breit fünf (stil.css). So passt er ganz ins Bild. */
function zug() {
  const SPITZE = 972; const ENDWAGEN = 126; const WAGEN = 88;
  const fenster = `<g class="s-fenster">${reihe(7, (i) => `<rect x="${r1(8.4 + i * 10.6)}" y="5" width="7" height="6" rx="1.4"/>`)}</g>`;
  const endwagen = `<path class="s-wagen" d="M0 2H86C105 2 117 7 123 13.500q2.500 3 2.500 4.600 0 1.900-2.200 1.900H0Z"/><path class="s-streifen" d="M0 13.500H123q2.500 3 2.500 4.600 0 1.900-2.200 1.900H0Z"/>${fenster}<path class="s-fenster" d="M93 5h5c9 .4 15 3 19 6.500H96q-3 0-3-3Z"/>`;
  const fuge = '<rect class="s-bruecke" x="-1" y="2" width="2" height="18"/>'; // liegt links und deckt den Wagen davor, darum von hinten nach vorne zeichnen
  const wagen = (x) => `<g transform="translate(${x} 0)"><path class="s-wagen" d="M0 2H${WAGEN}V20H0Z"/><path class="s-streifen" d="M0 13.500H${WAGEN}V20H0Z"/>${fenster}${fuge}</g>`;
  const vorne = SPITZE - ENDWAGEN; const hinten = vorne - WAGEN;
  return `<g class="s-ende"><g transform="translate(${hinten} 0) scale(-1 1)">${endwagen}</g></g><g class="s-mehr">${wagen(hinten - 2 * WAGEN)}${wagen(hinten - WAGEN)}</g>${wagen(hinten)}<g transform="translate(${vorne} 0)">${endwagen}${fuge}</g>`;
}

export function szene() {
  const deck = 252; const unten = 352;
  const boegen = reihe(39, (i) => `M${i * 43 - 27} ${unten}V${deck + 32}a16.5 16.5 0 0 1 33 0V${unten}Z`);
  const glanz = reihe(8, (i) => `<rect x="${861 + i * 5 + (i % 2) * 9}" y="${308 + i * 13}" width="${80 - i * 7}" height="3.4" rx="1.7" opacity="${r1(0.85 - i * 0.09)}"/>`);
  return `<svg class="s-bild" viewBox="0 0 ${B} 440" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
<defs><radialGradient id="s-schein"><stop class="s-schein" offset="0" stop-opacity=".75"/><stop class="s-schein" offset="1" stop-opacity="0"/></radialGradient><linearGradient id="s-meer" x1="0" y1="0" x2="0" y2="1"><stop class="s-meer1" offset="0"/><stop class="s-meer2" offset="1"/></linearGradient></defs>
<g class="s-sterne">${sterne()}</g>
<g class="s-sonne"><circle cx="901" cy="176" r="85" fill="url(#s-schein)"/><circle class="s-licht" cx="901" cy="176" r="34"/></g>
<g class="s-mond"><circle cx="928" cy="164" r="58" fill="url(#s-schein)"/><circle class="s-licht" cx="928" cy="164" r="23"/><g class="s-krater"><circle cx="919" cy="158" r="5"/><circle cx="936" cy="173" r="3.6"/><circle cx="938" cy="153" r="2.6"/></g></g>
<path class="s-berg" d="${zacken([0, 310], [0, 232], [70, 190], [130, 226], [205, 188], [262, 212], [318, 178], [392, 232], [452, 172], [506, 214], [548, 190], [605, 236], [633, 200], [657, 214], [697, 158], [723, 186], [743, 170], [783, 222], [819, 196], [851, 226], [887, 204], [927, 236], [957, 214], [1010, 238], [1074, 176], [1120, 212], [1158, 188], [1212, 230], [1290, 146], [1342, 204], [1392, 180], [1462, 232], [1530, 194], [1600, 236], [1600, 310])}"/>
<path class="s-schnee" d="${schnee(205, 188, 0.6)}${schnee(452, 172, 0.8)}${schnee(697, 158, 1)}${schnee(743, 170, 0.62)}${schnee(819, 196, 0.45)}${schnee(633, 200, 0.4)}${schnee(1074, 176, 0.8)}${schnee(1290, 146, 1.1)}"/>
<path class="s-huegel" d="M0 258C120 230 210 256 330 246S520 232 605 262C649 232 687 246 723 256S795 238 831 252 917 244 995 262C1090 236 1180 254 1290 246S1480 234 1600 256V320H0Z"/>
<rect y="300" width="${B}" height="140" fill="url(#s-meer)"/><g class="s-licht">${glanz}</g>
<path class="s-bruecke" fill-rule="evenodd" d="M0 ${deck}H${B}V${unten}H0Z${boegen}"/><rect class="s-deck" y="${deck - 4}" width="${B}" height="6"/>
<g class="s-zug"><g transform="translate(0 ${deck - 24})">${zug()}</g></g>
<g class="s-schiff"><g transform="translate(${M + 34} 344)"><path class="s-rumpf" d="M4 6H92L82 24H14Z"/><path class="s-deckhaus" d="M14 6V-4H78l7 10ZM24-4v-9H66l5 9Z"/><path class="s-streifen" d="M50-13v-9h10v9Z"/><g class="s-fenster">${reihe(7, (i) => `<rect x="${20 + i * 8}" y="-1" width="4.600" height="3.600" rx=".8"/>`)}</g><path class="s-gischt" d="M-6 25q8-6 16 0t16 0 16 0 16 0 16 0 16 0 16 0"/></g></g></svg>`;
}

// ---------- Städte ----------
// Zeichenfläche 150 × 200. Wasser und Boden reichen weit über den Rand, damit das Bild auch breit aufgeht.

const boden = (y, k) => `<path class="${k}" d="M-500 ${y}H650V420H-500Z"/>`;
const wellen = (y, k = 'b5') => `<path class="welle ${k}" d="M-504 ${y}q9-5 18 0${'t18 0'.repeat(62)}"/>`;
const saeulen = (von, n, abstand, y, b, h) => reihe(n, (i) => `<rect x="${von + i * abstand}" y="${y}" width="${b}" height="${h}"/>`);
const himmelslicht = (x, y, r) => `<circle class="b2" cx="${x}" cy="${y}" r="${r}"/>`;

const turmBarcelona = (x, h, w, k) => `<path class="${k}" d="M${x - w} 168C${x - w} ${r1(168 - h * 0.55)} ${r1(x - w * 0.45)} ${r1(168 - h * 0.86)} ${x} ${168 - h}C${r1(x + w * 0.45)} ${r1(168 - h * 0.86)} ${x + w} ${r1(168 - h * 0.55)} ${x + w} 168Z"/><circle class="b5" cx="${x}" cy="${166 - h}" r="2.600"/><g class="b5 licht">${[0.28, 0.42, 0.56, 0.68].map((t) => `<rect x="${x - 1.3}" y="${r1(163 - h * t)}" width="2.600" height="6" rx="1.300"/>`).join('')}</g>`;
const kuppel = (x, y, r) => `<path class="b5" d="M${x - r} ${y}a${r} ${r1(r * 1.15)} 0 0 1 ${2 * r} 0z"/><rect class="gold" x="${x - 0.9}" y="${r1(y - r * 1.15 - 8)}" width="1.800" height="8"/>`;
/** Reihe von Bogenfenstern, wie am Kolosseum. */
const bogenreihe = (von, n, abstand, y, b, h) => `<path d="${reihe(n, (i) => `M${von + i * abstand} ${y + h}v${-(h - b / 2)}a${b / 2} ${b / 2} 0 0 1 ${b} 0v${h - b / 2}z`)}"/>`;

const STADT = {
  barcelona: () => `${himmelslicht(114, 76, 19)}${turmBarcelona(50, 82, 9, 'b4')}${turmBarcelona(100, 82, 9, 'b4')}${turmBarcelona(63, 106, 10, 'b3')}${turmBarcelona(87, 106, 10, 'b3')}${turmBarcelona(75, 88, 9, 'b4')}<path class="b3" d="M34 168v-26l14-9h54l14 9v26z"/><path class="b5" d="M69 168v-13a6 6 0 0 1 12 0v13z"/>${boden(168, 'b6')}${wellen(178)}<path class="stamm" d="M20 168c1-14 0-22-3-30"/><path class="gruen" d="M17 139c-9-7-15-3-17 2 6-3 11-2 17-2zm0 0c-3-10-10-11-15-9 7 2 11 4 15 9zm0 0c2-10 9-12 15-9-7 1-11 4-15 9zm0 0c9-6 15-2 17 3-6-3-11-3-17-3z"/>`,
  london: () => `${himmelslicht(38, 74, 17)}<path class="b4" d="M-500 172v-20h360v-12h40v10h36v-16h30v14h34v-10h8v-7h4v7h12v-10h5v10h14v-12l4-8 4 8v12h20v-6h40v-12h18v8h30v-14h26v18h40v-10h36v14h300v20z"/><path class="b3" d="M84 162V88l4-3V74l9-24 9 24v11l4 3v74z"/><rect class="b4" x="87" y="86" width="20" height="21"/><circle class="b2" cx="97" cy="96.500" r="8.500"/><path class="zeiger" d="M97 96.500v-6M97 96.500l4 2.500"/><g class="b4">${saeulen(90, 3, 5.5, 114, 3, 50)}</g><path class="b3" fill-rule="evenodd" d="M-500 160H650V182H-500Z${reihe(30, (i) => `M${-488 + i * 38} 182a15 15 0 0 1 30 0z`)}"/>${boden(181, 'b6')}<path class="b5" d="M116 160v-16h26v16z"/><g class="b2">${reihe(3, (i) => `<rect x="${119 + i * 7}" y="147" width="5" height="4"/><rect x="${119 + i * 7}" y="153.500" width="5" height="4"/>`)}</g>`,
  helsinki: () => `<g class="nordlicht"><path d="M-300 70c100-40 180 10 300-10 30-26 46 8 76-14s44-20 74-8 180 20 300-20v30c-120 40-220 10-300 16-30-10-44 0-74 18S30 74 0 92-200 60-300 100z"/><path d="M-300 36c120-20 200 20 300 4 34-16 60 6 88-10s40-14 62-10 200 10 300-10v16c-100 16-220 4-300 8-24-4-38 6-62 16S34 46 0 62-200 36-300 54z"/></g>${himmelslicht(24, 74, 13)}<rect class="b4" x="60" y="84" width="30" height="26"/><g class="b3">${saeulen(61, 5, 6, 86, 3, 24)}</g>${kuppel(75, 84, 16)}<g class="b4"><rect x="36" y="100" width="12" height="14"/><rect x="102" y="100" width="12" height="14"/></g>${kuppel(42, 100, 7)}${kuppel(108, 100, 7)}<rect class="b3" x="30" y="110" width="90" height="38"/><path class="b4" d="M54 114l21-12 21 12z"/><g class="b4">${saeulen(56, 6, 7, 117, 3, 31)}${reihe(4, (i) => `<rect x="${22 - i * 5}" y="${148 + i * 5}" width="${106 + i * 10}" height="4"/>`)}</g>${boden(168, 'b6')}<g transform="translate(86 172)"><path class="rot" d="M0 4H50L44 14H6Z"/><path class="weiss" d="M7 4V-2H40l5 6ZM13-2v-5H32l3 5Z"/></g>${wellen(188, 'b2')}`,
  athen: () => `${himmelslicht(126, 70, 13)}<path class="b5" d="M-500 180v-14c200-20 420-10 500 4 10-20 16-34 28-42h94c12 8 18 24 28 42 100-14 300-24 500-4v14z"/><path class="fels" d="M20 138l10-10h90l10 10-16 5-20-3-24 5-30-4z"/><path class="b3" d="M33 86l42-19 42 19z"/><path class="b4" d="M45 84l30-13 30 13z"/><g class="b4"><rect x="36" y="93" width="78" height="29"/></g><g class="b3"><rect x="33" y="86" width="84" height="7"/>${saeulen(36.5, 8, 10, 93, 6, 29)}<rect x="30" y="121" width="90" height="4"/></g><rect class="b4" x="26" y="125" width="98" height="4"/>${boden(172, 'b6')}${wellen(182, 'b2')}<path class="gruen" d="M14 172c-6-12-2-28 2-38 4 10 8 26 2 38zM136 172c-5-10-2-23 2-31 3 8 7 21 2 31z"/>`,
  paris: () => `${himmelslicht(34, 74, 16)}<path class="b4" d="M-500 170v-18h380v-8h40v6h40v-10h30v8h10v-14l8-8h26l8 8v10h70v-8l8-8h30l8 8v12h40v-8h40v10h412v12z"/><path class="b3" d="M42 170C58 146 68 112 71.500 58h7C82 112 92 146 108 170H93C90 156 84 148 75 148S60 156 57 170Z"/><g class="b3"><rect x="73.600" y="34" width="2.800" height="26"/><rect x="69" y="66" width="12" height="4" rx="1"/><rect x="60" y="103" width="30" height="5" rx="1"/><rect x="51" y="132" width="48" height="6" rx="1"/></g><g class="b5 licht"><rect x="73" y="76" width="4" height="20" rx="2"/><path d="M67 129l4-18h8l4 18z"/></g>${boden(170, 'b6')}${wellen(182)}<path class="gruen" d="M-500 170c10-10 20-10 28 0${reihe(18, () => 'c6-9 20-9 28 0')}zM118 170${reihe(18, () => 'c6-9 20-9 28 0')}z"/>`,
  rom: () => `${himmelslicht(124, 70, 15)}<path class="b4" d="M-500 170v-14c200-12 400-10 520 0h110c160-14 320-10 520 0v14z"/><path class="b3" d="M22 170v-46c0-22 24-34 53-34 14 0 26 2 36 6v20l17 9v45z"/><path class="b5" d="M22 124c0-22 24-34 53-34 14 0 26 2 36 6v6c-10-4-22-6-36-6-28 0-50 10-52 28z"/><g class="b6">${bogenreihe(29, 11, 9, 108, 5.4, 11)}${bogenreihe(27, 11, 9, 127, 5.4, 13)}${bogenreihe(27, 11, 9, 147, 6, 23)}</g>${boden(170, 'erde')}<path class="stamm" d="M8 170v-34M142 170v-30"/><path class="gruen" d="M-12 138c0-10 9-16 20-16s20 6 20 16zM124 142c0-9 8-14 18-14s18 5 18 14z"/>`,
  berlin: () => `${himmelslicht(30, 76, 16)}<path class="b4" d="M-500 170v-22h300v-14h30v10h60v-18h26v20h54v-12h30v-16h22v26h50v-20h24v14h22v-10h20v16h60v-20h26v14h50v-10h30v18h346v24z"/><path class="b3" d="M100 170l3.500-92h5L112 170z"/><rect class="b3" x="105" y="26" width="2" height="40"/><rect class="rot" x="105" y="34" width="2" height="7"/><circle class="b3" cx="106" cy="72" r="11"/><path class="b5 licht" d="M95.500 73h21a11 11 0 0 1-.8 4H96.300a11 11 0 0 1-.8-4z"/><g class="b2"><rect x="14" y="126" width="68" height="10"/><rect x="20" y="119" width="56" height="8"/><path d="M42 119v-6h12v6zM45 113l-6-7 5 2 4-4 4 4 5-2-6 7z"/>${saeulen(17, 6, 11.4, 136, 5, 31)}<rect x="12" y="166" width="72" height="4"/></g>${boden(170, 'b6')}`,
  amsterdam: () => {
    const haus = (x, b, h, k, giebel) => { const y = 168 - h; const m = x + b / 2; const g = { treppe: `M${x} ${y}h${b * 0.18}v-6h${b * 0.16}v-6h${b * 0.32}v6h${b * 0.16}v6h${b * 0.18}z`, glocke: `M${x} ${y}c${b * 0.3} 0 ${b * 0.2}-14 ${b / 2}-15 ${b * 0.3} 1 ${b * 0.2} 15 ${b / 2} 15z`, spitz: `M${x} ${y}L${m} ${y - 15}L${x + b} ${y}z` }[giebel]; return `<path class="${k}" d="${g}M${x} ${y}h${b}v${h}h${-b}z"/><g class="b5 licht">${reihe(Math.floor((h - 18) / 17), (i) => `<rect x="${x + b * 0.17}" y="${y + 6 + i * 17}" width="${b * 0.24}" height="9" rx=".6"/><rect x="${x + b * 0.59}" y="${y + 6 + i * 17}" width="${b * 0.24}" height="9" rx=".6"/>`)}</g><rect class="tuer" x="${m - 2.5}" y="157" width="5" height="11"/>`; };
    const zeile = (dx) => haus(dx, 25, 64, 'b3', 'treppe') + haus(dx + 25, 24, 76, 'b4', 'glocke') + haus(dx + 49, 27, 58, 'haus3', 'spitz') + haus(dx + 76, 24, 82, 'b3', 'glocke') + haus(dx + 100, 26, 66, 'haus4', 'treppe') + haus(dx + 126, 24, 72, 'b4', 'spitz');
    return `${himmelslicht(113, 64, 12)}${zeile(-300)}${zeile(-150)}${zeile(0)}${zeile(150)}${zeile(300)}${boden(168, 'kai')}${boden(173, 'b6')}${wellen(184)}<g transform="translate(20 170)"><path class="rot" d="M0 6h40l-5 9H6z"/><path class="weiss" d="M10 6V0h18l4 6z"/></g>`;
  },
  wien: () => `${himmelslicht(132, 66, 13)}<path class="b4" d="M-500 170v-10c180-14 380-16 500-6h150c140-12 320-8 500 6v10z"/><g class="rad"><circle cx="72" cy="104" r="46"/><circle cx="72" cy="104" r="40"/>${reihe(8, (i) => { const w = (i * Math.PI) / 8; const [c, s] = [Math.cos(w) * 46, Math.sin(w) * 46]; return `<path d="M${r1(72 - c)} ${r1(104 - s)}L${r1(72 + c)} ${r1(104 + s)}"/>`; })}</g><path class="stuetze" d="M72 104L48 170M72 104l24 66"/><circle class="b3" cx="72" cy="104" r="5"/><g class="rot">${reihe(12, (i) => { const w = (i * Math.PI) / 6 + 0.26; return `<rect x="${r1(72 + Math.cos(w) * 46 - 5)}" y="${r1(104 + Math.sin(w) * 46 - 3.5)}" width="10" height="8" rx="1.500"/>`; })}</g><g class="b5 licht">${reihe(12, (i) => { const w = (i * Math.PI) / 6 + 0.26; return `<rect x="${r1(72 + Math.cos(w) * 46 - 3)}" y="${r1(104 + Math.sin(w) * 46 - 1.5)}" width="6" height="2.600"/>`; })}</g><path class="gruen" d="M-500 176v-12${reihe(40, () => 'c4-12 22-12 28 0')}v12z"/>${boden(172, 'b6')}`,
  venedig: () => `${himmelslicht(34, 74, 16)}<path class="b4" d="M-500 170v-18h330v-8h40v6h60v-10h40v8h50v22zM128 170v-26h40v8h60v-10h40v12h382v16z"/><path class="b3" d="M96 170V70h18v100zM94 70l11-24 11 24z"/><rect class="b5" x="98" y="60" width="14" height="12"/><g class="b3"><rect x="100" y="62" width="2.500" height="10"/><rect x="104" y="62" width="2.500" height="10"/><rect x="108" y="62" width="2.500" height="10"/></g><circle class="gold" cx="105" cy="44" r="2"/><rect class="b5" x="20" y="132" width="70" height="38"/><path class="b4" d="M24 132a10 11 0 0 1 20 0zM42 132a13 15 0 0 1 26 0zM66 132a10 11 0 0 1 20 0z"/><g class="gold"><rect x="33.300" y="114" width="1.400" height="8"/><rect x="54.300" y="109" width="1.400" height="9"/><rect x="75.300" y="114" width="1.400" height="8"/></g><g class="b3">${bogenreihe(25, 5, 13, 144, 9, 26)}</g>${boden(170, 'b6')}${wellen(192)}<path class="gondel" d="M26 176c14 8 60 8 78-2 3-2 4-6 3-9l3-1c2 6 0 11-4 14-14 9-60 11-76 3-4-2-6-4-4-5z"/><path class="stamm" d="M84 176l-4-24M84 176l20-20"/><circle class="gondel" cx="80" cy="149" r="3"/>`,
};

const NAMEN = [
  [/^Barcelon[ae]\b/, 'barcelona'], [/^London\b/, 'london'], [/^Helsin(ki|gfors)\b/, 'helsinki'], [/^(Athen|Athens|Athina|Piräus)\b/, 'athen'], [/^Paris\b/, 'paris'],
  [/^(Rom|Roma|Rome)\b/, 'rom'], [/^Berlin\b/, 'berlin'], [/^Amsterdam\b/, 'amsterdam'], [/^(Wien|Vienna)\b/, 'wien'], [/^(Venedig|Venezia|Venice)\b/, 'venedig'],
];
/** Welches Bild zu diesem Ort gehört. null: keines, dann steht die Szene mit dem Zug da. */
export const bildFuer = (ort) => NAMEN.find(([muster]) => muster.test(ort ?? ''))?.[1] ?? null;

/** Das Bild einer Stadt als Element. */
export function stadtbild(name) {
  const e = document.createElement('div');
  e.className = `bild b-${name}`;
  e.setAttribute('aria-hidden', 'true');
  e.innerHTML = `<svg viewBox="0 0 150 200" focusable="false">${STADT[name]()}</svg>`; // nur feste Zeichnungen aus dieser Datei
  return e;
}
export const STAEDTE = Object.keys(STADT);
