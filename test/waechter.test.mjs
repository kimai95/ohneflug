import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analysieren } from '../src/empfehlung.mjs';
import { rundgang, naechsterBlick, verkaufstage } from '../src/waechter.mjs';
import { vergissLaeufe } from '../src/unterwegs.mjs';
import { Fahrplanfehler } from '../src/fahrplan.mjs';
import { melderMit } from '../src/melder.mjs';

const ORTE = { Bern: [46.949, 7.437, 'Europe/Zurich'], 'Basel SBB': [47.547, 7.59, 'Europe/Zurich'], 'Köln Hbf': [50.943, 6.959, 'Europe/Berlin'] };
const T = (zeit, tag = '20') => `2027-01-${tag}T${zeit}:00Z`;
const um = (zeit, tag) => Date.parse(T(zeit, tag));
const ort = (n) => ({ name: n, lat: ORTE[n][0], lon: ORTE[n][1], tz: ORTE[n][2] });
const zug = (displayName, agencyName, von, ab, nach, an, gleis) => ({ mode: 'HIGHSPEED_RAIL', displayName, agencyName, from: { ...ort(von), scheduledTrack: gleis }, to: ort(nach), startTime: ab, scheduledStartTime: ab, endTime: an, scheduledEndTime: an, headsign: nach, intermediateStops: [] });
const IC = zug('IC 961', 'Schweizerische Bundesbahnen SBB', 'Bern', T('06:04'), 'Basel SBB', T('07:01'), '4');
const ICE = zug('ICE 104', 'DB Fernverkehr AG', 'Basel SBB', T('07:13'), 'Köln Hbf', T('11:05'), '7');
const SPAETER = zug('ICE 106', 'DB Fernverkehr AG', 'Basel SBB', T('08:13'), 'Köln Hbf', T('12:05'), '7');
const REISE = {
  id: 'a'.repeat(16), gemerktAm: '2026-12-01', verbindung: analysieren({ legs: [IC, ICE] }, { heute: '2027-01-02', versatzTage: 0, vonStadt: true, nachStadt: true }),
  frage: { von: { name: 'Bern', art: 'stadt', lat: 46.949, lon: 7.437, tz: 'Europe/Zurich' }, nach: { name: 'Köln', art: 'stadt', lat: 50.943, lon: 6.959, tz: 'Europe/Berlin', land: 'DE' }, datum: '2027-01-20', zeit: '07:00', reisende: { ohne: 1, halbtax: 0, ga: 0 } },
};
const plus = (iso, min) => new Date(Date.parse(iso) + min * 60e3).toISOString();

/** lage wird zwischen den Rundgängen geändert. Zähler: Abfragen beim Fahrplandienst. */
function stelle(reise = REISE) {
  vergissLaeufe();
  const s = { lage: { 'IC 961': {}, 'ICE 104': {} }, abfragen: 0, kaputt: false, ankommt: true, meldungen: [], gemerkt: {} };
  const alle = [IC, ICE];
  const dienst = {
    abfahrten: async ({ lat }) => { s.abfragen += 1; if (s.kaputt) throw new Fahrplanfehler('ausgelastet'); return alle.filter((l) => Math.abs(l.from.lat - lat) < 0.01).map((l) => ({ displayName: l.displayName, agencyName: l.agencyName, tripId: l.displayName, realTime: true, place: { scheduledDeparture: l.startTime } })); },
    zuglauf: async (id) => { s.abfragen += 1; if (s.kaputt) throw new Fahrplanfehler('ausgelastet'); const l = alle.find((x) => x.displayName === id); const x = s.lage[id]; return { realTime: true, cancelled: Boolean(x.aus), from: { ...l.from, departure: plus(l.startTime, x.ab ?? 0), scheduledDeparture: l.startTime, track: x.gleis ?? l.from.scheduledTrack }, intermediateStops: [], to: { ...l.to, arrival: plus(l.endTime, x.an ?? x.ab ?? 0), scheduledArrival: l.endTime } }; },
    suche: async () => [{ startTime: SPAETER.startTime, legs: [SPAETER] }],
  };
  s.geh = async (jetzt) => {
    s.meldungen = [];
    s.wieder = await rundgang([reise], { jetzt, dienst, stand: (id) => s.gemerkt[id], setzeStand: (id, x) => { s.gemerkt[id] = structuredClone(x); }, sende: async (m) => { s.meldungen.push(m); return s.ankommt; } });
    return s.meldungen.map((m) => m.titel);
  };
  return s;
}

test('Alles nach Plan: keine Meldung, und tagsüber selten ein Blick', async () => {
  const s = stelle();
  assert.deepEqual(await s.geh(um('08:00', '10')), []);
  assert.equal(s.abfragen, 0);
  assert.equal(s.wieder, um('06:04', '19')); // einen Tag vorher geht es los
  assert.deepEqual(await s.geh(um('05:50')), []);
  assert.equal(s.wieder, um('05:55'));
});

test('Verspätung: einmal melden, wieder bei grosser Änderung, dann Entwarnung', async () => {
  const s = stelle();
  s.lage['IC 961'] = { ab: 6, an: 0 };
  assert.deepEqual(await s.geh(um('05:20')), ['IC 961 hat 6 Minuten Verspätung']);
  assert.match(s.meldungen[0].text, /^Abfahrt ab Bern um 07:10 statt 07:04, Gleis 4\./);
  assert.equal(s.meldungen[0].weg, `/?reise=${REISE.id}`);
  s.lage['IC 961'] = { ab: 9, an: 0 };
  assert.deepEqual(await s.geh(um('05:25')), []); // drei Minuten mehr sind keine Neuigkeit
  s.lage['IC 961'] = { ab: 0 };
  assert.deepEqual(await s.geh(um('05:30')), ['IC 961 fährt wieder pünktlich']);
  assert.deepEqual(await s.geh(um('05:35')), []);
});

test('Anschluss: knapp, verpasst mit Plan B, dann klappt er wieder', async () => {
  const s = stelle();
  s.lage['IC 961'] = { ab: 0, an: 6 };
  assert.deepEqual(await s.geh(um('06:10')), ['Anschluss in Basel SBB wird knapp']);
  s.lage['IC 961'] = { ab: 0, an: 15 };
  assert.deepEqual(await s.geh(um('06:20')), ['Anschluss in Basel SBB klappt nicht']);
  assert.match(s.meldungen[0].text, /um 08:16 an, aber ICE 104 fährt schon um 08:13\. Plan B: ICE 106, 09:13 – 13:05, 1 Std\. später am Ziel\./);
  assert.deepEqual(await s.geh(um('06:25')), []);
  s.lage['IC 961'] = { ab: 0, an: 7 }; // fünf Minuten: noch zu nah an der Grenze
  assert.deepEqual(await s.geh(um('06:30')), []);
  s.lage['IC 961'] = { ab: 0, an: 0 };
  assert.deepEqual(await s.geh(um('06:35')), ['Anschluss in Basel SBB klappt wieder']);
});

test('Ausfall: schon am Vortag gemeldet, ohne doppelte Meldung zum Anschluss', async () => {
  const s = stelle();
  s.lage['ICE 104'] = { aus: true };
  assert.deepEqual(await s.geh(um('15:00', '19')), ['ICE 104 fällt aus']);
  assert.match(s.meldungen[0].text, /Geplant war 08:13 ab Basel SBB\. Plan B: ICE 106/);
  assert.deepEqual(await s.geh(um('16:00', '19')), []);
  s.lage['ICE 104'] = {};
  assert.deepEqual(await s.geh(um('17:00', '19')), ['ICE 104 fährt doch']);
});

test('Neues Gleis und Verspätung zusammen ergeben eine einzige Meldung', async () => {
  const s = stelle();
  s.lage['ICE 104'] = { ab: 20, gleis: '9' };
  assert.deepEqual(await s.geh(um('07:02')), ['ICE 104 hat 20 Minuten Verspätung']);
  assert.match(s.meldungen[0].text, /08:33 statt 08:13, Gleis 9\.\nICE 104 fährt neu ab Gleis 9\./);
});

test('Nach der Ankunft: Hinweis auf Geld zurück, genau einmal', async () => {
  const s = stelle();
  s.lage['ICE 104'] = { ab: 0, an: 75 };
  assert.deepEqual(await s.geh(um('12:00')), []);
  assert.deepEqual(await s.geh(um('12:25')), ['Du kannst Geld zurückverlangen']);
  assert.match(s.meldungen[0].text, /Du bist 1 Std\. 15 Min\. zu spät angekommen\. In der EU kannst du dafür meist 25 Prozent/);
  assert.deepEqual(await s.geh(um('12:35')), []);
  await s.geh(um('17:00'));
  assert.equal(s.wieder, Infinity);
});

test('Kommt eine Meldung nicht an, versucht es der Wächter nochmals', async () => {
  const s = stelle();
  s.lage['IC 961'] = { ab: 12 }; s.ankommt = false;
  assert.equal((await s.geh(um('05:30'))).length, 1);
  assert.equal(s.wieder, um('05:35'));
  s.ankommt = true;
  assert.equal((await s.geh(um('05:35'))).length, 1);
  assert.equal((await s.geh(um('05:40'))).length, 0);
});

test('Fahrplandienst gestört: still bleiben und später nochmals schauen', async () => {
  const s = stelle(); s.kaputt = true;
  assert.deepEqual(await s.geh(um('05:30')), []);
  assert.equal(s.wieder, um('05:35'));
});

test('Nachts ruht der Wächter, ausser es steht bald etwas an oder ein Zug ist stark verspätet', () => {
  const halt = [um('06:04'), um('11:05')];
  assert.equal(naechsterBlick(halt, um('21:30', '19')), um('03:04')); // drei Stunden vor der Abfahrt
  assert.equal(naechsterBlick([um('12:00')], um('22:00', '19')), um('05:00')); // sonst um sechs Uhr
  assert.equal(naechsterBlick(halt, um('12:00', '19')), um('13:00', '19'));
  assert.equal(naechsterBlick(halt, um('04:00')), um('04:10'));
  assert.equal(naechsterBlick(halt, um('05:30')), um('05:35'));
});

test('Stark verspätete Abfahrt: Der Wächter bleibt dran, auch wenn die geplante Zeit vorbei ist', async () => {
  const s = stelle();
  s.lage['IC 961'] = { ab: 180 }; s.lage['ICE 104'] = { ab: 180 };
  await s.geh(um('08:20'));
  assert.equal(s.wieder, um('08:25'));
});

test('Wer die Merkliste ändert, löst keine zusätzlichen Abfragen aus', async () => {
  const s = stelle();
  await s.geh(um('05:50')); const vorher = s.abfragen;
  await s.geh(um('05:51'));
  assert.equal(s.abfragen, vorher);
  assert.equal(s.wieder, um('05:55'));
});

const verkaeuflich = (termine, mehr = {}) => ({ ...REISE, ...mehr, verbindung: { ...REISE.verbindung, geschaetzt: false, kaeufe: REISE.verbindung.kaeufe.map((k, i) => ({ ...k, frei: false, preisart: 'dynamisch', verkauf: { stufe: 'zu', termine: i ? {} : termine } })) } });

test('Verkaufsstart: um neun Uhr am Tag selbst, einmal je Termin', async () => {
  const s = stelle(verkaeuflich({ fruehestens: '2026-12-20', sicher: '2027-01-05' }));
  assert.deepEqual(await s.geh(Date.parse('2026-12-19T20:00:00Z')), []);
  assert.equal(s.wieder, Date.parse('2026-12-20T08:00:00Z'));
  assert.deepEqual(await s.geh(s.wieder), ['Verkaufsstart: Bern – Köln']);
  assert.match(s.meldungen[0].text, /könnte ab heute im Verkauf sein.*\nReise am 20\.1\.2027\./);
  assert.equal(s.meldungen[0].weg, `/?gemerkt=${REISE.id}`);
  assert.equal(s.wieder, Date.parse('2027-01-05T08:00:00Z'));
  assert.deepEqual(await s.geh(Date.parse('2027-01-05T10:00:00Z')), ['Verkaufsstart: Bern – Köln']);
  assert.match(s.meldungen[0].text, /sollte ab heute/);
  assert.deepEqual(await s.geh(Date.parse('2027-01-05T11:00:00Z')), []);
});

test('Verkaufsstart: nichts zu Tickets, die beim Merken schon im Verkauf waren, und nicht mitten in der Nacht', async () => {
  assert.deepEqual(verkaufstage(verkaeuflich({ fruehestens: '2026-11-01', sicher: '2026-12-01' })), []);
  const s = stelle(verkaeuflich({ sicher: '2026-12-20' }));
  assert.deepEqual(await s.geh(Date.parse('2026-12-20T21:30:00Z')), []);
  assert.equal(s.wieder, Date.parse('2026-12-21T08:00:00Z'));
  assert.deepEqual(await s.geh(s.wieder), ['Verkaufsstart: Bern – Köln']);
  assert.match(s.meldungen[0].text, /seit 20\.12\.2026/);
});

test('Stumme Reisen melden nichts, ohne Gerät läuft kein Wächter', async () => {
  const s = stelle({ ...REISE, stumm: true }); s.lage['IC 961'] = { ab: 30 };
  assert.deepEqual(await s.geh(um('05:30')), []);
  assert.equal(s.wieder, Infinity);
  assert.equal(await melderMit({ abos: () => [], paar: () => null }, { reisen: () => [REISE] }).laufe({ jetzt: um('05:30') }), null);
});
