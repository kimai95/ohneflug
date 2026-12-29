import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'zugsuche-merk-'));
const datei = path.join(ordner, 'gemerkt.json');
process.env.ZUGSUCHE_MERKLISTE = datei; // nie die echte Liste anfassen
const { merklisteMit, reisestand, kennung } = await import('../src/merkliste.mjs');
const { merklisteAufPlatte } = await import('../src/platte.mjs');
const { alle: merkliste, merke, vergiss, kalendereintrag } = merklisteMit(merklisteAufPlatte(datei));
const { suche, Eingabefehler } = await import('../src/suche.mjs');
const { staedteZu } = await import('../src/orte.mjs');
const { ortszeitNachUtc } = await import('../src/zeit.mjs');
const { server } = await import('../server.mjs');
after(() => { server.close(); fs.rmSync(ordner, { recursive: true, force: true }); });

// Das Muster ist vom 20.1.2027. Für andere Reisetage alle Zeiten um ganze Tage verschieben.
const roh = fs.readFileSync(new URL('./muster-zuerich-stockholm.json', import.meta.url), 'utf8');
const musterAm = (datum) => {
  const mittag = (tag) => +ortszeitNachUtc(tag, '12:00', 'Europe/Zurich'); // auch im Sommer die gleiche Ortszeit
  const plus = mittag(datum) - mittag('2027-01-20');
  return JSON.parse(roh.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z/g, (t) => new Date(Date.parse(t) + plus).toISOString().replace('.000Z', 'Z')));
};
/** Antwortet wie der Fahrplandienst: für den gefragten Tag, auch wenn das eine frühere Woche ist. */
const amGefragten = async (f) => musterAm(f.zeit.toISOString().slice(0, 10));
const [von, nach] = ['Zürich', 'Stockholm'].map((n) => staedteZu(n)[0]);
const HEUTE = '2026-12-26';
const reisende = { ohne: 2, halbtax: 0, ga: 0 };
/** Reise weit voraus: Der Verkauf ist beim Merken noch zu. */
const angaben = async (datum = '2027-09-08', heute = HEUTE) => {
  const r = await suche({ von, nach, datum, reisende }, { jetzt: new Date(`${heute}T10:00:00Z`), hole: amGefragten, teil: async () => [] });
  return { verbindung: { ...r.verbindungen[0], geschaetzt: r.geschaetzt }, frage: { von, nach, datum, zeit: '07:00', reisende, rueckfahrt: { richtung: 'hin', datum: '2027-09-20' } } };
};

test('Merken: speichern, wiederfinden, doppelt merken, entfernen', async () => {
  const a = await angaben();
  const [g, ...rest] = merke(a, HEUTE);
  assert.equal(rest.length, 0);
  assert.equal(g.id, kennung(a.verbindung, reisende));
  assert.equal(g.gemerktAm, HEUTE);
  assert.equal(g.frage.rueckfahrt, undefined);
  assert.equal(merke(a, HEUTE).length, 1); // gleiche Reise nur einmal
  assert.equal(merke({ ...a, frage: { ...a.frage, reisende: { ohne: 1 } } }, HEUTE).length, 2); // andere Personenzahl
  assert.equal(vergiss('gibtsnicht', HEUTE).length, 2);
  assert.equal(vergiss(g.id, HEUTE).length, 1);
  for (const e of merkliste(HEUTE)) vergiss(e.id, HEUTE);
  assert.deepEqual(JSON.parse(fs.readFileSync(datei, 'utf8')), []);
});

test('Verkaufsstand: läuft mit dem Datum mit und stimmt mit einer neuen Suche überein', async () => {
  const a = await angaben();
  const { id } = merke(a, HEUTE)[0];
  const am = (tag) => merkliste(tag).find((e) => e.id === id);
  const start = am(HEUTE).stand;
  assert.equal(start.stufe, 'zu');
  assert.match(start.text, /Verkaufsstart etwa am \d+\.\d+\.2027, in \d+ Tagen/);
  const datum = '2027-09-08';
  // An jedem Tag muss die gemerkte Reise das Gleiche sagen wie eine frische Suche
  for (const tag of ['2027-01-15', '2027-03-20', '2027-05-01', '2027-06-20', '2027-07-20', '2027-09-01']) {
    const r = await suche({ von, nach, datum, reisende }, { jetzt: new Date(`${tag}T10:00:00Z`), hole: amGefragten, teil: async () => [] });
    const neu = r.verbindungen.find((v) => kennung(v, reisende) === id);
    assert.deepEqual(am(tag).verbindung.kaeufe.map((k) => k.verkauf.stufe), neu.kaeufe.map((k) => k.verkauf.stufe), tag);
    assert.equal(am(tag).verbindung.plan, neu.plan, tag);
  }
  assert.equal(am('2027-09-01').stand.termin, null);
  assert.equal(am('2027-09-09').stand.stufe, 'vorbei');
  vergiss(id, HEUTE);
});

test('Verkaufsstand in Worten', () => {
  const v = (...k) => ({ ab: { datum: '2027-06-01' }, kaeufe: k.map(([preisart, stufe, ab = null, frei = false], i) => ({ nr: i + 1, preisart, frei, verkauf: { stufe, ab } })) });
  const text = (...k) => reisestand(v(...k), HEUTE).text;
  assert.match(text(['dynamisch', 'zu', '2026-12-27'], ['fest', 'offen']), /27\.12\.2026, morgen\./);
  assert.match(text(['dynamisch', 'zu', '2027-01-05'], ['dynamisch', 'zu', '2027-02-04'], ['unbekannt', 'unbekannt']), /4\.2\.2027, in 40 Tagen\. Bei Ticket 3 ist der Verkaufsbeginn nicht geprüft/);
  assert.match(text(['dynamisch', 'vielleicht', '2027-02-04']), /Vielleicht schon.*4\.2\.2027/);
  assert.match(text(['fest', 'offen']), /Preise sind fest/);
  assert.match(text(['sparfest', 'offen', null, true]), /GA/);
  assert.match(text(['unbekannt', 'unbekannt']), /nicht geprüft/);
  assert.match(text(['dynamisch', 'offen', HEUTE]), /Sollte im Verkauf sein/);
});

test('Kalendereintrag: gültiges Format, Termin und Tickets, kein Eintrag nach Verkaufsstart', async () => {
  const [g] = merke(await angaben(), HEUTE);
  const { name, inhalt } = kalendereintrag(g.id, HEUTE, new Date('2026-12-26T10:00:00Z'));
  assert.equal(name, 'Verkaufsstart Zürich – Stockholm.ics');
  assert.ok(inhalt.endsWith('END:VCALENDAR\r\n'));
  const zeilen = inhalt.split('\r\n');
  assert.ok(zeilen.every((z) => Buffer.byteLength(z) <= 75 && !/[\r\n]/.test(z)));
  const ganz = inhalt.replaceAll('\r\n ', '');
  assert.match(ganz, new RegExp(`DTSTART;VALUE=DATE:${g.stand.termin.replaceAll('-', '')}\r\n`));
  assert.match(ganz, /DTSTAMP:20261226T100000Z/);
  assert.match(ganz, /SUMMARY:Zugtickets kaufen: Zürich – Stockholm\r\n/);
  assert.match(ganz, /TRIGGER:PT9H/);
  assert.match(ganz, /Ticket 1: .*2 Personen\\nhttps:/);
  assert.equal(ganz.match(/BEGIN:/g).length, ganz.match(/END:/g).length);
  assert.equal(kalendereintrag(g.id, '2027-09-01'), null);
  assert.equal(kalendereintrag('0000000000000000', HEUTE), null);
  vergiss(g.id, HEUTE);
});

test('Merken: Unpassendes wird abgelehnt, eine beschädigte Datei bleibt liegen', async () => {
  const a = await angaben();
  const boese = structuredClone(a);
  boese.verbindung.kaeufe[0].link = { url: 'javascript:alert(1)' };
  for (const falsch of [undefined, {}, { verbindung: a.verbindung }, boese]) assert.throws(() => merke(falsch, HEUTE), Eingabefehler);
  assert.deepEqual(merkliste(HEUTE), []);
  fs.writeFileSync(datei, '[{"id":');
  assert.throws(() => merkliste(HEUTE), /beschädigt/);
  assert.throws(() => merke(a, HEUTE), /beschädigt/);
  assert.equal(fs.readFileSync(datei, 'utf8'), '[{"id":');
  fs.rmSync(datei);
});

test('Server: merken, Kalender laden, entfernen, fremde Seiten abweisen', async () => {
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const { port } = server.address();
  // http statt fetch, weil fetch die Kopfzeilen Host und Sec-Fetch-Site nicht setzen lässt
  const ruf = (method, pfad, { koerper, ...headers } = {}) => new Promise((gut, schlecht) => {
    const q = http.request({ port, host: '127.0.0.1', method, path: pfad, headers }, (res) => { let t = ''; res.setEncoding('utf8'); res.on('data', (s) => { t += s; }); res.on('end', () => gut({ status: res.statusCode, kopf: res.headers, text: t })); });
    q.on('error', schlecht); q.end(koerper);
  });
  const jsonKopf = { 'content-type': 'application/json' };
  // Der Server rechnet mit dem echten Datum. Darum ein Mittwoch in rund elf Monaten, da ist der Verkauf immer zu
  const heute = new Date().toISOString().slice(0, 10);
  const inWochen = Math.ceil((Date.parse(heute) - Date.parse('2027-01-20')) / (7 * 86400e3)) + 47;
  const koerper = JSON.stringify(await angaben(new Date(Date.parse('2027-01-20') + inWochen * 7 * 86400e3).toISOString().slice(0, 10), heute));
  assert.equal((await ruf('POST', '/api/gemerkt', { ...jsonKopf, 'sec-fetch-site': 'cross-site', koerper })).status, 403);
  assert.equal((await ruf('GET', '/api/gemerkt', { host: 'boese.example' })).status, 403);
  assert.equal((await ruf('POST', '/api/gemerkt', { 'content-type': 'text/plain', koerper })).status, 415);
  assert.equal((await ruf('POST', '/api/gemerkt', { ...jsonKopf, origin: 'https://boese.example', koerper })).status, 403);
  assert.equal((await ruf('POST', '/api/suche', { ...jsonKopf, 'sec-fetch-site': 'cross-site', koerper: '{}' })).status, 403);
  assert.match((await ruf('GET', '/')).text, /<h1>Ohne Flug</);
  assert.equal((await ruf('GET', '/server.mjs')).status, 404);
  assert.equal((await ruf('POST', '/api/gemerkt', { ...jsonKopf, koerper: '{}' })).status, 400);
  const [g] = JSON.parse((await ruf('POST', '/api/gemerkt', { ...jsonKopf, 'sec-fetch-site': 'same-origin', koerper })).text);
  assert.equal(JSON.parse((await ruf('GET', '/api/gemerkt')).text).length, 1);
  const ics = await ruf('GET', `/api/gemerkt/${g.id}.ics`);
  assert.equal(ics.status, 200);
  assert.match(ics.kopf['content-type'], /text\/calendar/);
  assert.match(ics.text, /^BEGIN:VCALENDAR/);
  assert.equal((await ruf('GET', '/api/gemerkt/../../package.json')).status, 404);
  assert.deepEqual(JSON.parse((await ruf('DELETE', `/api/gemerkt/${g.id}`)).text), []);
});
