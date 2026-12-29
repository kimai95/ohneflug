// Der Wächter schaut nach gemerkten Reisen, auch wenn die Seite zu ist, und meldet nur, was sich geändert hat.
import { reisetag, planB, geplant, noetig } from './unterwegs.mjs';
import { Fahrplanfehler } from './fahrplan.mjs';
import { nurRichtwert } from './empfehlung.mjs';
import { ortszeit, ortszeitNachUtc, datumPlus, datumText, dauerText } from './zeit.mjs';

const MIN = 60e3;
const STUNDE = 60 * MIN;
const VORAUS = 24 * STUNDE;
const NAH = 3 * STUNDE;
const ZONE = 'Europe/Zurich';
const uhrAm = (datum, zeit) => +ortszeitNachUtc(datum, zeit, ZONE);
const hier = (ms) => ortszeit(new Date(ms).toISOString(), ZONE);

// ---------- Verkaufsstart ----------

/** Tage, an denen ein Ticket in den Verkauf kommt. Was beim Merken schon offen war, zählt nicht. */
export function verkaufstage(e) {
  return e.verbindung.kaeufe.filter((k) => !k.frei && ['dynamisch', 'unbekannt'].includes(k.preisart)).flatMap((k) => {
    const t = k.verkauf?.termine ?? {};
    const tage = [t.fruehestens && t.fruehestens !== t.sicher && { tag: t.fruehestens, sicher: false }, t.sicher && { tag: t.sicher, sicher: true }];
    return tage.filter((x) => x && x.tag > e.gemerktAm && x.tag <= e.verbindung.ab.datum).map((x) => ({ ...x, k, schluessel: `${k.nr}:${x.tag}` }));
  });
}

function pruefeVerkauf(e, alt, jetzt) {
  const { datum: heute, zeit } = hier(jetzt);
  const offen = verkaufstage(e).filter((x) => !alt.verkauf?.includes(x.schluessel) && x.tag >= datumPlus(heute, -3));
  const morgen9 = uhrAm(zeit < '09:00' ? heute : datumPlus(heute, 1), '09:00');
  const faellig = offen.filter((x) => uhrAm(x.tag, '09:00') <= jetzt);
  const naechste = offen.filter((x) => !faellig.includes(x)).map((x) => uhrAm(x.tag, '09:00'));
  if (!faellig.length || zeit < '09:00' || zeit >= '21:00') return { meldung: null, alt, wieder: Math.min(...naechste, ...(faellig.length ? [morgen9] : [Infinity])) };
  // Beginnt der Verkauf früher als sicher, reicht je Ticket die neuste Angabe
  const jeTicket = [...new Map(faellig.sort((a, b) => a.tag.localeCompare(b.tag)).map((x) => [x.k.nr, x])).values()];
  const zeilen = jeTicket.map(({ k, tag, sicher }) => `${k.von} – ${k.nach}: ${sicher ? 'sollte' : 'könnte'} ${tag === heute ? 'ab heute' : `seit ${datumText(tag)}`} im Verkauf sein${k.shop?.name ? `, bei ${k.shop.name}` : ''}.`);
  return {
    meldung: {
      titel: `Verkaufsstart: ${e.frage.von.name} – ${e.frage.nach.name}`, marke: `verkauf-${e.id}`, weg: `/?gemerkt=${e.id}`, haltbar: 12 * 3600,
      text: [...zeilen, `Reise am ${datumText(e.verbindung.ab.datum)}.${nurRichtwert(e.verbindung) ? ' Such sie vor dem Kauf neu, der Fahrplan war erst geschätzt.' : ''}`].join('\n'),
    },
    alt: { ...alt, verkauf: [...(alt.verkauf ?? []), ...faellig.map((x) => x.schluessel)] },
    wieder: Math.min(...naechste, Infinity),
  };
}

// ---------- Reisetag ----------

/** Vergleicht den Stand mit dem, was schon gemeldet ist. punkte: { rang, titel, text, planB } */
export function neuigkeiten(e, r, altLage = {}, jetzt = Date.now()) {
  const v = e.verbindung;
  const lage = { ...altLage };
  const punkte = [];
  const setze = (name, wert) => { if (wert === undefined) delete lage[name]; else lage[name] = wert; };
  const naechster = r.zuege.findIndex((s) => !s.vorbei && !s.jetzt);
  r.zuege.forEach((s, i) => {
    const z = v.zuege[i];
    if (s.vorbei) return;
    if (s.zustand === 'aus') {
      if (!lage[`aus${i}`]) punkte.push({ rang: 4, titel: `${z.zug} fällt aus`, text: `Geplant war ${s.ab.plan} ab ${z.ab.ort}.`, planB: i });
      setze(`aus${i}`, true);
      return;
    }
    if (lage[`aus${i}`] && ['live', 'plan'].includes(s.zustand)) { punkte.push({ rang: 2, titel: `${z.zug} fährt doch`, text: `Abfahrt um ${s.ab.zeit} ab ${z.ab.ort}.` }); setze(`aus${i}`); }
    if (i !== naechster || s.zustand !== 'live') return;
    const [neu, bisher] = [Math.max(0, s.ab.spaeter), lage[`ab${i}`] ?? 0];
    const gleis = s.ab.gleis ? `, Gleis ${s.ab.gleis}` : '';
    if (bisher ? Math.abs(neu - bisher) >= 10 && neu > 3 : neu >= 5) {
      punkte.push({ rang: 2, titel: `${z.zug} hat ${neu} Minuten Verspätung`, text: `Abfahrt ab ${z.ab.ort} um ${s.ab.zeit} statt ${s.ab.plan}${gleis}.` });
      setze(`ab${i}`, neu);
    } else if (bisher && neu <= 3) {
      punkte.push({ rang: 2, titel: `${z.zug} fährt wieder pünktlich`, text: `Abfahrt ab ${z.ab.ort} um ${s.ab.zeit}${gleis}.` });
      setze(`ab${i}`);
    }
    if (s.ab.neuesGleis && lage[`gleis${i}`] !== s.ab.gleis && geplant(z.ab).ms - jetzt < 2 * STUNDE) {
      punkte.push({ rang: 1, titel: `${z.zug} fährt neu ab Gleis ${s.ab.gleis}`, text: `Abfahrt ab ${z.ab.ort} um ${s.ab.zeit}.` });
      setze(`gleis${i}`, s.ab.gleis);
    }
  });
  r.umstiege.forEach((u, i) => {
    const [x, y] = [r.zuege[i], r.zuege[i + 1]];
    if (y.vorbei || y.jetzt) return;
    const name = `um${i}`;
    if (x.zustand === 'aus' || y.zustand === 'aus') { setze(name, 'weg'); return; } // der Ausfall ist schon gemeldet
    const wo = v.zuege[i].an.ort;
    const schlechter = v.umstiege[i].minuten - u.minuten >= 3; // knapp geplant ist keine Neuigkeit
    const n = noetig(v.umstiege[i]);
    // Etwas Luft bei der Entwarnung, damit die Meldung nicht hin und her springt
    if (lage[name] === 'weg' && u.stufe === 'knapp' && u.minuten < n.weg + 2) return;
    if (u.stufe !== 'gut' && (u.echt || y.zustand === 'live') && schlechter && lage[name] !== u.stufe) {
      punkte.push(u.stufe === 'weg' ? { rang: 3, titel: `Anschluss in ${wo} klappt nicht`, text: u.text, planB: i + 1 }
        : { rang: 3, titel: lage[name] ? `Anschluss in ${wo} könnte doch klappen` : `Anschluss in ${wo} wird knapp`, text: u.text });
      setze(name, u.stufe);
    } else if (u.stufe === 'gut' && lage[name] && u.minuten >= n.gut + 3) {
      punkte.push({ rang: 2, titel: `Anschluss in ${wo} klappt wieder`, text: u.text });
      setze(name);
    }
  });
  v.kaeufe.forEach((k) => {
    const letzter = v.zuege.findLastIndex((z) => z.kauf === k.nr);
    const satz = r.entschaedigung.find((t) => t.startsWith(`Ticket ${k.nr}:`));
    if (!satz || !r.zuege[letzter]?.vorbei || lage[`geld${k.nr}`]) return; // erst nach der Ankunft steht die Verspätung fest
    punkte.push({ rang: 0, titel: 'Du kannst Geld zurückverlangen', text: satz.replace('Du kommst', 'Du bist').replace('zu spät an.', 'zu spät angekommen.') });
    setze(`geld${k.nr}`, true);
  });
  return { punkte: punkte.sort((a, b) => b.rang - a.rang), lage };
}

async function planText(e, k, wie) {
  try {
    const [w] = (await planB(e, k, wie)).varianten;
    return w ? `Plan B: ${w.verbindung.zuege.map((z) => z.zug).join(', dann ')}, ${w.ab.zeit} – ${w.an.zeit}${w.spaeter > 0 ? `, ${dauerText(w.spaeter)} später am Ziel` : ''}.` : 'Eine andere Verbindung finde ich gerade nicht.';
  } catch (x) { if (!(x instanceof Fahrplanfehler)) throw x; return 'Tipp hier für Plan B.'; }
}

/** Wann lohnt sich der nächste Blick? Nah an einem Halt alle 5 Minuten, sonst seltener, nachts nur wenn bald etwas ansteht. */
export function naechsterBlick(halte, jetzt) {
  if (halte.some((ms) => Math.abs(ms - jetzt) < 45 * MIN)) return jetzt + 5 * MIN;
  const kommt = Math.min(...halte.filter((ms) => ms > jetzt));
  if (kommt === Infinity || kommt - jetzt <= NAH) return jetzt + 10 * MIN;
  const { datum, zeit } = hier(jetzt);
  const nacht = zeit >= '22:00' || zeit < '06:00';
  return Math.min(kommt - NAH, nacht ? uhrAm(zeit < '06:00' ? datum : datumPlus(datum, 1), '06:00') : jetzt + STUNDE);
}

async function pruefeTag(e, alt, jetzt, wie) {
  const v = e.verbindung;
  const halte = v.zuege.flatMap((z) => [geplant(z.ab).ms, geplant(z.an).ms]);
  const [start, ende] = [halte[0], halte.at(-1)];
  if (jetzt < start - VORAUS) return { meldung: null, alt, wieder: start - VORAUS };
  if (jetzt > ende + NAH + 2 * STUNDE) return { meldung: null, alt, wieder: Infinity };
  if (alt.blick > jetzt + MIN) return { meldung: null, alt, wieder: alt.blick }; // jemand hat nur die Merkliste geändert
  const erst = naechsterBlick(halte, jetzt);
  if (!alt.blick && erst - jetzt > STUNDE) return { meldung: null, alt, wieder: erst };
  const r = await reisetag(e, { jetzt, ...wie });
  // Ein Zug mit zwei Stunden Verspätung steht noch am Bahnhof: Es zählen die echten Zeiten
  const echt = r.zuege.flatMap((s, i) => [halte[2 * i] + s.ab.spaeter * MIN, halte[2 * i + 1] + s.an.spaeter * MIN]);
  const blick = naechsterBlick(echt, jetzt);
  const { punkte, lage } = neuigkeiten(e, r, alt.lage, jetzt);
  const neu = { ...alt, lage, blick };
  if (!punkte.length) return { meldung: null, alt: neu, wieder: blick };
  const [erster, ...rest] = punkte;
  const zeilen = [erster.planB === undefined ? erster.text : `${erster.text} ${await planText(e, erster.planB, { jetzt, ...wie })}`, ...rest.map((p) => `${p.titel}. ${p.text}`)];
  return { meldung: { titel: erster.titel, text: zeilen.join('\n').slice(0, 900), marke: `reise-${e.id}`, weg: `/?reise=${e.id}`, haltbar: 3600 }, alt: neu, wieder: blick };
}

/**
 * Ein Rundgang durch alle Reisen einer Person. sende(meldung) → true, wenn sie angekommen ist.
 * Gemerkt wird der neue Stand erst nach dem Versand, sonst ginge eine Meldung still verloren.
 * Ergebnis: Zeitpunkt des nächsten Rundgangs, Infinity wenn nichts ansteht.
 */
export async function rundgang(reisen, { stand, setzeStand, sende, jetzt = Date.now(), dienst }) {
  const wie = dienst ? { dienst } : {};
  let wieder = Infinity;
  for (const e of reisen) {
    if (e.stumm || e.verbindung.an.datum < datumPlus(hier(jetzt).datum, -1)) continue;
    try {
      for (const pruefe of [pruefeVerkauf, pruefeTag]) {
        const alt = stand(e.id) ?? {};
        const r = await pruefe(e, alt, jetzt, wie);
        const gut = !r.meldung || await sende(r.meldung);
        if (gut && r.alt !== alt && JSON.stringify(r.alt) !== JSON.stringify(alt)) setzeStand(e.id, r.alt);
        wieder = Math.min(wieder, gut ? r.wieder : jetzt + 5 * MIN);
      }
    } catch (x) { // eine Reise darf die anderen nicht aufhalten
      console.error('Rundgang', e.id, x);
      wieder = Math.min(wieder, jetzt + 15 * MIN);
    }
  }
  return wieder;
}
