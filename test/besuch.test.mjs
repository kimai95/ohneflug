// Suche ohne Zugang: Der Dienst speichert nichts zur Person, die Reisen kommen aus dem Browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { antworte } from '../src/anwendung.mjs';
import { Andrang, starte, verwirf } from '../src/auftrag.mjs';
import { richteEin, zugangInDatenbank } from '../src/datenbank.mjs';
import { analysieren } from '../src/empfehlung.mjs';
import { kontaktAus, mitKontakt } from '../src/kontakt.mjs';
import { kennung, merklisteAus, merklisteMit } from '../src/merkliste.mjs';
import { staedteZu } from '../src/orte.mjs';
import { ortszeit } from '../src/zeit.mjs';
import { FRIST, zugangMit } from '../src/zugang.mjs';
import { imBrowser, zieheUm } from '../web/ablage.js';

const [von, nach] = ['Zürich', 'Barcelona'].map((n) => staedteZu(n)[0]);
const muster = JSON.parse(fs.readFileSync(new URL('./muster-zuerich-barcelona.json', import.meta.url)));
const heute = ortszeit(new Date().toISOString(), 'Europe/Zurich').datum;
const reisende = { ohne: 2, halbtax: 0, ga: 0 };
const reise = (n) => {
  const v = analysieren(muster[n], { heute, versatzTage: 0, vonStadt: true, nachStadt: true });
  return { verbindung: v, frage: { von, nach, datum: v.ab.datum, zeit: '07:00', reisende } };
};
const basis = 'https://ohne.example.org';
const ruf = async (methode, weg, inhalt, kopf = {}) => {
  const r = await antworte(new Request(basis + weg, { method: methode, headers: { 'content-type': 'application/json', ...kopf }, body: inhalt && (typeof inhalt === 'string' ? inhalt : JSON.stringify(inhalt)) }), { besuch: '192.0.2.1' });
  const text = await r.text();
  return { status: r.status, kopf: r.headers, text, daten: r.headers.get('content-type').includes('json') ? JSON.parse(text) : null };
};

test('Besuch: Gemerktes, Meldungen und Reisetag beim Dienst sind zu', async () => {
  for (const [m, w, i] of [['GET', '/api/gemerkt'], ['POST', '/api/gemerkt', reise(0)], ['DELETE', '/api/gemerkt/0123456789abcdef'], ['PUT', '/api/gemerkt/0123456789abcdef', {}], ['GET', '/api/gemerkt/0123456789abcdef.ics'],
    ['GET', '/api/meldungen'], ['POST', '/api/meldungen', {}], ['POST', '/api/meldungen/probe', {}], ['GET', '/api/unterwegs/0123456789abcdef'], ['GET', '/api/gibtesnicht']]) {
    assert.equal((await ruf(m, w, i)).status, 401, `${m} ${w}`);
  }
  assert.equal((await ruf('GET', '/api/orte?q=Barcel')).daten[0].name, 'Barcelona');
  assert.equal((await ruf('POST', '/api/geraet/reisen', { eintraege: [] }, { origin: 'https://boese.example' })).status, 403);
});

test('Besuch: Reisen vom Gerät bekommen den Stand von heute, Unlesbares fällt weg', async () => {
  const [a, b] = [reise(0), reise(1)];
  const erste = await ruf('POST', '/api/geraet/reisen', { eintraege: [], neu: a });
  assert.equal(erste.status, 200, erste.text);
  assert.equal(erste.daten[0].id, kennung(a.verbindung, reisende));
  assert.ok(erste.daten[0].stand.text);
  const { stand, ...gespeichert } = erste.daten[0];
  const beide = await ruf('POST', '/api/geraet/reisen', { eintraege: [gespeichert, null, { verbindung: 'x' }, { ...a, verbindung: { ...a.verbindung, zuege: Array(500).fill(a.verbindung.zuege[0]) } }], neu: b });
  assert.equal(beide.daten.length, 2, beide.text.slice(0, 200));
  const { stand: _, ...wieder } = beide.daten.find((g) => g.id === gespeichert.id);
  assert.deepEqual(wieder, gespeichert); // hin und zurück ändert nichts
  for (const falsch of [{}, { eintraege: 'x' }, null, { eintraege: [], neu: { verbindung: {} } }]) assert.equal((await ruf('POST', '/api/geraet/reisen', falsch ?? 'null')).status, 400, JSON.stringify(falsch));
  assert.throws(() => merklisteAus({ eintraege: Array.from({ length: 30 }, (_, i) => ({ ...a, frage: { ...a.frage, reisende: { ohne: i + 3 } } })), neu: a }, heute), /30 Reisen/);
});

test('Besuch: Kalendereintrag und Reisetag mit der Reise aus der Anfrage', async () => {
  const spaet = JSON.parse(JSON.stringify(reise(0)).replaceAll('2027-', '2099-')); // immer weit voraus, egal wann der Test läuft
  const alsKalender = (eintrag) => ruf('POST', '/api/geraet/kalender', { eintrag });
  const zu = structuredClone(spaet);
  for (const k of zu.verbindung.kaeufe) k.verkauf = { stufe: 'zu', text: '', ab: '2099-01-01', termine: { fruehestens: '2099-01-01' } };
  zu.verbindung.ab.datum = '2099-06-01';
  const ics = await alsKalender(zu);
  assert.equal(ics.status, 200, ics.text);
  assert.match(ics.kopf.get('content-type'), /text\/calendar/);
  assert.match(ics.text, /DTSTART;VALUE=DATE:20990101/);
  for (const falsch of [{}, { eintrag: null }, { eintrag: 'x' }]) assert.equal((await ruf('POST', '/api/geraet/kalender', falsch)).status, 400, JSON.stringify(falsch));
  const tag = await ruf('POST', '/api/geraet/unterwegs', { eintrag: zu });
  assert.equal(tag.daten.phase, 'frueh', tag.text);
  assert.equal(tag.daten.zuege.length, zu.verbindung.zuege.length);
  assert.equal((await ruf('POST', '/api/geraet/unterwegs', { eintrag: zu, zug: 99 })).status, 400);
  assert.equal((await ruf('POST', '/api/geraet/unterwegs', {})).status, 400);
});

test('Besuch: Zu viele Suchen gleichzeitig warten, mit Zugang nicht', async () => {
  let auf; const zu = new Promise((r) => { auf = r; });
  const grenze = (wer) => ({ alle: 3, eine: 2, wer });
  const neu = (n, g) => starte('grenze', { n }, () => zu, g);
  const laufend = [neu(1, grenze('a')), neu(2, grenze('a'))];
  assert.throws(() => neu(3, grenze('a')), Andrang);
  assert.equal(neu(1, grenze('a')).id, laufend[0].id); // die gleiche Suche darf man nochmals abholen
  laufend.push(neu(3, grenze('b')));
  assert.throws(() => neu(4, grenze('c')), /laufen viele Suchen/);
  laufend.push(neu(4)); // ohne Grenze
  verwirf(laufend[1].id);
  verwirf(laufend[2].id);
  laufend.push(neu(5, grenze('a')));
  auf({});
  await Promise.all(laufend.map((a) => a.ende));
  neu(6, grenze('a'));
});

test('Ablage im Browser: merken, Preise, entfernen, volles oder gesperrtes Fach', async () => {
  const fach = new Map();
  const speicher = { getItem: (k) => fach.get(k) ?? null, setItem: (k, w) => { fach.set(k, w); }, removeItem: (k) => { fach.delete(k); } };
  const echt = globalThis.fetch; let anfragen = 0;
  globalThis.fetch = (weg, o) => { anfragen += 1; return antworte(new Request(basis + weg, o), { besuch: 'x' }); };
  try {
    const ablage = imBrowser(speicher);
    assert.deepEqual(await ablage.alle(), []);
    assert.equal(anfragen, 0); // ohne Reisen fragt die Seite nichts
    const [g] = await ablage.merke(reise(0));
    await ablage.merke(reise(1));
    await ablage.merke(reise(0)); // doppelt bleibt einfach
    assert.equal((await ablage.alle()).length, 2);
    assert.ok(!fach.get('zugsuche-reisen').includes('"stand":{'));
    const preise = { 1: { betrag: 152, waehrung: 'EUR', am: heute } };
    assert.deepEqual((await ablage.setzePreise(g.id, preise)).find((x) => x.id === g.id).preise, preise);
    assert.equal((await imBrowser(speicher).reisetag(g)).id, g.id);
    assert.deepEqual((await ablage.vergiss(g.id)).map((x) => x.id === g.id), [false]);
    await ablage.vergiss((await ablage.alle())[0].id);
    assert.equal(fach.size, 0);
    fach.set('zugsuche-reisen', '{kaputt');
    assert.deepEqual(await ablage.alle(), []);
    await assert.rejects(imBrowser({ ...speicher, setItem() { throw new Error('voll'); } }).merke(reise(0)), /speichert nichts/);
  } finally { globalThis.fetch = echt; }
});

test('Kontakt: nur vollständig, und kein Text wird zu HTML', () => {
  const env = { KONTAKT_NAME: 'Mara <b>Muster</b>', KONTAKT_ADRESSE: 'Beispielweg 1 | 3000 Bern', KONTAKT_MAIL: 'mara@example.org', QUELLCODE: 'https://code.example.org/mara/x' };
  for (const k of Object.keys(env)) assert.equal(kontaktAus({ ...env, [k]: '' }), null, k);
  for (const [k, w] of [['KONTAKT_ADRESSE', 'Bern'], ['KONTAKT_MAIL', 'mara'], ['QUELLCODE', 'http://x.example']]) assert.equal(kontaktAus({ ...env, [k]: w }), null, k);
  const seite = mitKontakt('<!--KONTAKT--> $& <!--QUELLCODE--> <!--QUELLCODE-->', kontaktAus(env));
  assert.match(seite, /Mara &#60;b&#62;Muster/);
  assert.match(seite, /Beispielweg 1<br>3000 Bern/);
  assert.equal(seite.match(/href="https:\/\/code\.example\.org\/mara\/x"/g).length, 2);
  assert.match(mitKontakt('<!--KONTAKT-->', null), /kein Kontakt/);
  const html = (datei) => fs.readFileSync(new URL(`../web/${datei}`, import.meta.url), 'utf8');
  for (const datei of ['kontakt.html', 'datenschutz.html']) assert.match(html(datei), /<!--KONTAKT-->/, datei);
  assert.match(html('kontakt.html'), /<!--QUELLCODE-->/); // der Quellcode ist öffentlich und bleibt auffindbar, aber nicht im Fuss
  assert.doesNotMatch(html('index.html'), /QUELLCODE/);
  assert.match(html('index.html'), /href="kontakt"/);
  assert.match(html('index.html'), /transitous\.org\/sources/); // die Quelle des Fahrplans muss sichtbar sein
});

test('Betreiber: eigene Sitzung für 30 Tage, getrennt von den Gästen', async () => {
  const db = new DatabaseSync(':memory:');
  const sql = { exec: (f, ...w) => { const z = db.prepare(f).all(...w); return { toArray: () => z }; } };
  richteEin(sql);
  const uhr = { jetzt: Date.parse('2027-01-01T08:00:00Z') };
  const z = zugangMit(zugangInDatenbank(sql), { jetzt: () => uhr.jetzt });
  const marke = await z.betreiber('anna@example.org');
  assert.deepEqual(await z.wer(marke), { rolle: 'betreiber', person: 'anna@example.org', name: '' });
  assert.deepEqual(z.personen(), []);
  uhr.jetzt += FRIST.betreiber - 1000;
  assert.equal((await z.wer(marke)).rolle, 'betreiber');
  uhr.jetzt += 2000;
  assert.equal(await z.wer(marke), null); // verlängert sich nicht
  const zweite = await z.betreiber('anna@example.org');
  await z.meldeAb(zweite);
  assert.equal(await z.wer(zweite), null);
  // Ein entfernter Gast kommt auch mit einer liegengebliebenen Sitzung nicht hinein
  const gast = await z.ohnePasskey(await z.ladeEin('Mara'));
  assert.equal((await z.wer(gast)).rolle, 'gast');
  sql.exec('DELETE FROM gast');
  assert.equal(await z.wer(gast), null);
});

/** Ein Dienst und ein Browser, beide nur im Speicher. liste: die Reisen im Konto */
function kontoWelt(t, { stoerung = () => null } = {}) {
  const drin = new Map(); const im = new Map();
  const liste = merklisteMit({ lies: () => [...drin.values()], setze: (e) => drin.set(e.id, e), entferne: (id) => drin.delete(id) }, { begrenzt: true });
  t.mock.method(globalThis, 'fetch', async (weg, init = {}) => {
    const kaputt = stoerung(weg, init); if (kaputt) throw kaputt;
    return antworte(new Request(basis + weg, init), { merkliste: liste, person: 'konto:x', besuch: '192.0.2.9' });
  });
  return { drin, liste, browser: { getItem: (k) => im.get(k) ?? null, setItem: (k, w) => im.set(k, w), removeItem: (k) => im.delete(k) }, im };
}

test('Konto: Reisen aus dem Browser ziehen um, mit Preis und Merktag', async (t) => {
  const w = kontoWelt(t);
  const hier = imBrowser(w.browser);
  const [a, b] = [reise(0), reise(1)];
  const nr = a.verbindung.kaeufe[0].nr;
  await hier.merke({ ...a, gemerktAm: '2026-12-01', preise: { [nr]: { betrag: 99, waehrung: 'CHF', am: '2026-12-01' } } }); await hier.merke(b);
  assert.deepEqual(await zieheUm(w.browser), { umgezogen: 2, geblieben: 0, grund: '' });
  assert.equal(w.im.size, 0);
  const da = w.drin.get(kennung(a.verbindung, reisende));
  assert.deepEqual([w.drin.size, da.gemerktAm, da.preise[nr].betrag], [2, '2026-12-01', 99]);
  // Ist die Reise schon im Konto, gilt ihr Preis dort
  await hier.merke({ ...a, preise: { [nr]: { betrag: 1, waehrung: 'CHF', am: '2026-12-02' } } });
  assert.equal((await zieheUm(w.browser)).umgezogen, 1);
  assert.equal(w.drin.get(da.id).preise[nr].betrag, 99);
  assert.deepEqual(await zieheUm(w.browser), { umgezogen: 0, geblieben: 0, grund: '' });
});

test('Konto: Was keinen Platz hat oder nicht ankommt, bleibt im Browser', async (t) => {
  let weg = false;
  const w = kontoWelt(t, { stoerung: (pfad, { method }) => (weg && pfad === '/api/gemerkt' && method === 'POST' ? new TypeError('weg') : null) });
  const hier = imBrowser(w.browser);
  await hier.merke(reise(0));
  weg = true;
  assert.deepEqual(await zieheUm(w.browser), { umgezogen: 0, geblieben: 1, grund: 'Die Verbindung ist abgebrochen.' });
  assert.equal((await hier.alle()).length, 1);
  weg = false;
  for (let i = 0; i < 30; i += 1) w.liste.merke({ ...reise(1), frage: { ...reise(1).frage, reisende: { ohne: i + 1 } } }, heute);
  const voll = await zieheUm(w.browser);
  assert.equal(voll.geblieben, 1);
  assert.match(voll.grund, /Mehr als 30 Reisen/);
  assert.equal((await hier.alle()).length, 1);
  w.liste.merke({ ...reise(1), frage: { ...reise(1).frage, reisende: { ohne: 1 } } }, heute); // eine schon gemerkte darf sich ändern
  assert.throws(() => w.liste.merke({ ...reise(0), verbindung: { ...reise(0).verbindung, ballast: 'x'.repeat(70000) } }, heute), /nicht merken/);
});

test('Konto: Meldungen und stummgeschaltete Reisen gibt es nur für Eingeladene', async (t) => {
  const { liste } = kontoWelt(t);
  const id = liste.merke(reise(0), heute)[0].id;
  for (const [m, weg, i] of [['GET', '/api/meldungen'], ['POST', '/api/meldungen', {}], ['POST', '/api/meldungen/probe', {}], ['PUT', `/api/gemerkt/${id}/meldungen`, { an: false }]]) {
    assert.equal((await fetch(weg, { method: m, headers: { 'content-type': 'application/json' }, body: i && JSON.stringify(i) })).status, 403, `${m} ${weg}`);
  }
  assert.equal((await (await fetch('/api/gemerkt')).json()).length, 1);
});
