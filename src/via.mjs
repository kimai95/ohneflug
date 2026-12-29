// Über einen gewünschten Ort reisen, auf Wunsch mit einem Unterbruch: zwei Teilreisen zu einer zusammensetzen.
import { ortszeit, ortszeitNachUtc, datumPlus } from './zeit.mjs';

const MIN = 60000;
const STUNDE = 60 * MIN;
export const HOECHSTENS = { stunden: 12, naechte: 14 };
export const WEITER_AB = '08:00';
const NACH_MITTERNACHT = '05:00'; // wer davor ankommt, schläft noch die Nacht dieses Tages
const ABENDS_DA = '22:00';
const FRUEH = '05:00';
const VIEL_SPAETER_MS = 3 * STUNDE;
const WEITERE = 3; // so viele Anschlüsse je Ankunft vergleichen

const fahrtenVon = (i) => i.legs.filter((l) => l.mode !== 'WALK');
const ab = (i) => Date.parse(fahrtenVon(i)[0].startTime);
const an = (i) => Date.parse(fahrtenVon(i).at(-1).endTime);

/** Der Tag, dessen erste Nacht man am Via-Ort verbringt. Fehlt das letzte Stück im Fahrplan, zählt dessen geschätzte Dauer mit. */
export function ankunftstag(v, tz = 'Europe/Zurich') {
  const o = v.offen?.wo === 'Ziel' ? ortszeit(new Date(+ortszeitNachUtc(v.an.datum, v.an.zeit, tz) + v.offen.minuten * MIN).toISOString(), tz) : v.an;
  return o.zeit < NACH_MITTERNACHT ? datumPlus(o.datum, -1) : o.datum;
}

/** Bleibt man im gleichen Zug sitzen, werden aus zwei Teilen wieder einer. */
function verbundeneLegs(a, b) {
  const [x, y] = [a.legs.findLastIndex((l) => l.mode !== 'WALK'), b.legs.findIndex((l) => l.mode !== 'WALK')];
  const [l, m] = [a.legs[x], b.legs[y]];
  if (!l.tripId || l.tripId !== m.tripId || Date.parse(m.startTime) - Date.parse(l.endTime) > 60 * MIN) return [...a.legs, ...b.legs];
  const zug = { ...l, to: m.to, endTime: m.endTime, ...(l.scheduledEndTime || m.scheduledEndTime ? { scheduledEndTime: m.scheduledEndTime ?? m.endTime } : {}), intermediateStops: [...(l.intermediateStops ?? []), { ...l.to, scheduledDeparture: m.startTime }, ...(m.intermediateStops ?? [])] };
  return [...a.legs.slice(0, x), zug, ...b.legs.slice(y + 1)];
}

/** Setzt zwei rohe Verbindungen zusammen, oder null, wenn die Zeit dazwischen nicht reicht. */
export function verbinde(a, b, { ort, stunden = 0, naechte = 0, ab: weiterAb = WEITER_AB }, tag = null) {
  if (a.offen && b.offen) return null; // zwei Lücken in einer Reise sind kein Vorschlag
  // Fehlt der Weg bis zum Via-Ort oder von dort weg im Fahrplan, braucht er trotzdem Zeit
  const luecke = a.offen?.wo === 'Ziel' ? a.offen : b.offen?.wo === 'Start' ? b.offen : null;
  if (ab(b) < an(a) + stunden * STUNDE + (luecke?.minuten ?? 0) * MIN) return null;
  const ohneFussweg = (legs, vorne) => (vorne ? legs.slice(legs.findIndex((l) => l.mode !== 'WALK')) : legs.slice(0, legs.findLastIndex((l) => l.mode !== 'WALK') + 1));
  const [x, y] = [{ ...a, legs: ohneFussweg(a.legs, false) }, { ...b, legs: ohneFussweg(b.legs, true) }];
  const halt = { ort, stunden, naechte, weiterAb, tag, ohneAnkunft: Boolean(luecke), ab: new Date(ab(b)).toISOString() };
  const offen = luecke ? { ...luecke, wo: 'Mitte', vor: undefined, vorHalt: true } : a.offen ?? b.offen;
  return { ...b, legs: stunden || naechte ? [...x.legs, ...y.legs] : verbundeneLegs(x, y), halt, offen: offen ?? undefined };
}

/** Zu jeder Ankunft die nächsten Anschlüsse. */
export function paare(erste, zweite, roh, halt) {
  return erste.flatMap((a) => zweite.map((b) => [a, b, verbinde(roh(a), roh(b), halt, ankunftstag(a, halt.ort.tz))]).filter(([, , i]) => i)
    .sort(([, b], [, c]) => ab(roh(b)) - ab(roh(c))).slice(0, halt.naechte ? undefined : WEITERE));
}

/**
 * Sucht beide Teile. etappe({ von, nach, datum, zeit, ankunft }): eine Suche mit { verbindungen }. roh(v): die rohe Verbindung mit echten Reisedaten.
 * Liefert { paare, teile } oder { fehlt: 'hin' | 'weiter', teile }, wenn ein Teil nicht geht.
 */
export async function sucheUeber({ von, nach, datum, zeit, ankunft, halt }, etappe, { roh, schritt = () => {} }) {
  const { ort, stunden, naechte } = halt;
  const teile = [];
  const hole = async (was) => { const r = await etappe(was); teile.push(r); return r.verbindungen; };
  const sicher = (liste) => (liste.some((v) => !v.warnung) ? liste.filter((v) => !v.warnung) : liste);
  const um = (p, plusMs) => { const o = ortszeit(new Date(+ortszeitNachUtc(p.datum, p.zeit, ort.tz) + plusMs).toISOString(), ort.tz); return { datum: o.datum, zeit: o.zeit }; };
  const hin = `Ich suche ${von.name} – ${ort.name} …`;
  const weiter = `Ich suche ${ort.name} – ${nach.name} …`;
  let erste = []; let zweite = [];

  if (ankunft) { // vom Ziel her: zuerst der zweite Teil
    schritt(weiter);
    zweite = await hole({ von: ort, nach, datum, zeit, ankunft: true });
    if (!zweite.length) return { fehlt: 'weiter', teile };
    schritt(hin);
    if (naechte) {
      const tag = zweite[0].ab.datum;
      zweite = zweite.filter((v) => v.ab.datum === tag);
      erste = await hole({ von, nach: ort, datum: datumPlus(tag, -naechte), zeit: ABENDS_DA, ankunft: true });
    } else {
      const spaeteste = sicher(zweite).reduce((m, v) => (ab(roh(v)) > ab(roh(m)) ? v : m));
      erste = await hole({ von, nach: ort, ...um(spaeteste.ab, -stunden * STUNDE), ankunft: true });
      if (ab(roh(spaeteste)) - ab(roh(zweite[0])) > VIEL_SPAETER_MS) erste.push(...await hole({ von, nach: ort, ...um(zweite[0].ab, -stunden * STUNDE), ankunft: true }));
    }
    return erste.length ? { paare: paare(erste, zweite, roh, halt), teile } : { fehlt: 'hin', teile };
  }

  schritt(hin);
  erste = await hole({ von, nach: ort, datum, zeit, ankunft: false });
  if (!erste.length) return { fehlt: 'hin', teile };
  schritt(weiter);
  if (naechte) {
    const tag = ankunftstag(erste[0], ort.tz);
    erste = erste.filter((v) => ankunftstag(v, ort.tz) === tag);
    const wunschtag = datumPlus(tag, naechte);
    zweite = await hole({ von: ort, nach, datum: wunschtag, zeit: halt.ab, ankunft: false });
    // Fährt an diesem Tag so spät nichts mehr, etwa weil das Schiff am Morgen geht: lieber früher los als eine Nacht länger bleiben
    if (halt.ab > FRUEH && !zweite.some((v) => v.ab.datum === wunschtag)) {
      const frueh = (await hole({ von: ort, nach, datum: wunschtag, zeit: FRUEH, ankunft: false })).filter((v) => v.ab.datum === wunschtag);
      if (frueh.length) zweite = frueh;
    }
    return zweite.length ? { paare: paare(erste, zweite, roh, halt), teile } : { fehlt: 'weiter', teile };
  }
  // Ohne Unterbruch darf der Zug auch einer sein, in dem man sitzen bleibt: ein paar Minuten früher suchen
  const los = (v) => um(v.an, stunden * STUNDE - (stunden ? 0 : 5 * MIN));
  const frueheste = sicher(erste).reduce((m, v) => (an(roh(v)) < an(roh(m)) ? v : m));
  zweite = [...await hole({ von: ort, nach, ...los(frueheste), ankunft: false })];
  if (an(roh(erste[0])) - an(roh(frueheste)) > VIEL_SPAETER_MS) zweite.push(...await hole({ von: ort, nach, ...los(erste[0]), ankunft: false }));
  let gefunden = paare(erste, zweite, roh, halt);
  if (!gefunden.length) { // am Abend fährt nichts mehr: am nächsten Morgen weiter
    zweite = await hole({ von: ort, nach, datum: datumPlus(ankunftstag(erste[0], ort.tz), 1), zeit: '06:00', ankunft: false });
    gefunden = paare(erste, zweite, roh, halt);
  }
  return gefunden.length ? { paare: gefunden, teile } : { fehlt: 'weiter', teile };
}
