// Die Karte zur Reise: Küsten, alle Bahnhöfe als Punkte und darauf die gewählte Reise in den Farben der Tickets.
// Sie ist Zugabe: Alles, was sie zeigt, steht auch als Text in der Liste.
import { stufen, stufeVon, kurz } from './wohin.js';

const RAD = Math.PI / 180;
const [LON0, LAT0] = [10 * RAD, 50 * RAD];
/** Flächentreue Projektion mit der Mitte in Europa. Ergebnis in Erdradien, y nach unten. */
function ebene(lon, lat) {
  const [l, b] = [lon * RAD - LON0, lat * RAD];
  const k = Math.sqrt(2 / (1 + Math.sin(LAT0) * Math.sin(b) + Math.cos(LAT0) * Math.cos(b) * Math.cos(l)));
  return [k * Math.cos(b) * Math.sin(l), -k * (Math.cos(LAT0) * Math.sin(b) - Math.sin(LAT0) * Math.cos(b) * Math.cos(l))];
}
function entpackt(schritte) {
  const p = new Float32Array(schritte.length);
  let [x, y] = [0, 0];
  for (let i = 0; i < schritte.length; i += 2) {
    x += schritte[i]; y += schritte[i + 1];
    [p[i], p[i + 1]] = ebene(x / 100, y / 100);
  }
  return p;
}
const EUROPA = [[-9.5, 37], [-6, 57], [27, 61], [28, 38], [10, 63]].map(([x, y]) => ebene(x, y));
const SCHRIFT = '"Avenir Next", Avenir, "Segoe UI", Roboto, system-ui, sans-serif';
const ruhig = matchMedia('(prefers-reduced-motion: reduce)');

/** Bogen zwischen zwei Orten, damit er sich von den echten Strecken unterscheidet. */
function bogen([ax, ay], [bx, by], woelbung = 0.16) {
  const [mx, my] = [(ax + bx) / 2 + (by - ay) * woelbung, (ay + by) / 2 - (bx - ax) * woelbung];
  return Array.from({ length: 33 }, (_, i) => { const t = i / 32; const s = 1 - t; return [s * s * ax + 2 * s * t * mx + t * t * bx, s * s * ay + 2 * s * t * my + t * t * by]; });
}

/** platz: liefert das freie Rechteck { x, y, b, h } der Leinwand, in das die Reise passen soll. */
export function baueKarte(leinwand, platz) {
  const ctx = leinwand.getContext('2d');
  let land = null; let punkte = []; let farben = {};
  let bild = { linien: [], orte: [], rahmen: EUROPA };
  let flaeche = null; let treffer = [];
  let grund = null; // Land und Bahnhöfe als fertiges Bild, solange der Ausschnitt gleich bleibt: Eine lange Suche soll das Handy nicht beschäftigen
  let sicht = null; let ziel = null; let start = null; let beginn = 0; let fahrt = 1; let laeuft = false;

  const leseFarben = () => {
    const s = getComputedStyle(document.documentElement);
    farben = Object.fromEntries(['land', 'kueste', 'punkt', 'meer', 'saum', 'schild', 'rand', 't0', 't1', 't2', 't3', 't4', 'w0', 'w1', 'w2', 'w3'].map((n) => [n, s.getPropertyValue(`--k-${n}`).trim()]));
  };

  function sichtFuer(rahmen) {
    const p = platz();
    const [xs, ys] = [rahmen.map((r) => r[0]), rahmen.map((r) => r[1])];
    const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = Math.min(p.b / Math.max(x2 - x1, 0.03), p.h / Math.max(y2 - y1, 0.03));
    return { k, x: p.x + p.b / 2 - k * (x1 + x2) / 2, y: p.y + p.h / 2 - k * (y1 + y2) / 2 };
  }

  function linie(punkteDerLinie, bis = 1) {
    const p = punkteDerLinie.map(([x, y]) => [sicht.x + x * sicht.k, sicht.y + y * sicht.k]);
    ctx.beginPath(); ctx.moveTo(...p[0]);
    let rest = bis >= 1 ? Infinity : bis * p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
    let ende = p[0];
    for (let i = 1; i < p.length && rest > 0; i += 1) {
      const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      const t = l ? Math.min(1, rest / l) : 1;
      ende = [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t];
      ctx.lineTo(...ende);
      rest -= l;
    }
    return ende;
  }

  /** Punkte und Namen. Ein Name darf weder einen anderen Namen noch einen Punkt verdecken, sonst fällt er weg. */
  function schilder(orte) {
    treffer = [];
    const [rand0, rand1] = [4, leinwand.clientWidth - 4];
    const stellen = orte.map((o) => ({ ...o, x: sicht.x + o.p[0] * sicht.k, y: sicht.y + o.p[1] * sicht.k }));
    for (const { x, y, haupt, ziel: z } of [...stellen].reverse()) {
      if (z) treffer.push({ z, x: x - 13, y: y - 13, w: 26, h: 26 });
      ctx.beginPath(); ctx.arc(x, y, haupt ? 6.5 : 4.5, 0, 7);
      ctx.fillStyle = farben.saum; ctx.fill();
      ctx.lineWidth = haupt ? 3.5 : 2.5; ctx.strokeStyle = farben.schild; ctx.stroke();
    }
    const belegt = stellen.map(({ x, y }) => ({ x: x - 7, y: y - 7, w: 14, h: 14 }));
    ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = farben.rand; ctx.fillStyle = farben.schild;
    for (const { x, y, haupt, name, ziel: z } of stellen) {
      ctx.font = `${haupt ? 700 : 600} ${haupt ? 17 : 14}px ${SCHRIFT}`;
      const [w, h] = [ctx.measureText(name).width, haupt ? 20 : 16];
      const lagen = [[x + 13, y - h / 2], [x - 13 - w, y - h / 2], [x - w / 2, y - 13 - h], [x - w / 2, y + 13], [x + 9, y - 9 - h], [x + 9, y + 9], [x - 9 - w, y - 9 - h], [x - 9 - w, y + 9]];
      const drin = ([a]) => a >= rand0 && a + w <= rand1;
      const frei = ([a, c]) => c > 2 && !belegt.some((r) => a < r.x + r.w && a + w > r.x && c < r.y + r.h && c + h > r.y);
      const lage = lagen.find((l) => drin(l) && frei(l)) ?? (haupt ? lagen.find(drin) : null);
      if (!lage) continue;
      belegt.push({ x: lage[0] - 4, y: lage[1] - 1, w: w + 8, h: h + 2 });
      if (z) treffer.unshift({ z, x: lage[0] - 4, y: lage[1] - 5, w: w + 8, h: h + 10 });
      ctx.strokeText(name, lage[0], lage[1] + h / 2);
      ctx.fillText(name, lage[0], lage[1] + h / 2);
    }
  }

  function zeichne(jetzt) {
    const [b, h, dpr] = [leinwand.clientWidth, leinwand.clientHeight, Math.min(devicePixelRatio || 1, 2)];
    if (!land || !b || !h || !sicht) return;
    if (leinwand.width !== Math.round(b * dpr) || leinwand.height !== Math.round(h * dpr)) { leinwand.width = Math.round(b * dpr); leinwand.height = Math.round(h * dpr); }
    const { x, y, k } = sicht;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, b, h);
    if (grund?.sicht === sicht && grund.flaeche === flaeche && grund.bild.width === leinwand.width && grund.bild.height === leinwand.height) ctx.drawImage(grund.bild, 0, 0, b, h);
    else {
      zeichneGrund(b, h, dpr);
      grund = null;
      if (sicht === ziel && bild.linien.some((l) => l.sucht)) {
        const kopie = document.createElement('canvas');
        [kopie.width, kopie.height] = [leinwand.width, leinwand.height];
        kopie.getContext('2d').drawImage(leinwand, 0, 0);
        grund = { bild: kopie, sicht, flaeche };
      }
    }

    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const n = bild.linien.length;
    bild.linien.forEach((l, i) => {
      const bis = Math.min(1, Math.max(0, fahrt * n - i));
      if (!bis) return;
      if (l.art === 'wunsch') {
        ctx.setLineDash([2, 9]); linie(l.punkte); ctx.lineWidth = 3.5; ctx.strokeStyle = farben.t1; ctx.stroke(); ctx.setLineDash([]);
        if (l.sucht) {
          const t = ruhig.matches ? 0.5 : 0.5 - Math.cos((jetzt / 1400) * Math.PI) / 2;
          const [zx, zy] = l.punkte[Math.round(t * (l.punkte.length - 1))];
          ctx.beginPath(); ctx.arc(x + zx * k, y + zy * k, 8, 0, 7); ctx.fillStyle = farben.t1; ctx.fill();
          ctx.lineWidth = 3; ctx.strokeStyle = farben.saum; ctx.stroke();
        }
        return;
      }
      if (l.art === 'offen') { // Teilstück, das die Verbindung nicht enthält
        ctx.setLineDash([2, 8]); linie(l.punkte, bis); ctx.lineWidth = 3; ctx.strokeStyle = farben.schild; ctx.stroke(); ctx.setLineDash([]);
        return;
      }
      if (l.art === 'schiff') {
        ctx.setLineDash([1, 9]); linie(l.punkte, bis); ctx.lineWidth = 5.5; ctx.strokeStyle = farben[l.farbe]; ctx.stroke(); ctx.setLineDash([]);
        return;
      }
      linie(l.punkte, bis); ctx.lineWidth = 8; ctx.strokeStyle = farben.saum; ctx.stroke();
      ctx.lineWidth = 4.5; ctx.strokeStyle = farben[l.farbe]; ctx.stroke();
    });
    schilder(bild.orte.filter((o) => (o.ab ?? 0) <= fahrt * Math.max(n, 1)));
  }

  /** Land, Bahnhöfe und bei «Wohin?» die Reisezeiten. */
  function zeichneGrund(b, h, dpr) {
    const { x, y, k } = sicht;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * x, dpr * y);
    ctx.fillStyle = farben.land; ctx.fill(land, 'evenodd');
    ctx.lineWidth = 1.2 / k; ctx.strokeStyle = farben.kueste; ctx.lineJoin = 'round'; ctx.stroke(land);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const nah = Math.min(2.6, Math.max(1, Math.sqrt(k / 900)));
    ctx.fillStyle = farben.punkt;
    punkte.forEach((liste, klasse) => {
      const r = [0.9, 1.4, 2.1][klasse] * nah;
      ctx.globalAlpha = [0.42, 0.62, 0.95][klasse] * (flaeche ? 0.45 : 1);
      const rund = r > 2.2; // kleine Punkte als Quadrate, das zeichnet schneller
      ctx.beginPath();
      for (let i = 0; i < liste.length; i += 2) {
        const [px, py] = [x + liste[i] * k, y + liste[i + 1] * k];
        if (px < -4 || py < -4 || px > b + 4 || py > h + 4) continue;
        if (rund) { ctx.moveTo(px + r / 2, py); ctx.arc(px, py, r / 2, 0, 7); } else ctx.rect(px - r / 2, py - r / 2, r, r);
      }
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    if (flaeche) zeichneFlaeche(b, h);
  }

  /** Alle erreichbaren Bahnhöfe, eingefärbt nach Reisezeit. Das Weiteste kommt zuerst, damit Nahes oben liegt. */
  function zeichneFlaeche(b, h) {
    const { x, y, k } = sicht;
    const { p, grenze } = flaeche;
    const st = stufen(grenze);
    const r = Math.min(5, Math.max(1.5, k / 1150));
    let zuletzt = -1;
    ctx.beginPath();
    for (let i = 0; i < p.length; i += 3) {
      const s = stufeVon(p[i + 2], st);
      if (s < 0) continue;
      if (s !== zuletzt) { if (zuletzt >= 0) ctx.fill(); ctx.beginPath(); ctx.fillStyle = farben[`w${s + 4 - st.length}`]; zuletzt = s; }
      const [px, py] = [x + p[i] * k, y + p[i + 1] * k];
      if (px < -6 || py < -6 || px > b + 6 || py > h + 6) continue;
      ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, 7);
    }
    ctx.fill();
  }

  function takt(jetzt) {
    const t = Math.min(1, (jetzt - beginn) / 650);
    const weich = 1 - (1 - t) ** 3;
    if (ziel && start) {
      const k = start.k * (ziel.k / start.k) ** weich;
      const m = platz(); const [cx, cy] = [m.x + m.b / 2, m.y + m.h / 2];
      const mitte = (s) => [(cx - s.x) / s.k, (cy - s.y) / s.k];
      const [[ax, ay], [bx, by]] = [mitte(start), mitte(ziel)];
      sicht = { k, x: cx - k * (ax + (bx - ax) * weich), y: cy - k * (ay + (by - ay) * weich) };
      if (t === 1) sicht = ziel;
    }
    fahrt = Math.min(1, Math.max(0, (jetzt - beginn - (bild.warte ?? 0)) / (bild.dauer ?? 1)));
    zeichne(jetzt);
    laeuft = t < 1 || fahrt < 1 || (!ruhig.matches && bild.linien.some((l) => l.sucht));
    if (laeuft) requestAnimationFrame(takt);
  }
  function los() {
    if (!land) return;
    ziel = sichtFuer(bild.rahmen);
    start = sicht ?? ziel;
    beginn = ruhig.matches ? -1e6 : performance.now();
    if (!laeuft) { laeuft = true; requestAnimationFrame(takt); }
  }
  /** Sofort neu einpassen, ohne Bewegung: nach einer neuen Fenstergrösse oder Farbwahl. */
  function passe() {
    if (!land) return;
    leseFarben();
    ziel = sichtFuer(bild.rahmen); start = null;
    if (!laeuft) { sicht = ziel; zeichne(performance.now()); } else { start = sicht ?? ziel; beginn = performance.now(); } // der erste Bildtakt kann noch ausstehen
  }

  fetch('karte.json').then((r) => r.json()).then((d) => {
    land = new Path2D();
    for (const ring of d.land) {
      const p = entpackt(ring);
      const mitte = (i) => { const j = (i + 2) % p.length; return [(p[i] + p[j]) / 2, (p[i + 1] + p[j + 1]) / 2]; };
      land.moveTo(...mitte(p.length - 2));
      for (let i = 0; i < p.length; i += 2) land.quadraticCurveTo(p[i], p[i + 1], ...mitte(i));
      land.closePath();
    }
    punkte = d.bahnhoefe.map(entpackt);
    leseFarben();
    los();
  }).catch(() => { leinwand.hidden = true; });

  const orten = (o) => ebene(o.lon, o.lat);
  const neuesBild = (b, f = null) => { bild = b; flaeche = f; treffer = []; los(); };
  let ebenePunkte = new Float32Array(0); let quelle = null; let wohinJetzt = [];
  const wege = new Map();
  /** Linie übers Wasser um das Land herum. Sie zeigt nur, wo das Schiff etwa durchfährt, nicht die genaue Route. */
  function seeweg(a, b) {
    if (!land) return bogen(a, b, 0.1);
    const name = [...a, ...b].map((z) => z.toFixed(4)).join();
    if (wege.has(name)) return wege.get(name);
    const weit = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.02);
    const schritt = weit / 26; const rand = weit * 0.6;
    const [x0, y0] = [Math.min(a[0], b[0]) - rand, Math.min(a[1], b[1]) - rand];
    const [nx, ny] = [Math.ceil((Math.abs(a[0] - b[0]) + 2 * rand) / schritt) + 1, Math.ceil((Math.abs(a[1] - b[1]) + 2 * rand) / schritt) + 1];
    const feld = ([x, y]) => Math.round((y - y0) / schritt) * nx + Math.round((x - x0) / schritt);
    const ort = (f) => [x0 + (f % nx) * schritt, y0 + Math.floor(f / nx) * schritt];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const landwert = new Map();
    const aufwand = (f) => { if (!landwert.has(f)) landwert.set(f, ctx.isPointInPath(land, ...ort(f), 'evenodd') ? 14 : 1); return landwert.get(f); };
    // Kürzester Weg über ein Gitter: Land ist möglich, aber teuer, weil Häfen oft tief in einer Bucht liegen
    const [start0, ziel0] = [feld(a), feld(b)];
    const kosten = new Map([[start0, 0]]); const davor = new Map(); const offen = new Set([start0]); const fertig = new Set();
    while (offen.size && !fertig.has(ziel0)) {
      let f = null; for (const o of offen) if (f === null || kosten.get(o) < kosten.get(f)) f = o;
      offen.delete(f); fertig.add(f);
      const [sx, sy] = [f % nx, Math.floor(f / nx)];
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const n = (sy + dy) * nx + sx + dx;
        if ((!dx && !dy) || sx + dx < 0 || sy + dy < 0 || sx + dx >= nx || sy + dy >= ny || fertig.has(n)) continue;
        const k = kosten.get(f) + Math.hypot(dx, dy) * aufwand(n);
        if (k < (kosten.get(n) ?? Infinity)) { kosten.set(n, k); davor.set(n, f); offen.add(n); }
      }
    }
    let punkteDesWegs = [b];
    for (let f = davor.get(ziel0); f !== undefined && f !== start0; f = davor.get(f)) punkteDesWegs.unshift(ort(f));
    punkteDesWegs.unshift(a);
    // Ecken glätten: erst jeden Punkt zwischen seine Nachbarn ziehen, dann runden
    for (let i = 0; i < 6; i += 1) punkteDesWegs = punkteDesWegs.map((q, n, alle) => (n && n < alle.length - 1 ? q.map((z, d) => (alle[n - 1][d] + 2 * z + alle[n + 1][d]) / 4) : q));
    wege.set(name, punkteDesWegs);
    return punkteDesWegs;
  }
  return {
    passe,
    /**
     * Alles, was ab von in höchstens grenze Stunden erreichbar ist. punkte: siehe sammler in src/wohin.mjs.
     * ziele: die Orte mit Namen, schon gefiltert. vorne: Name des Orts, der gerade in der Liste gewählt ist.
     */
    zeigeWohin(von, punkte, ziele, grenze, vorne = null, vorneNeu = false) {
      if (quelle !== punkte) {
        quelle = punkte;
        ebenePunkte = new Float32Array(punkte.length);
        for (let i = 0; i < punkte.length; i += 3) { [ebenePunkte[i], ebenePunkte[i + 1]] = ebene(punkte[i + 1] / 100, punkte[i] / 100); ebenePunkte[i + 2] = punkte[i + 2]; }
      }
      const mitte = orten(von);
      const wichtig = (z) => (z.name === vorne ? 2 : 0) + (z.art.includes('gross') ? 1 : 0);
      const orte = [{ p: mitte, name: von.name, haupt: true }, ...[...ziele].sort((a, b) => wichtig(b) - wichtig(a) || b.minuten - a.minuten).map((z) => ({ p: orten(z), name: `${z.name} ${kurz(z.minuten)}`, haupt: z.name === vorne, ziel: z }))];
      const rand = 0.022; // rund 140 km, damit auch eine kurze Reisezeit ein ruhiges Bild gibt
      const rahmen = [...ziele.map(orten), [mitte[0] - rand, mitte[1] - rand], [mitte[0] + rand, mitte[1] + rand]];
      if (vorneNeu) { bild = { ...bild, orte }; if (!laeuft) zeichne(performance.now()); return; }
      wohinJetzt = [von, punkte, ziele, grenze];
      neuesBild({ linien: [], orte, rahmen }, { p: ebenePunkte, grenze });
    },
    /** Hebt ein Ziel hervor, solange der Zeiger in der Liste darauf steht. null: keines. */
    hebeZiel(name) { if (flaeche) this.zeigeWohin(...wohinJetzt, name, true); },
    /** Das Ziel unter dem Zeiger, in Fensterkoordinaten. */
    zielBei(cx, cy) {
      const r = leinwand.getBoundingClientRect();
      const [x, y] = [cx - r.left, cy - r.top];
      return treffer.find((t) => x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h)?.z ?? null;
    },
    /** Start und Ziel sind gewählt, die Verbindung ist noch offen. */
    zeigeWunsch(von, nach, sucht = false) {
      const [a, b] = [orten(von), orten(nach)];
      const punkteDazwischen = bogen(a, b);
      neuesBild({ linien: [{ art: 'wunsch', punkte: punkteDazwischen, sucht }], orte: [{ p: a, name: von.name, haupt: true }, { p: b, name: nach.name, haupt: true }], rahmen: punkteDazwischen });
    },
    /** Zeichnet eine Verbindung: je Zug eine Linie über seine Halte in der Farbe des Tickets. */
    zeigeReise(v, von, nach) {
      const linien = v.zuege.filter((z) => z.weg?.length > 1).flatMap((z, i, alle) => {
        const p = z.weg.map(([lat, lon]) => ebene(lon, lat));
        const linie = { art: z.faehre ? 'schiff' : 'zug', farbe: v.kaeufe[z.kauf - 1].shop ? `t${((z.kauf - 1) % 4) + 1}` : 't0', punkte: z.faehre ? seeweg(p[0], p.at(-1)) : p, von: z.ab.ort, nach: z.an.ort };
        if (i === 0 || z !== v.zuege[v.offen?.vorZug]) return [linie];
        const [lat, lon] = alle[i - 1].weg.at(-1); // der Landweg zwischen zwei Häfen, den die Verbindung nicht enthält
        return [{ art: 'offen', punkte: [ebene(lon, lat), p[0]], von: alle[i - 1].an.ort, nach: z.ab.ort }, linie];
      });
      if (!linien.length) { if (von && nach) this.zeigeWunsch(von, nach); return; }
      const [erster, letzter] = [linien[0], linien.at(-1)];
      const enden = [[von, erster.punkte[0], erster.von], [nach, letzter.punkte.at(-1), letzter.nach]].map(([ort, p, halt]) => {
        // Endet die Fahrt nicht am gesuchten Ort (etwa die Fähre in Patras statt Athen), bekommt der Ort seinen eigenen Punkt
        const q = ort && orten(ort);
        const fern = q && Math.hypot(q[0] - p[0], q[1] - p[1]) * 6371 > 20;
        return { p: fern ? q : p, name: ort?.name ?? halt, haupt: true, ab: 0, rest: fern ? { p, halt } : null };
      });
      const orte = [...enden];
      linien.slice(1).forEach((l, i) => orte.push({ p: l.punkte[0], name: l.von, ab: i + 1 }));
      for (const [i, e] of enden.entries()) if (e.rest) { orte.push({ p: e.rest.p, name: e.rest.halt, ab: 0 }); linien[i ? 'push' : 'unshift']({ art: 'offen', punkte: i ? [e.rest.p, e.p] : [e.p, e.rest.p] }); }
      neuesBild({ linien, orte, rahmen: linien.flatMap((l) => l.punkte), dauer: 420 + 260 * linien.length, warte: 250 });
    },
  };
}
