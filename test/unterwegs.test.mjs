import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analysieren } from '../src/empfehlung.mjs';
import { reisetag, planB, ticketregel, gleicherZug, noetig, geplant, vergissLaeufe as vergiss } from '../src/unterwegs.mjs';
import { Fahrplanfehler } from '../src/fahrplan.mjs';

const ORTE = {
  Bern: [46.949, 7.437, 'CH'], 'Basel SBB': [47.547, 7.59, 'CH'], 'Köln Hbf': [50.943, 6.959, 'DE'], 'Bruxelles-Midi': [50.836, 4.336, 'BE'], 'Aachen Hbf': [50.768, 6.091, 'DE'],
};
const ort = (name) => ({ name, lat: ORTE[name][0], lon: ORTE[name][1], tz: { CH: 'Europe/Zurich', DE: 'Europe/Berlin', BE: 'Europe/Brussels' }[ORTE[name][2]] });
const zug = (displayName, agencyName, von, ab, nach, an, mehr = {}) => ({ mode: 'HIGHSPEED_RAIL', displayName, agencyName, from: { ...ort(von), scheduledTrack: mehr.gleis }, to: ort(nach), startTime: ab, scheduledStartTime: ab, endTime: an, scheduledEndTime: an, headsign: nach, intermediateStops: [], ...mehr });
const T = (zeit) => `2027-01-20T${zeit}:00Z`;
const IC = zug('IC61', 'Schweizerische Bundesbahnen SBB', 'Bern', T('06:04'), 'Basel SBB', T('07:01'), { mode: 'LONG_DISTANCE', gleis: '4' });
const ICE = zug('ICE 104', 'DB Fernverkehr AG', 'Basel SBB', T('07:13'), 'Köln Hbf', T('11:05'), { gleis: '7' });
const EST = zug('EST 9438', 'Eurostar', 'Köln Hbf', T('11:43'), 'Bruxelles-Midi', T('13:32'));
const ctx = { heute: '2027-01-02', versatzTage: 0, vonStadt: true, nachStadt: true };
const eintrag = (...legs) => ({ id: '0'.repeat(16), frage: { von: { name: 'Bern', art: 'stadt', lat: 46.949, lon: 7.437, tz: 'Europe/Zurich' }, nach: { name: 'Brüssel', art: 'stadt', lat: 50.836, lon: 4.336, tz: 'Europe/Brussels', land: 'BE' }, datum: '2027-01-20', zeit: '07:00', reisende: { ohne: 1, halbtax: 0, ga: 0 } }, verbindung: analysieren({ legs }, ctx) });
const REISE = eintrag(IC, ICE, EST);

const spaeter = (iso, min) => new Date(Date.parse(iso) + min * 60000).toISOString();
/** Nachgestellter Fahrplandienst. lage: je Zugname { ab, an: Minuten Verspätung, gleis, aus, fehlt, planzeit } */
function dienst(lage = {}, varianten = []) {
  const zaehler = { abfahrten: 0, zuglauf: 0, suche: [] };
  const alle = [IC, ICE, EST];
  return {
    zaehler,
    abfahrten: async ({ lat, lon }) => { zaehler.abfahrten += 1; return alle.filter((l) => Math.abs(l.from.lat - lat) < 0.01 && Math.abs(l.from.lon - lon) < 0.01 && !lage[l.displayName]?.fehlt).flatMap((l) => [
      { displayName: l.displayName, agencyName: l.agencyName, tripId: `${l.displayName}|plan`, realTime: false, place: { scheduledDeparture: l.startTime } },
      ...(lage[l.displayName] && !lage[l.displayName].nurPlan ? [{ displayName: l.displayName.replace(/\D+/, ''), tripShortName: l.displayName, agencyName: l.agencyName, tripId: l.displayName, realTime: true, place: { scheduledDeparture: l.startTime } }] : []),
    ]); },
    zuglauf: async (id) => {
      zaehler.zuglauf += 1;
      const l = alle.find((x) => x.displayName === id.split('|')[0]); const s = id.includes('|') ? {} : lage[l.displayName];
      return { realTime: !id.includes('|'), cancelled: Boolean(s.aus), from: { ...l.from, departure: spaeter(l.startTime, s.ab ?? 0), scheduledDeparture: l.startTime, track: s.gleis ?? l.from.scheduledTrack }, intermediateStops: [], to: { ...l.to, arrival: spaeter(l.endTime, s.an ?? 0), scheduledArrival: l.endTime, track: s.gleisAn } };
    },
    suche: async (f) => { zaehler.suche.push(f); return varianten; },
  };
}


const um = (zeit) => Date.parse(T(zeit));

test('Früh vor der Reise fragt niemand den Dienst', async () => {
  const d = dienst();
  const r = await reisetag(REISE, { jetzt: Date.parse('2027-01-10T08:00:00Z'), dienst: d });
  assert.equal(r.phase, 'frueh');
  assert.match(r.naechstes.titel, /^In 10 Tagen: IC61 ab Bern/);
  assert.match((await reisetag(REISE, { jetzt: Date.parse('2027-01-18T20:00:00Z'), dienst: d })).naechstes.titel, /^In 34 Std/);
  assert.equal(r.wieder, null);
  assert.deepEqual([d.zaehler.abfahrten, d.zaehler.zuglauf], [0, 0]);
  assert.ok(r.zuege.every((z) => z.zustand === 'spaeter'));
  assert.match(r.naechstes.titel, /IC61 ab Bern/);
});

test('Verspätung und neues Gleis: die Quelle mit Echtzeit gewinnt', async () => {
  const r = await reisetag(REISE, { jetzt: um('06:20'), dienst: dienst({ IC61: { ab: 2, an: 7, gleisAn: '5' }, 'ICE 104': { ab: 0, an: 0, gleis: '8' }, 'EST 9438': {} }) });
  assert.equal(r.phase, 'unterwegs');
  assert.deepEqual([r.zuege[0].zustand, r.zuege[0].an.zeit, r.zuege[0].an.plan, r.zuege[0].an.spaeter], ['live', '08:08', '08:01', 7]);
  assert.equal(r.umstiege[0].stufe, 'knapp');
  assert.match(r.umstiege[0].text, /Nur 5 Minuten.*Gleis 8/);
  assert.match(r.naechstes.titel, /In 48 Min\.: aussteigen in Basel SBB/);
  assert.match(r.naechstes.text, /um 08:08 statt 08:01/);
  assert.equal(r.zuege[1].ab.neuesGleis, true);
  assert.equal(r.umstiege[1].stufe, 'gut');
  assert.equal(r.wieder, 60);
  assert.deepEqual(r.entschaedigung, []);
});

test('Verpasster Anschluss und Ausfall werden erkannt', async () => {
  vergiss();
  const spaet = await reisetag(REISE, { jetzt: um('06:30'), dienst: dienst({ IC61: { ab: 3, an: 20 }, 'ICE 104': { ab: 1 }, 'EST 9438': {} }) });
  assert.equal(spaet.umstiege[0].stufe, 'weg');
  assert.match(spaet.umstiege[0].text, /um 08:21 an, aber ICE 104 fährt schon um 08:14/);
  vergiss();
  const wartet = await reisetag(REISE, { jetzt: um('06:30'), dienst: dienst({ IC61: { an: 20 }, 'ICE 104': { ab: 25, an: 30 }, 'EST 9438': {} }) });
  assert.equal(wartet.umstiege[0].stufe, 'gut', 'ist auch der Anschluss verspätet, klappt es');
  vergiss();
  const aus = await reisetag(REISE, { jetzt: um('06:30'), dienst: dienst({ IC61: {}, 'ICE 104': { aus: true }, 'EST 9438': {} }) });
  assert.deepEqual([aus.zuege[1].zustand, aus.umstiege[0].stufe, aus.umstiege[1].stufe], ['aus', 'weg', 'weg']);
  assert.match(aus.umstiege[0].text, /ICE 104 fällt aus/);
});

test('Ohne Echtzeit gilt der Fahrplan, ein unbekannter Zug wird benannt', async () => {
  vergiss();
  const r = await reisetag(REISE, { jetzt: um('05:30'), dienst: dienst({ 'ICE 104': { fehlt: true } }) });
  assert.deepEqual(r.zuege.map((z) => z.zustand), ['plan', 'unklar', 'plan']);
  assert.equal(r.zuege[1].ab.zeit, '08:13');
});

test('Fällt der Fahrplandienst aus, bleibt der gemerkte Plan stehen', async () => {
  vergiss();
  const d = { ...dienst(), abfahrten: async () => { throw new Fahrplanfehler('Der Fahrplandienst antwortet nicht.'); } };
  const r = await reisetag(REISE, { jetzt: um('06:20'), dienst: d });
  assert.match(r.fehler, /antwortet nicht/);
  assert.ok(r.zuege.every((z) => z.zustand === 'fehler'));
  assert.match(r.naechstes.titel, /aussteigen in Basel SBB/);
});

test('Nach der Ankunft: fertig, und bei grosser Verspätung ein Hinweis auf Geld zurück', async () => {
  vergiss();
  const r = await reisetag(REISE, { jetzt: um('15:50'), dienst: dienst({ IC61: {}, 'ICE 104': {}, 'EST 9438': { an: 125 } }) });
  assert.equal(r.phase, 'vorbei');
  assert.equal(r.naechstes.art, 'fertig');
  assert.equal(r.entschaedigung.length, 1);
  assert.match(r.entschaedigung[0], /2 Std\. 5 Min\. zu spät.*50 Prozent/);
});

test('Wiederholte Abfragen brauchen nur noch den Lauf des Zuges', async () => {
  vergiss();
  const d = dienst({ IC61: {}, 'ICE 104': {}, 'EST 9438': {} });
  await reisetag(REISE, { jetzt: um('06:20'), dienst: d });
  await reisetag(REISE, { jetzt: um('06:21'), dienst: d });
  assert.deepEqual([d.zaehler.abfahrten, d.zaehler.zuglauf], [3, 6]);
});

test('Gleicher Zug, anderer Name', () => {
  assert.ok(gleicherZug({ zug: 'ICE 72' }, { displayName: 'ICE72' }));
  assert.ok(gleicherZug({ zug: 'TGV 9261' }, { displayName: '9261', tripShortName: '9261' }));
  assert.ok(!gleicherZug({ zug: 'RE8' }, { displayName: 'RB8' }), 'kurze Nummern sind Linien');
  assert.ok(!gleicherZug({ zug: 'ICE 72' }, { displayName: 'ICE 172' }));
});

test('Nötige Zeit am Reisetag ohne die Reserve für getrennte Tickets', () => {
  assert.deepEqual(noetig({ bedarf: { min: 30, gut: 60 }, getrennt: true, zugbindung: true }), { gut: 8, weg: 4 });
  assert.deepEqual(noetig({ nachOrt: 'Y', bedarf: { min: 45, gut: 75 }, getrennt: true, zugbindung: true, quellen: [] }), { gut: 23, weg: 17 });
  assert.deepEqual(noetig({ nachOrt: 'Y', bedarf: { min: 60, gut: 90 }, getrennt: true, zugbindung: true, quellen: [{}] }), { gut: 60, weg: 45 });
  assert.deepEqual(noetig({ hafen: true, bedarf: { min: 65, gut: 125 } }), { gut: 65, weg: 65 });
});

test('Geplante Zeit bei geschätztem Fahrplan, auch über die Zeitumstellung', () => {
  const p = geplant({ iso: '2027-01-20T06:04:00Z', datum: '2027-01-20', zeit: '07:04' });
  assert.equal(new Date(p.ms).toISOString(), '2027-01-20T06:04:00.000Z');
  const sommer = geplant({ iso: '2027-01-20T06:04:00Z', datum: '2027-06-16', zeit: '07:04' });
  assert.equal(new Date(sommer.ms).toISOString(), '2027-06-16T05:04:00.000Z');
  const helsinki = geplant({ iso: '2027-01-20T22:30:00Z', datum: '2027-01-21', zeit: '00:30' });
  assert.equal(new Date(helsinki.ms).toISOString(), '2027-01-20T22:30:00.000Z');
});

test('Ticketregeln: durchgehend, Kulanz, verfallen, frei und Schiff', () => {
  const v = structuredClone(REISE.verbindung);
  const setze = (kaeufe, zuege, umstiege) => ({ ...v, kaeufe: kaeufe.map((k, i) => ({ ...v.kaeufe[0], nr: i + 1, frei: false, preisart: 'dynamisch', ...k })), zuege: v.zuege.map((z, i) => ({ ...z, ...zuege[i] })), umstiege: v.umstiege.map((u, i) => ({ ...u, ...umstiege[i] })) });
  const einTicket = setze([{ shop: { id: 'db', name: 'DB' } }], [{ kauf: 1 }, { kauf: 1 }, { kauf: 1 }], [{ getrennt: false }, { getrennt: false }]);
  const eins = ticketregel(einTicket, 1);
  assert.equal(eins.stufe, 'gut');
  assert.match(eins.punkte.join(' '), /100 Minuten/);
  assert.match(eins.punkte.join(' '), /20 Minuten später/);
  const zwei = setze([{}, {}], [{ kauf: 1 }, { kauf: 1 }, { kauf: 2 }], [{ getrennt: false }, { getrennt: true, zugbindung: true }]);
  const kulanz = ticketregel(zwei, 2);
  assert.equal(kulanz.stufe, 'kulanz');
  assert.match(kulanz.punkte[0], /im ICE 104 bestätigen/);
  assert.match(kulanz.punkte.join(' '), /gleichen Bahn nehmen, also von Eurostar/);
  zwei.zuege[1].betreiber = 'FlixTrain';
  assert.equal(ticketregel(zwei, 2).stufe, 'heikel');
  zwei.kaeufe[1].preisart = 'fest';
  assert.match(ticketregel(zwei, 2).titel, /gilt weiter/);
  zwei.kaeufe[1].frei = true;
  assert.match(ticketregel(zwei, 2).punkte[0], /GA/);
  zwei.zuege[2].faehre = true;
  assert.match(ticketregel(zwei, 2).titel, /Reederei/);
});

test('Plan B: nächste Züge ab dem Umsteigeort, ohne den verpassten', async () => {
  vergiss();
  const it = (...legs) => ({ startTime: legs[0].startTime, endTime: legs.at(-1).endTime, legs });
  const ICE2 = zug('ICE 106', 'DB Fernverkehr AG', 'Basel SBB', T('08:13'), 'Köln Hbf', T('12:05'));
  const EST2 = zug('EST 9448', 'Eurostar', 'Köln Hbf', T('13:43'), 'Bruxelles-Midi', T('15:32'));
  const EST1 = zug('EST 9444', 'Eurostar', 'Köln Hbf', T('12:43'), 'Bruxelles-Midi', T('14:32'));
  const verspaetet = { ...zug('ICE 200', 'DB Fernverkehr AG', 'Basel SBB', T('07:05'), 'Köln Hbf', T('11:00')), startTime: T('07:40'), endTime: T('11:35') };
  const d = dienst({ IC61: { an: 20 }, 'ICE 104': {}, 'EST 9438': {} }, [it(ICE, EST), it(ICE2, EST2), it(verspaetet, EST1)]);
  const r = await planB(REISE, 1, { jetzt: um('06:30'), dienst: d });
  assert.equal(d.zaehler.suche[0].zeit.toISOString(), '2027-01-20T07:25:00.000Z', 'ab der echten Ankunft in Basel');
  assert.equal(r.ab.ort, 'Basel SBB');
  assert.ok(r.varianten.length >= 1);
  assert.ok(r.varianten.every((w) => !w.verbindung.zuege.some((z) => z.zug === 'ICE 104')), 'der verpasste Zug fehlt');
  assert.equal(r.varianten[0].ab.zeit, '08:40', 'der verspätete Zug ist noch zu erreichen');
  assert.equal(r.varianten[0].planAb, '08:05');
  assert.equal(r.varianten[0].spaeter, 60);
  assert.equal(r.varianten[0].gleicheBahn, true);
  assert.equal(r.varianten[0].frage.von.name, 'Basel SBB');
  assert.equal(r.varianten[0].frage.nach.name, 'Brüssel');
});

test('Plan B ohne Treffer sucht länger und sagt es dann', async () => {
  vergiss();
  const d = dienst({}, []);
  const r = await planB(REISE, 2, { jetzt: Date.parse('2027-01-10T08:00:00Z'), dienst: d });
  assert.deepEqual(d.zaehler.suche.map((f) => Boolean(f.weit)), [false, true]);
  assert.equal(d.zaehler.suche[0].zeit.toISOString(), '2027-01-20T11:44:00.000Z', 'im Voraus gilt der Fahrplan');
  assert.match(r.hinweis, /keine Verbindung mehr/);
  await assert.rejects(planB(REISE, 7, { dienst: d }), /gibt es in der Reise nicht/);
});
