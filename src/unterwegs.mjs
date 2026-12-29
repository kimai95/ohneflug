// Der Reisetag: echte Zeiten und Gleise zu einer gemerkten Reise, Stand der Anschlüsse und Plan B.
import { abfahrten, zuglauf, sucheJetzt, Fahrplanfehler } from './fahrplan.mjs';
import { analysieren, auswaehlen, zugName, zugNummer } from './empfehlung.mjs';
import { distanzKm } from './land.mjs';
import { imAjc, gleicheBahn, QUELLEN } from './regeln.mjs';
import { Eingabefehler } from './suche.mjs';
import { pruefeReisende } from './reisende.mjs';
import { ortszeit, datumText, dauerText } from './zeit.mjs';

const MIN = 60e3;
const STUNDE = 60 * MIN;
const VORAUS = 24 * STUNDE; // früher kennt der Dienst höchstens den Fahrplan
const NAH = 3 * STUNDE; // so lange vor der Abfahrt lohnt sich eine Abfrage pro Minute

// ---------- Zeiten ----------

/**
 * Geplanter Zeitpunkt eines Halts. Gemerkt sind Weltzeit und Ortszeit. War der Fahrplan geschätzt,
 * gehört die Weltzeit zu einem früheren Tag, dazwischen kann die Zeitumstellung liegen.
 */
export function geplant(p) {
  const iso = Math.floor(Date.parse(p.iso) / MIN);
  const versatz = Math.round((Date.parse(`${p.datum}T${p.zeit}:00Z`) / MIN - iso) / 1440);
  const sommer = (min) => { const o = ortszeit(new Date(min * MIN).toISOString(), 'Europe/Zurich'); return Date.parse(`${o.datum}T${o.zeit}:00Z`) / MIN - min; };
  const roh = iso + versatz * 1440;
  const ms = (roh - (sommer(roh) - sommer(iso))) * MIN;
  return { ms, versatz: Date.parse(`${p.datum}T${p.zeit}:00Z`) - ms };
}
/** Uhr am Ort: gleicher Abstand zur Weltzeit wie die geplante Zeit. */
const uhr = (ms, versatz) => new Date(ms + versatz).toISOString();
const zeitpunkt = (ms, { versatz }) => ({ datum: uhr(ms, versatz).slice(0, 10), zeit: uhr(ms, versatz).slice(11, 16) });
const minuten = (von, bis) => Math.round((bis - von) / MIN);

// ---------- Einen Zug wiederfinden ----------

const glatt = (s) => String(s ?? '').toLowerCase().replace(/[^\p{L}\d]/gu, '');
/** Gleicher Name oder gleiche Zugnummer. Kurze Nummern sind Linien und reichen allein nicht. */
export function gleicherZug(z, s) {
  const namen = [s.displayName, s.tripShortName, s.routeShortName, zugName(s)].filter(Boolean);
  if (namen.some((n) => glatt(n) === glatt(z.zug))) return true;
  const nr = zugNummer(z.zug);
  return nr.length >= 3 && namen.some((n) => zugNummer(n) === nr);
}

const zuPunkt = ([lat, lon]) => ({ lat, lon });
const gemerkteLaeufe = new Map(); // Zug und Abfahrt → Kennung beim Fahrplandienst
export const vergissLaeufe = () => gemerkteLaeufe.clear();

async function laufVon(z, plan, jetzt, dienst) {
  const schluessel = `${z.zug}|${z.weg[0]}|${plan.ms}`;
  const nah = plan.ms - jetzt < NAH;
  let bekannt = gemerkteLaeufe.get(schluessel);
  if (!bekannt || bekannt.bis < jetzt) {
    const ort = zuPunkt(z.weg[0]);
    const alle = await dienst.abfahrten({ ...ort, zeit: new Date(plan.ms - 2 * MIN), linienbus: Boolean(z.linienbus) }, nah ? undefined : 15 * MIN);
    const zurZeit = alle.filter((s) => Math.abs(Date.parse(s.place.scheduledDeparture ?? s.place.departure) - plan.ms) <= 2 * MIN);
    let passend = zurZeit.filter((s) => gleicherZug(z, s));
    if (!passend.length) { const b = zurZeit.filter((s) => gleicheBahn(z.betreiber, s.agencyName)); if (b.length === 1) passend = b; }
    if (!passend.length) return null;
    // Der gleiche Zug kommt oft aus zwei Quellen, und nur eine kennt die echte Zeit
    const s = passend.find((x) => x.realTime) ?? passend[0];
    bekannt = { id: s.tripId, bis: jetzt + (s.realTime ? 6 * STUNDE : 4 * MIN) };
    if (gemerkteLaeufe.size > 300) gemerkteLaeufe.delete(gemerkteLaeufe.keys().next().value);
    gemerkteLaeufe.set(schluessel, bekannt);
  }
  return dienst.zuglauf(bekannt.id, nah ? undefined : 15 * MIN);
}

const halt = (stop, art, plan) => {
  const soll = Date.parse(stop[art === 'ab' ? 'scheduledDeparture' : 'scheduledArrival'] ?? '') || plan.ms;
  return { ms: Date.parse(stop[art === 'ab' ? 'departure' : 'arrival'] ?? '') || soll, gleis: stop.track || stop.scheduledTrack || '', gleisPlan: stop.scheduledTrack || '', aus: Boolean(stop.cancelled) };
};

/** zustand: live, plan (fährt laut Fahrplan), aus, unklar (nicht gefunden), spaeter, vorbei oder schiff. */
async function zugstand(z, jetzt, dienst) {
  const plan = { ab: geplant(z.ab), an: geplant(z.an) };
  const roh = (zustand) => ({ zustand, ab: { ms: plan.ab.ms, gleis: z.ab.gleis ?? '' }, an: { ms: plan.an.ms, gleis: '' }, plan });
  if (z.faehre) return roh('schiff');
  if (plan.an.ms + 3 * STUNDE < jetzt) return roh('vorbei');
  if (plan.ab.ms - jetzt > VORAUS || !z.weg?.length) return roh('spaeter');
  const lauf = await laufVon(z, plan.ab, jetzt, dienst);
  if (!lauf) return roh('unklar');
  const stopps = [lauf.from, ...(lauf.intermediateStops ?? []), lauf.to];
  const naechster = (ort, ab = 0) => stopps.slice(ab).map((s, i) => ({ i: i + ab, km: distanzKm(s, zuPunkt(ort)) })).sort((a, b) => a.km - b.km)[0];
  const ein = naechster(z.weg[0]);
  const aus = naechster(z.weg.at(-1), ein.i + 1);
  if (ein.km > 1.5) return roh('unklar');
  const ab = halt(stopps[ein.i], 'ab', plan.ab);
  // Wird der Zug unterwegs umbenannt, endet der Lauf früher. Dann gilt die Verspätung bis zum letzten bekannten Halt weiter.
  const an = aus && aus.km <= 1.5 ? halt(stopps[aus.i], 'an', plan.an) : { ms: plan.an.ms + Math.max(0, ab.ms - plan.ab.ms), gleis: '', gleisPlan: '', aus: false };
  const zustand = lauf.cancelled || ab.aus || an.aus ? 'aus' : lauf.realTime ? 'live' : 'plan';
  return { zustand, ab, an, plan };
}

// ---------- Anschlüsse ----------

/** So viele Minuten braucht es wirklich. Die Reserve für getrennte Tickets zählt am Reisetag nicht mehr. */
export function noetig(u) {
  if (!u.bedarf) return { gut: 30, weg: 10 }; // nach einem Hotel oder einem Unterbruch am Via-Ort
  if (u.hafen) return { gut: u.bedarf.min, weg: u.bedarf.min };
  if (u.nachOrt || u.bedarf.min >= 60) {
    const reserve = u.getrennt && u.zugbindung && !u.quellen?.length && u.bedarf.min < 60 ? 22 : 0;
    const gut = u.bedarf.min - reserve;
    return { gut, weg: Math.round(gut * 0.75) };
  }
  return { gut: 8, weg: 4 };
}

function anschluss(u, x, y, sx, sy) {
  const zeit = minuten(sx.an.ms, sy.ab.ms);
  const n = noetig(u);
  const echt = sx.zustand === 'live';
  const gleis = sy.ab.gleis ? `Gleis ${sy.ab.gleis}` : '';
  const [an, ab] = [zeitpunkt(sx.an.ms, sx.plan.an).zeit, zeitpunkt(sy.ab.ms, sy.plan.ab).zeit];
  const basis = { minuten: zeit, echt };
  if (sy.zustand === 'aus') return { ...basis, stufe: 'weg', text: `${y.zug} fällt aus.` };
  if (sx.zustand === 'aus') return { ...basis, stufe: 'weg', text: `${x.zug} fällt aus, darum klappt dieser Anschluss nicht.` };
  if (zeit < n.weg) return { ...basis, stufe: 'weg', text: `Du kommst voraussichtlich um ${an} an, aber ${y.zug} fährt schon um ${ab}.` };
  if (zeit < n.gut) return { ...basis, stufe: 'knapp', text: `Nur ${zeit} Minuten. Geh direkt ${gleis ? `zu ${gleis}` : 'zum Anschluss'} und frag schon im Zug, ob der Anschluss wartet.` };
  const pause = ['nacht', 'hotel', 'halt'].includes(u.stufe) || zeit >= 300;
  return { ...basis, stufe: 'gut', text: pause ? `Du hast ${dauerText(zeit)} bis zum Anschluss.` : `Du hast ${zeit} Minuten${u.nachOrt ? ` für den Wechsel nach ${u.nachOrt}` : ''}${gleis ? `. ${y.zug} fährt ab ${gleis}` : ''}.` };
}

// ---------- Was gilt mit meinem Ticket? ----------

const quellen = (...q) => q.map((n) => QUELLEN[n]);
const nurSchweiz = (z) => z.ab.land === 'CH' && z.an.land === 'CH';

/** Regeln, wenn der Zug mit Nummer k verpasst ist oder ausfällt. zuerst: so viele Punkte muss man sofort sehen. */
export function ticketregel(v, k) {
  const y = v.zuege[k];
  const x = v.zuege[k - 1] ?? null;
  const u = v.umstiege[k - 1] ?? null;
  const kauf = v.kaeufe[y.kauf - 1];
  const auslaeufer = 'Eine Reservierung für den verpassten Zug gilt im nächsten nicht.';
  if (y.faehre) {
    return { stufe: 'heikel', titel: 'Ruf zuerst die Reederei an', punkte: ['Ein Schiffsticket gilt nur für die gebuchte Abfahrt. Melde dich, bevor das Schiff ablegt. Danach ist Umbuchen oft nicht mehr möglich.', x && 'Lass dir die Verspätung im Zug schriftlich bestätigen, zum Beispiel für die Reiseversicherung.'].filter(Boolean), quellen: [] };
  }
  if (kauf?.frei) return { stufe: 'gut', titel: 'Du kannst einfach weiterfahren', punkte: ['Dein GA gilt in jedem Zug auf dieser Strecke. Nur eine Reservierung wäre neu zu kaufen.'], quellen: [] };
  const durchgehend = u && !u.getrennt;
  const frei = !['dynamisch', 'unbekannt'].includes(kauf?.preisart);
  if (frei && !durchgehend) return { stufe: 'gut', titel: 'Dein Ticket gilt weiter', punkte: ['Es ist nicht an einen Zug gebunden. Nimm den nächsten. Hast du ein Sparbillett gekauft, frag zuerst das Personal.', ...(x ? [] : [auslaeufer])], quellen: [] };
  if (durchgehend || !x) {
    const eu = v.zuege.some((z) => z.kauf === y.kauf && !nurSchweiz(z));
    const db = kauf?.shop?.id === 'db';
    return {
      stufe: 'gut', zuerst: 1, titel: durchgehend ? 'Die Bahn muss dich weiterbringen' : 'Fällt der Zug aus, muss dich die Bahn weiterbringen',
      punkte: [
        durchgehend ? 'Das gilt, wenn du die ganze Strecke als ein Ticket gekauft hast. Frag das Zugpersonal oder am Schalter, welchen Zug du nehmen darfst.' : 'Frag das Personal oder am Schalter, welchen Zug du nehmen darfst. Bist du selbst zu spät, kann das Ticket verfallen.',
        db && 'Bei der DB fällt die Zugbindung weg, wenn du voraussichtlich mindestens 20 Minuten später ankommst, auf internationalen Reisen 60 Minuten. International gilt das nur für Züge der gebuchten Bahnen.',
        eu && 'Kommst du voraussichtlich 60 Minuten oder mehr zu spät an, hast du in der EU die Wahl: möglichst bald weiterfahren, später fahren oder das Geld zurück.',
        eu && 'Bietet dir die Bahn innert 100 Minuten nach der geplanten Abfahrt nichts an, darfst du selbst ein Ticket für Bahn oder Bus kaufen und die angemessenen Kosten zurückverlangen. Behalte die Belege.',
        !eu && 'Die Regeln in der Schweiz habe ich nicht geprüft.',
        auslaeufer,
      ].filter(Boolean),
      quellen: quellen(...(db ? ['dbbindung'] : []), ...(eu ? ['eurechte', 'eu'] : [])),
    };
  }
  const international = new Set(v.zuege.flatMap((z) => [z.ab.land, z.an.land]).filter(Boolean)).size > 1;
  if (international && imAjc(x.betreiber) && imAjc(y.betreiber)) {
    return {
      stufe: 'kulanz', zuerst: 3, titel: 'Meist darfst du den nächsten Zug nehmen',
      punkte: [
        `Lass dir die Verspätung vom Personal im ${x.zug} bestätigen, bevor du aussteigst.`,
        `Zeig diese Bestätigung und dein Ticket dem Personal von ${y.betreiber}.`,
        `Du darfst nur einen späteren Zug der gleichen Bahn nehmen, also von ${y.betreiber}.`,
        'Das ist Kulanz und kein Anspruch. Ein Zug kann voll sein, und eine Reservierung kann nötig werden. Hotel, Taxi und Essen sind nicht dabei.',
      ],
      quellen: quellen('ajcblatt', 'ajc'),
    };
  }
  return { stufe: 'heikel', titel: `Das Ticket für ${y.zug} kann verfallen`, punkte: ['Die Tickets sind getrennt gekauft, darum haftet die erste Bahn nicht für den Anschluss.', 'Frag zuerst das Personal, bevor du ein neues Ticket kaufst. Lass dir die Verspätung trotzdem bestätigen.'], quellen: [] };
}

/** Entschädigung nach EU-Recht, je Ticket und nur bei gemessener Verspätung am Ende des Tickets. */
function entschaedigungen(v, st) {
  return v.kaeufe.flatMap((k) => {
    const letzter = v.zuege.findLastIndex((z) => z.kauf === k.nr);
    const s = st[letzter];
    if (k.frei || k.faehre || letzter < 0 || s.zustand !== 'live' || nurSchweiz(v.zuege[letzter])) return [];
    const spaeter = minuten(s.plan.an.ms, s.an.ms);
    if (spaeter < 60) return [];
    return [`Ticket ${k.nr}: Du kommst ${dauerText(spaeter)} zu spät an. In der EU kannst du dafür meist ${spaeter >= 120 ? 50 : 25} Prozent des Preises zurückverlangen, ausser bei aussergewöhnlichen Umständen. Den Antrag stellst du bei ${k.shop?.name ?? 'der Bahn'}.`];
  });
}

// ---------- Reisetag ----------

function naechsterSchritt(v, st, um, jetzt) {
  const wann = (ms, plan) => { const z = zeitpunkt(ms, plan); const p = zeitpunkt(plan.ms, plan); return `um ${z.zeit}${z.zeit === p.zeit ? '' : ` statt ${p.zeit}`}`; };
  const tag = (ms, plan) => Date.parse(zeitpunkt(ms, plan).datum);
  const inZeit = (ms, plan) => {
    const m = minuten(jetzt, ms);
    if (m >= 48 * 60) return `In ${Math.round((tag(ms, plan) - tag(jetzt, plan)) / 864e5)} Tagen`; // Kalendertage am Bahnhof
    return m <= 0 ? 'Jetzt' : `In ${dauerText(m)}`;
  };
  const gleis = (o) => (o.gleis ? `, Gleis ${o.gleis}` : '');
  for (let i = 0; i < v.zuege.length; i += 1) {
    const [z, s] = [v.zuege[i], st[i]];
    if (s.zustand === 'aus' && jetzt < s.an.ms) return { zug: i, art: 'aus', titel: `${z.zug} fällt aus`, text: 'Weiter unten findest du Plan B.' };
    if (jetzt < s.ab.ms) {
      const verspaetet = minuten(s.plan.ab.ms, s.ab.ms);
      return { zug: i, art: 'warten', titel: `${inZeit(s.ab.ms, s.plan.ab)}: ${z.zug} ab ${z.ab.ort}`, text: `Abfahrt ${wann(s.ab.ms, s.plan.ab)}${gleis(s.ab)}${z.richtung ? `, Richtung ${z.richtung}` : ''}.${verspaetet >= 3 ? ` Der Zug hat ${verspaetet} Minuten Verspätung.` : ''}` };
    }
    if (jetzt < s.an.ms) {
      const a = um[i];
      return { zug: i, art: 'fahren', titel: `${inZeit(s.an.ms, s.plan.an)}: ${i < v.zuege.length - 1 ? 'aussteigen in' : 'ankommen in'} ${z.an.ort}`, text: `${z.zug} kommt ${wann(s.an.ms, s.plan.an)} an${gleis(s.an)}.${!a ? '' : a.stufe === 'weg' ? ' Den Anschluss erreichst du voraussichtlich nicht. Weiter unten findest du Plan B.' : ` ${a.text}`}` };
    }
  }
  return { zug: v.zuege.length - 1, art: 'fertig', titel: `Du bist in ${v.an.ort}`, text: 'Diese Reise ist geschafft.' };
}

const DIENST = { abfahrten, zuglauf, suche: sucheJetzt };

async function staende(v, jetzt, dienst) {
  let fehler = null;
  const st = await Promise.all(v.zuege.map((z) => zugstand(z, jetzt, dienst).catch(async (e) => {
    if (!(e instanceof Fahrplanfehler)) throw e;
    fehler = e.message;
    return { ...await zugstand(z, -Infinity, dienst), zustand: 'fehler' };
  })));
  return { st, fehler };
}

/** Alles, was die Seite für den Reisetag braucht. */
export async function reisetag(eintrag, { jetzt = Date.now(), dienst = DIENST } = {}) {
  const v = eintrag.verbindung;
  const { st, fehler } = await staende(v, jetzt, dienst);
  const um = v.umstiege.map((u, i) => anschluss(u, v.zuege[i], v.zuege[i + 1], st[i], st[i + 1]));
  const zeige = (o, plan) => ({ ...zeitpunkt(o.ms, plan), plan: zeitpunkt(plan.ms, plan).zeit, spaeter: minuten(plan.ms, o.ms), gleis: o.gleis, neuesGleis: Boolean(o.gleisPlan && o.gleis && o.gleisPlan !== o.gleis) });
  const [start, ende] = [st[0].ab.ms, st.at(-1).an.ms];
  const wichtig = st.flatMap((s) => [s.ab.ms, s.an.ms]).some((ms) => Math.abs(ms - jetzt) < 45 * MIN);
  return {
    id: eintrag.id, von: eintrag.frage.von.name, nach: eintrag.frage.nach.name, geschaetzt: Boolean(v.geschaetzt),
    stand: ortszeit(new Date(jetzt).toISOString(), 'Europe/Zurich').zeit, fehler,
    phase: jetzt > ende ? 'vorbei' : start - jetzt > VORAUS ? 'frueh' : jetzt < start ? 'bald' : 'unterwegs',
    // Nur kurz vor und nach einem Halt lohnt sich jede Minute eine Abfrage
    wieder: jetzt > ende + STUNDE || start - jetzt > VORAUS ? null : wichtig ? 60 : 300,
    naechstes: naechsterSchritt(v, st, um, jetzt),
    zuege: v.zuege.map((z, i) => ({ zustand: st[i].zustand, ab: zeige(st[i].ab, st[i].plan.ab), an: zeige(st[i].an, st[i].plan.an), jetzt: jetzt >= st[i].ab.ms && jetzt < st[i].an.ms, vorbei: jetzt >= st[i].an.ms })),
    umstiege: um, entschaedigung: entschaedigungen(v, st), entschaedigungQuellen: quellen('eurechte'),
  };
}

// ---------- Plan B ----------

const echteZeiten = (i) => ({ ...i, legs: i.legs.map((l) => ({ ...l, scheduledStartTime: l.startTime, scheduledEndTime: l.endTime })) });

/** Was tun, wenn der Zug mit Nummer k (ab 0) verpasst ist oder ausfällt? */
export async function planB(eintrag, k, { jetzt = Date.now(), dienst = DIENST } = {}) {
  const { verbindung: v, frage: f } = eintrag;
  const y = v.zuege[k];
  if (!y) throw new Eingabefehler('Diesen Zug gibt es in der Reise nicht.');
  const regel = ticketregel(v, k);
  const antwort = { zug: y.zug, regel, varianten: [], bis: null, hinweis: '' };
  if (y.faehre) return { ...antwort, hinweis: 'Die nächste Überfahrt findest du bei der Reederei.', kauf: v.kaeufe[y.kauf - 1]?.link?.url ?? v.kaeufe[y.kauf - 1]?.shop?.url ?? null };

  const { st } = await staende(v, jetzt, dienst);
  const u = v.umstiege[k - 1];
  const x = v.zuege[k - 1];
  // Bei einem Bahnhofswechsel steht man noch am ersten Bahnhof
  const ort = u?.nachOrt ? { name: x.an.ort, ...zuPunkt(x.weg.at(-1)) } : { name: y.ab.ort, ...zuPunkt(y.weg[0]) };
  const verpasst = st[k].zustand === 'aus' ? st[k].plan.ab.ms : st[k].ab.ms;
  const ab = Math.max(jetzt, verpasst + MIN - (u?.nachOrt ? noetig(u).gut * MIN : 0), k ? st[k - 1].an.ms + 4 * MIN : 0);

  // Folgt später ein Schiff, zählt der Hafen als Ziel
  const schiff = v.zuege.findIndex((z, i) => i > k && z.faehre);
  const ziel = schiff < 0 ? f.nach : { name: v.zuege[schiff].ab.ort, ...zuPunkt(v.zuege[schiff].weg[0]), art: 'halt' };
  const planAn = schiff < 0 ? geplant(v.zuege.at(-1).an) : geplant(v.zuege[schiff - 1].an);
  const reisende = pruefeReisende(f.reisende);
  const heute = ortszeit(new Date(jetzt).toISOString(), 'Europe/Zurich').datum;
  const linienbus = Boolean(ziel.linienbus) || v.zuege.slice(k).some((z) => z.linienbus);
  const frage = { von: ort, nach: ziel, zeit: new Date(ab), bus: Boolean(f.bus), linienbus };
  const gleich = (w) => w.zuege.some((z) => glatt(z.zug) === glatt(y.zug) && Math.abs(Date.parse(z.ab.iso) - st[k].plan.ab.ms) <= 2 * MIN);
  const bewertet = (roh) => {
    const ctx = { heute, versatzTage: 0, ankunft: false, wunschzeit: new Date(ab).toISOString(), vonStadt: false, nachStadt: ziel.art === 'stadt' && !ziel.linienbus, linienbus, reisende };
    const paare = roh.filter((i) => Date.parse(i.startTime ?? i.legs[0].startTime) >= ab - MIN).map((i) => ({ v: analysieren(i, ctx), echt: analysieren(echteZeiten(i), ctx), tz: i.legs[0].from.tz })).filter((p) => p.v && p.echt && !gleich(p.v));
    const wahl = auswaehlen(paare.map((p) => p.echt), { max: 5, alles: true });
    const sicher = wahl.filter((w) => !w.warnung);
    return (sicher.length ? sicher : wahl).map((w) => ({ ...paare.find((p) => p.echt === w), echt: w }));
  };
  let gefunden = bewertet(await dienst.suche(frage));
  if (!gefunden.length) gefunden = bewertet(await dienst.suche({ ...frage, weit: true }));
  const varianten = gefunden.sort((a, b) => a.echt.anIso.localeCompare(b.echt.anIso)).slice(0, 3).map(({ v: w, echt, tz }) => {
    const bahn = w.zuege.find((z) => !z.bus) ?? w.zuege[0];
    return {
      ab: echt.ab, an: echt.an, dauer: echt.dauer, planAb: w.ab.zeit, spaeter: minuten(planAn.ms, Date.parse(echt.anIso)),
      gleicheBahn: gleicheBahn(bahn.betreiber, y.betreiber), verbindung: w,
      frage: { ...f, von: { art: 'halt', name: ort.name, zusatz: '', land: y.ab.land, lat: ort.lat, lon: ort.lon, tz: tz ?? 'Europe/Zurich' }, nach: ziel === f.nach ? f.nach : { ...ziel, zusatz: '', land: v.zuege[schiff].ab.land, tz: 'Europe/Zurich' }, datum: w.ab.datum, zeit: w.ab.zeit, ankunft: false, zwischenhalt: null },
    };
  });
  const tag = zeitpunkt(ab, st[k].plan.ab);
  return {
    ...antwort, varianten, ab: { ort: ort.name, ...tag }, bis: ziel.name, schiff: schiff >= 0 ? v.zuege[schiff].zug : null,
    hinweis: varianten.length ? '' : `Ab ${ort.name} finde ich nach ${tag.zeit}${tag.datum === heute ? '' : ` am ${datumText(tag.datum)}`} keine Verbindung mehr. Frag am Schalter nach einer Übernachtung oder einem Bus.`,
  };
}
