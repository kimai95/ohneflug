// Gemerkte Reisen. Wo sie liegen, bestimmt die Umgebung: platte.mjs oder datenbank.mjs.
// Der Verkaufsstand wird bei jedem Lesen für den heutigen Tag neu bestimmt.
import { createHash } from 'node:crypto';
import { Eingabefehler } from './suche.mjs';
import { kaufplan, nurRichtwert, verkaufHeute } from './empfehlung.mjs';
import { datumPlus, datumText, tageZwischen } from './zeit.mjs';

const TAG = /^\d{4}-\d{2}-\d{2}$/;

/** Preise, die jemand im Shop gesehen und eingetragen hat, je Ticketnummer. Alles andere fällt weg. */
function pruefePreise(preise, v) {
  const aus = {};
  for (const { nr } of v.kaeufe) {
    const p = preise?.[nr];
    if (p && Number.isFinite(p.betrag) && p.betrag >= 0 && p.betrag < 1e6 && /^[A-Z]{3}$/.test(p.waehrung ?? '') && TAG.test(p.am ?? '')) aus[nr] = { betrag: p.betrag, waehrung: p.waehrung, am: p.am };
  }
  return aus;
}

/** Gleiche Züge, gleicher Tag, gleiche Personen: gleiche Kennung. */
export function kennung(v, reisende = {}) {
  const teile = [v.ab.datum, v.ab.zeit, v.ab.ort, v.an.datum, v.an.zeit, v.an.ort, ...v.zuege.map((z) => z.zug), reisende.ohne ?? 0, reisende.halbtax ?? 0, reisende.ga ?? 0];
  return createHash('sha256').update(teile.join('|')).digest('hex').slice(0, 16);
}

/** Die Angaben kommen aus dem Browser zurück, darum prüfen, was später als Link oder Datum dient. */
function pruefe({ verbindung: v, frage: f, gemerktAm, preise } = {}, heute) {
  const punkt = (p) => TAG.test(p?.datum ?? '') && /^\d{2}:\d{2}$/.test(p?.zeit ?? '') && typeof p?.ort === 'string';
  const ort = (o) => typeof o?.name === 'string' && Number.isFinite(o.lat) && Number.isFinite(o.lon);
  const links = (x) => x === null || typeof x !== 'object' || Object.entries(x).every(([k, w]) => (/url$/i.test(k) && w ? /^https?:\/\//.test(w) : links(w)));
  if (!punkt(v?.ab) || !punkt(v?.an) || !(v.zuege?.length <= 30) || !v.zuege.length || !(v.kaeufe?.length <= 30) || !Array.isArray(v.kaeufe) || !ort(f?.von) || !ort(f?.nach) || !TAG.test(f.datum ?? '') || !links(v)) {
    throw new Eingabefehler('Diese Reise lässt sich nicht merken. Such sie nochmals und versuch es dann wieder.');
  }
  const { rueckfahrt, ...frage } = f;
  return { id: kennung(v, f.reisende), gemerktAm: TAG.test(gemerktAm ?? '') && gemerktAm <= heute ? gemerktAm : heute, frage, verbindung: v, preise: pruefePreise(preise, v) };
}

/** Verkaufsstand der ganzen Reise. termin: Tag für den Kalender oder null. */
export function reisestand(v, heute) {
  if (v.ab.datum < heute) return { stufe: 'vorbei', text: 'Diese Reise ist vorbei.', termin: null };
  const noetig = v.kaeufe.filter((k) => !k.frei);
  if (!noetig.length) return { stufe: 'offen', text: 'Mit dem GA brauchst du kein Ticket.', termin: null };
  const wichtig = noetig.filter((k) => ['dynamisch', 'unbekannt'].includes(k.preisart));
  if (!wichtig.length) return { stufe: 'offen', text: 'Die Preise sind fest. Du kannst bis zum Reisetag warten.', termin: null };
  const mit = (stufe) => wichtig.filter((k) => k.verkauf.stufe === stufe);
  const spaetester = (k) => k.map((x) => x.verkauf.ab).sort().at(-1);
  const ungeprueft = mit('unbekannt');
  const zusatz = ungeprueft.length ? ` Bei ${ungeprueft.length === 1 ? `Ticket ${ungeprueft[0].nr}` : `den Tickets ${ungeprueft.map((k) => k.nr).join(' und ')}`} ist der Verkaufsbeginn nicht geprüft.` : '';
  const zu = mit('zu');
  if (zu.length) {
    const termin = spaetester(zu);
    const tage = tageZwischen(heute, termin);
    return { stufe: 'zu', text: `Verkaufsstart etwa am ${datumText(termin)}, ${tage === 1 ? 'morgen' : `in ${tage} Tagen`}.${zusatz}`, termin };
  }
  const vielleicht = mit('vielleicht');
  if (vielleicht.length) {
    const termin = spaetester(vielleicht);
    return { stufe: 'vielleicht', text: `Vielleicht schon im Verkauf, sonst ab etwa ${datumText(termin)}.${zusatz}`, termin };
  }
  if (ungeprueft.length === wichtig.length) return { stufe: 'unbekannt', text: 'Verkaufsbeginn nicht geprüft. Schau im Shop nach.', termin: null };
  return { stufe: 'offen', text: `Sollte im Verkauf sein.${zusatz}`, termin: null };
}

function frisch(eintrag, heute) {
  const kaeufe = eintrag.verbindung.kaeufe.map((k) => ({ ...k, verkauf: verkaufHeute(k.verkauf, heute) }));
  const verbindung = { ...eintrag.verbindung, kennung: eintrag.id, kaeufe, plan: kaufplan(kaeufe) };
  return { ...eintrag, verbindung, stand: reisestand(verbindung, heute) };
}

// ---------- Kalender (iCalendar, RFC 5545) ----------

const maskiert = (t) => String(t).replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
/** Zeilen dürfen höchstens 75 Bytes lang sein, ohne einen Umlaut zu zerschneiden. */
function gefaltet(zeile) {
  const aus = [];
  let teil = '';
  for (const z of zeile) {
    if (Buffer.byteLength(teil + z) > 74) { aus.push(teil); teil = ' '; }
    teil += z;
  }
  return [...aus, teil].join('\r\n');
}

/** Ganztägiger Eintrag am Verkaufsstart mit Erinnerung um 9 Uhr. null, wenn es keinen Termin gibt. */
function alsKalender(e, jetzt) {
  if (!e?.stand.termin) return null;
  const { verbindung: v, stand: { termin } } = e;
  const strecke = `${e.frage.von.name} – ${e.frage.nach.name}`;
  const tag = (d) => d.replaceAll('-', '');
  const text = [
    `Etwa heute beginnt der Verkauf für ${strecke} am ${datumText(v.ab.datum)}, ab ${v.ab.zeit}.`,
    'Der Termin ist ein Richtwert. Fehlt ein Zug noch im Shop, schau ein paar Tage später nochmals.',
    nurRichtwert(v) && 'Der Fahrplan war beim Merken geschätzt. Such die Reise vor dem Kauf neu.',
    ...v.kaeufe.filter((k) => !k.frei).map((k) => `\nTicket ${k.nr}: ${k.shop?.name ?? 'Betreiber direkt'}\n${k.von} – ${k.nach}, ${k.zuege.join(' + ')}${k.personen > 1 ? `, ${k.personen} Personen` : ''}\n${k.link?.url ?? k.shop?.url ?? k.betreiberUrl ?? ''}`.trimEnd()),
  ].filter(Boolean).join('\n');
  return {
    name: `Verkaufsstart ${strecke}.ics`,
    inhalt: `${[
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Zugsuche//Merkliste//DE', 'BEGIN:VEVENT',
      `UID:${e.id}@zugsuche`, `DTSTAMP:${jetzt.toISOString().replace(/[-:]|\.\d+/g, '')}`,
      `DTSTART;VALUE=DATE:${tag(termin)}`, `DTEND;VALUE=DATE:${tag(datumPlus(termin, 1))}`, 'TRANSP:TRANSPARENT',
      `SUMMARY:${maskiert(`Zugtickets kaufen: ${strecke}`)}`, `DESCRIPTION:${maskiert(text)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${maskiert(`Zugtickets kaufen: ${strecke}`)}`, 'TRIGGER:PT9H', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR',
    ].map(gefaltet).join('\r\n')}\r\n`,
  };
}

const HOECHSTENS_REISEN = 30; // im Browser und in einem Konto
const ZU_VIELE = `Mehr als ${HOECHSTENS_REISEN} Reisen gehen nicht. Entfern zuerst eine alte.`;
/**
 * Reisen, die nur im Browser liegen: Die Seite schickt sie mit, nichts wird gespeichert.
 * neu: diese Reise kommt dazu. Was nicht mehr lesbar ist, fällt weg.
 */
export function merklisteAus({ eintraege, neu } = {}, heute) {
  const liste = new Map();
  if (!Array.isArray(eintraege)) throw new Eingabefehler('Die Anfrage ist nicht lesbar.');
  for (const e of eintraege.slice(0, HOECHSTENS_REISEN)) try { const g = pruefe(e ?? {}, heute); liste.set(g.id, g); } catch { /* fällt weg */ }
  if (neu) {
    const g = pruefe(neu, heute);
    if (!liste.has(g.id) && liste.size >= HOECHSTENS_REISEN) throw new Eingabefehler(ZU_VIELE);
    liste.set(g.id, g);
  }
  return merklisteMit({ lies: () => [...liste.values()] });
}

const HOECHSTENS_ZEICHEN = 60000; // so viel braucht auch eine Reise mit vielen Zügen nicht

/** ablage: { lies() → Einträge, setze(eintrag), entferne(id) }. begrenzt: für Konten, die jede Person selbst einrichten kann */
export function merklisteMit(ablage, { begrenzt = false } = {}) {
  /** Nach Reisetag geordnet, vergangene Reisen zuletzt. */
  const alle = (heute) => {
    const wann = (e) => `${e.verbindung.ab.datum < heute ? 1 : 0}${e.verbindung.ab.datum}${e.verbindung.ab.zeit}`;
    return ablage.lies().map((e) => frisch(e, heute)).sort((a, b) => wann(a).localeCompare(wann(b)));
  };
  return {
    alle,
    merke(angaben, heute) {
      const g = pruefe(angaben ?? {}, heute);
      if (begrenzt) {
        if (JSON.stringify(g).length > HOECHSTENS_ZEICHEN) throw new Eingabefehler('Diese Reise lässt sich nicht merken. Such sie nochmals und versuch es dann wieder.');
        const da = ablage.lies();
        if (da.length >= HOECHSTENS_REISEN && !da.some((e) => e.id === g.id)) throw new Eingabefehler(ZU_VIELE);
      }
      ablage.setze(g);
      return alle(heute);
    },
    setzePreise(id, preise, heute) {
      const e = ablage.lies().find((x) => x.id === id);
      if (!e) throw new Eingabefehler('Diese Reise ist nicht mehr gemerkt.');
      ablage.setze({ ...e, preise: pruefePreise(preise, e.verbindung) });
      return alle(heute);
    },
    /** Meldungen aufs Handy zu dieser Reise ein- oder ausschalten. */
    setzeStumm(id, stumm, heute) {
      const e = ablage.lies().find((x) => x.id === id);
      if (!e) throw new Eingabefehler('Diese Reise ist nicht mehr gemerkt.');
      const { stumm: _, ...rest } = e;
      ablage.setze(stumm ? { ...rest, stumm: true } : rest);
      return alle(heute);
    },
    vergiss: (id, heute) => { ablage.entferne(id); return alle(heute); },
    kalendereintrag: (id, heute, jetzt = new Date()) => alsKalender(alle(heute).find((e) => e.id === id), jetzt),
  };
}
