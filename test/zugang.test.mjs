import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { merklisteInDatenbank, richteEin, zugangInDatenbank } from '../src/datenbank.mjs';
import { antworteZugang, FRIST, zugangMit } from '../src/zugang.mjs';
import { neuerPasskey } from './passkey.mjs';

const origin = 'https://mit.example.org';
const ort = { origin, host: 'mit.example.org' };
const TAG = 86400e3;

function neu(kontenProTag = 0) {
  const db = new DatabaseSync(':memory:');
  const sql = { exec: (frage, ...werte) => { const zeilen = db.prepare(frage).all(...werte); return { toArray: () => zeilen, one: () => zeilen[0], [Symbol.iterator]: () => zeilen[Symbol.iterator]() }; } };
  richteEin(sql);
  const uhr = { jetzt: Date.parse('2027-01-01T08:00:00Z') };
  return { sql, uhr, zugang: zugangMit(zugangInDatenbank(sql), { jetzt: () => uhr.jetzt, kontenProTag }) };
}
const eingerichtet = async (z, geraet = neuerPasskey(origin)) => {
  const { einladung } = await z.ladeEin('Mara');
  const marke = await z.richteEin({ einladung, ...geraet.einrichten(await z.aufgabe()) }, ort);
  return { geraet, marke, einladung };
};
const weist = (p, muster) => assert.rejects(p, (e) => { assert.equal(e.constructor.name, 'Zugangsfehler', e.stack); assert.match(e.message, muster); return true; });

test('Zugang: einladen, einrichten, anmelden, abmelden', async () => {
  for (const art of [-7, -257]) {
    const { zugang: z } = neu();
    const { geraet, marke } = await eingerichtet(z, neuerPasskey(origin, { art }));
    const wer = await z.wer(marke);
    assert.equal(wer.name, 'Mara');
    assert.match(wer.person, /^gast:[\w-]{16}$/);
    // Viele Anmeldungen: Unterschriften sind verschieden lang, jede muss lesbar sein
    for (let i = 0; i < 40; i += 1) assert.equal((await z.wer(await z.meldeAn(geraet.anmelden(await z.aufgabe()), ort))).person, wer.person);
    await z.meldeAb(marke);
    assert.equal(await z.wer(marke), null);
  }
});

test('Zugang: eine Einladung gilt einmal und sieben Tage', async () => {
  const { zugang: z, uhr } = neu();
  const { einladung } = await eingerichtet(z);
  await weist(z.gastZu(einladung), /gilt nicht mehr/);
  await weist(z.ohnePasskey({ einladung }), /gilt nicht mehr/);
  await weist(z.richteEin({ einladung, ...neuerPasskey(origin).einrichten(await z.aufgabe()) }, ort), /gilt nicht mehr/);
  const zweite = await z.ladeEin('Ben');
  uhr.jetzt += FRIST.einladung - 1000;
  assert.equal((await z.gastZu(zweite.einladung)).name, 'Ben');
  uhr.jetzt += 2000;
  await weist(z.ohnePasskey(zweite), /gilt nicht mehr/);
  // Gleichzeitig benutzt gewinnt genau eine Person, und eine neue Einladung macht die alte ungültig
  const { id } = z.personen().find((p) => p.name === 'Ben');
  const [alt, frisch] = [await z.ladeNochmalsEin(id), await z.ladeNochmalsEin(id)];
  await weist(z.ohnePasskey(alt), /gilt nicht mehr/);
  const beide = await Promise.allSettled([z.ohnePasskey(frisch), z.ohnePasskey(frisch), z.richteEin({ einladung: frisch.einladung, ...neuerPasskey(origin).einrichten(await z.aufgabe()) }, ort)]);
  assert.equal(beide.filter((b) => b.status === 'fulfilled').length, 1);
  for (const falsch of [undefined, null, '', 'x', 'A'.repeat(43), { toString: () => frisch.einladung }]) await weist(z.gastZu(falsch), /gilt nicht mehr/);
});

test('Zugang: gefälschte und wiederholte Anmeldungen kommen nicht hinein', async () => {
  const { zugang: z, uhr } = neu();
  const { geraet } = await eingerichtet(z);
  const fremd = neuerPasskey(origin);
  await weist(z.meldeAn(fremd.anmelden(await z.aufgabe()), ort), /nicht bekannt/);
  await weist(z.meldeAn({ ...fremd.anmelden(await z.aufgabe()), id: geraet.id }, ort), /nicht geklappt/); // fremde Unterschrift
  await weist(z.meldeAn(geraet.anmelden(await z.aufgabe(), { von: 'https://boese.example' }), ort), /anderen Seite/);
  await weist(z.meldeAn(geraet.anmelden(await z.aufgabe(), { fuer: 'boese.example' }), ort), /anderen Seite/);
  await weist(z.meldeAn(geraet.anmelden(await z.aufgabe(), { type: 'webauthn.create' }), ort), /anderen Seite/);
  await weist(z.meldeAn(geraet.anmelden(await z.aufgabe(), { flaggen: 0x01 }), ort), /nicht erkannt/); // ohne Face ID oder Code
  const einmal = geraet.anmelden(await z.aufgabe());
  await z.meldeAn(einmal, ort);
  await weist(z.meldeAn(einmal, ort), /nochmals/); // abgehört und nochmals geschickt
  const alt = geraet.anmelden(await z.aufgabe());
  uhr.jetzt += FRIST.aufgabe + 1;
  await weist(z.meldeAn(alt, ort), /zu lange/);
  const andere = neu(); // Aufgabe mit fremdem Siegel
  await weist(z.meldeAn(geraet.anmelden(await andere.zugang.aufgabe()), ort), /zu lange/);
  for (const kaputt of [{}, { id: geraet.id }, { ...einmal, unterschrift: '' }, { ...einmal, geraet: 'AAAA' }, { ...einmal, angaben: 'xx' }, { ...geraet.anmelden(await z.aufgabe()), unterschrift: 'MAYCAQECAQE' }, { ...geraet.anmelden(await z.aufgabe()), unterschrift: 'MP8C_w' }]) await weist(z.meldeAn(kaputt, ort), /./);
  for (const marke of [null, '', 'x', 'A'.repeat(43), "' OR 1=1 --".padEnd(43, 'x')]) assert.equal(await z.wer(marke), null);
});

test('Zugang: ein kopierter Schlüssel fällt am Zähler auf', async () => {
  const { zugang: z } = neu();
  const geraet = neuerPasskey(origin, { zaehler: 5 });
  await eingerichtet(z, geraet);
  await weist(z.meldeAn(geraet.anmelden(await z.aufgabe()), ort), /anderen Gerät/);
  geraet.setzeZaehler(6);
  await z.meldeAn(geraet.anmelden(await z.aufgabe()), ort);
});

test('Zugang: nur anerkannte Schlüssel, und das Einrichten prüft Seite und Gerät', async () => {
  const { zugang: z } = neu();
  const { einladung } = await z.ladeEin('Mara');
  const g = neuerPasskey(origin);
  const mit = async (mehr, wie) => z.richteEin({ einladung, ...g.einrichten(await z.aufgabe(), wie), ...mehr }, ort);
  await weist(mit({ art: -8 }), /kann das leider nicht/);
  await weist(mit({ art: 'constructor' }), /kann das leider nicht/);
  await weist(mit({ schluessel: 'AAAA' }), /kann das leider nicht/);
  await weist(mit({ id: neuerPasskey(origin).id }), /nicht lesbar/);
  await weist(mit({}, { von: 'https://boese.example' }), /anderen Seite/);
  await weist(mit({}, { flaggen: 0x41 }), /nicht erkannt/);
  assert.equal(z.personen()[0].geraete, 0);
  await mit({}); // die Einladung hat das alles überstanden
  assert.equal(z.personen()[0].geraete, 1);
});

test('Zugang: Sitzung verlängert sich beim Benutzen und endet sonst nach 90 Tagen', async () => {
  const { zugang: z, uhr } = neu();
  const { marke } = await eingerichtet(z);
  for (let i = 0; i < 4; i += 1) { uhr.jetzt += 80 * TAG; assert.ok(await z.wer(marke)); }
  uhr.jetzt += 91 * TAG;
  assert.equal(await z.wer(marke), null);
});

test('Zugang: wer entfernt wird, ist sofort draussen, auch die Reisen sind weg', async () => {
  const { zugang: z, sql } = neu();
  const { geraet, marke } = await eingerichtet(z);
  const { person } = await z.wer(marke);
  sql.exec("INSERT INTO reise (person, id, eintrag) VALUES (?, 'a', '{}')", person);
  sql.exec("INSERT INTO reise (person, id, eintrag) VALUES ('betreiber@example.org', 'a', '{}')");
  z.entferne(person);
  assert.equal(await z.wer(marke), null);
  await weist(z.meldeAn(geraet.anmelden(await z.aufgabe()), ort), /nicht bekannt/);
  assert.deepEqual(z.personen(), []);
  assert.deepEqual(sql.exec('SELECT person FROM reise').toArray().map((r) => r.person), ['betreiber@example.org']);
  assert.ok(merklisteInDatenbank);
  await assert.rejects(z.ladeNochmalsEin(person), /gibt es nicht mehr/);
});

test('Zugang: gespeichert sind nur Prüfsummen, nie Einladung oder Sitzung', async () => {
  const { zugang: z, sql } = neu();
  const { marke, einladung } = await eingerichtet(z);
  const zweite = await z.ladeEin('Ben');
  const alles = JSON.stringify(['einladung', 'sitzung', 'passkey', 'gast', 'verbraucht'].map((t) => sql.exec(`SELECT * FROM ${t}`).toArray()));
  for (const geheim of [marke, einladung, zweite.einladung]) assert.ok(!alles.includes(geheim));
});

test('Zugang: Schnittstelle', async () => {
  const { zugang } = neu();
  const ruf = async (methode, weg, inhalt, { rolle = 'offen', kopf = {} } = {}) => {
    const r = await antworteZugang(new Request(origin + weg, { method: methode, headers: { ...(inhalt && { 'content-type': 'application/json' }), ...kopf }, body: inhalt && JSON.stringify(inhalt) }), { zugang, rolle, name: 'Mara', gasthaus: origin });
    return { status: r.status, cookie: r.headers.get('set-cookie'), daten: await r.json() };
  };
  // Nur der Betreiber lädt ein, entfernt und sieht die Personen
  for (const rolle of ['gast', 'offen', undefined]) {
    assert.equal((await ruf('POST', '/api/zugang', { name: 'X' }, { rolle })).status, 403);
    assert.equal((await ruf('DELETE', '/api/zugang/gast:aaaaaaaaaaaaaaaa', null, { rolle })).status, 403);
    assert.equal((await ruf('GET', '/api/zugang', null, { rolle })).daten.personen, undefined);
  }
  const betreiber = { rolle: 'betreiber' };
  assert.equal((await ruf('POST', '/api/zugang', { name: '  ' }, betreiber)).status, 400);
  assert.equal((await ruf('POST', '/api/zugang', { name: 'x'.repeat(41) }, betreiber)).status, 400);
  const r = await ruf('POST', '/api/zugang', { name: ' Mara ' }, betreiber);
  const [, einladung] = /^https:\/\/mit\.example\.org\/anmelden#([\w-]{43})$/.exec(r.daten.link);
  assert.equal(r.daten.personen[0].name, 'Mara');
  assert.equal((await ruf('POST', '/anmelden/aufgabe', { einladung })).daten.gast.name, 'Mara');
  assert.equal((await ruf('POST', '/anmelden/aufgabe', { einladung: 'falsch' })).status, 410);
  // Eine fremde Seite darf nichts auslösen
  for (const kopf of [{ origin: 'https://boese.example' }, { 'sec-fetch-site': 'cross-site' }]) assert.equal((await ruf('POST', '/anmelden/ohne', { einladung }, { kopf })).status, 403);
  const drin = await ruf('POST', '/anmelden/ohne', { einladung });
  assert.match(drin.cookie, /^__Host-ohneflug=[\w-]{43}; Path=\/; Max-Age=\d+; HttpOnly; Secure; SameSite=Lax$/);
  assert.ok(!JSON.stringify(drin.daten).includes(/=([\w-]{43})/.exec(drin.cookie)[1]));
  assert.equal((await ruf('POST', '/anmelden/ohne', { einladung })).status, 410);
  assert.match((await ruf('POST', '/anmelden/abmelden', {})).cookie, /^__Host-ohneflug=; .*Max-Age=0/);
  assert.equal((await ruf('GET', '/anmelden/aufgabe')).status, 404);
});

let netz = 0;
const konto = async (z, geraet = neuerPasskey(origin), woher = `192.0.2.${netz += 1}`) => ({ geraet, marke: await z.legeAn(geraet.einrichten(await z.aufgabe()), ort, woher) });

test('Konto: selbst einrichten, anmelden, löschen, ohne Namen', async () => {
  for (const art of [-7, -257]) {
    const { zugang: z, sql } = neu(10);
    const { geraet, marke } = await konto(z, neuerPasskey(origin, { art }));
    const wer = await z.wer(marke);
    assert.deepEqual({ ...wer, person: '' }, { rolle: 'konto', person: '', name: '' });
    assert.match(wer.person, /^konto:[\w-]{16}$/);
    assert.equal((await z.wer(await z.meldeAn(geraet.anmelden(await z.aufgabe()), ort))).person, wer.person);
    assert.deepEqual(z.personen(), []); // der Betreiber sieht nur die Zahl
    assert.deepEqual(z.konten(), { alle: 1, neu: 1 });
    await weist(konto(z, geraet), /schon eingerichtet/);
    sql.exec("INSERT INTO reise (person, id, eintrag) VALUES (?, 'a', '{}')", wer.person);
    z.entferne(wer.person);
    assert.equal(await z.wer(marke), null);
    for (const t of ['konto', 'passkey', 'sitzung', 'reise']) assert.deepEqual(sql.exec(`SELECT * FROM ${t}`).toArray(), [], t);
  }
});

test('Konto: prüft das Gerät so streng wie bei einer Einladung', async () => {
  const { zugang: z } = neu(10);
  const g = neuerPasskey(origin);
  const mit = async (dazu, wie) => z.legeAn({ ...g.einrichten(await z.aufgabe(), wie), ...dazu }, ort, '192.0.2.200');
  await weist(mit({}, { von: 'https://boese.example' }), /anderen Seite/);
  await weist(mit({}, { flaggen: 0x41 }), /nicht erkannt/);
  await weist(mit({ schluessel: 'AAAA' }), /kann das leider nicht/);
  await weist(mit({ schluessel: { x: 1 } }), /kann das leider nicht/);
  await weist(mit({ art: 'constructor' }), /kann das leider nicht/);
  const einmal = g.einrichten(await z.aufgabe());
  await z.legeAn(einmal, ort, '192.0.2.201');
  await weist(z.legeAn(einmal, ort, '192.0.2.201'), /nochmals/); // die gleiche Antwort gilt nicht zweimal
  assert.equal(z.konten().alle, 1);
});

test('Konto: Grenzen am Tag und je Anschluss, 0 schaltet es aus', async () => {
  const { zugang: z, uhr } = neu(3);
  for (let i = 0; i < 3; i += 1) { assert.deepEqual(z.selbst(), { voll: false }); await konto(z); }
  assert.deepEqual(z.selbst(), { voll: true });
  await weist(konto(z), /morgen wieder/);
  uhr.jetzt += TAG + 1000;
  await konto(z);
  const { zugang: viel } = neu(100);
  for (let i = 0; i < 5; i += 1) await konto(viel, undefined, '198.51.100.7');
  await weist(konto(viel, undefined, '198.51.100.7'), /morgen wieder/);
  await konto(viel, undefined, '198.51.100.8');
  assert.equal(neu(0).zugang.selbst(), null);
});

test('Konto: ein Jahr ohne Benutzung, dann ist es samt Reisen weg', async () => {
  const { zugang: z, uhr, sql } = neu(10);
  const alt = await konto(z); const benutzt = await konto(z);
  const { person } = await z.wer(benutzt.marke);
  const mara = await eingerichtet(z);
  sql.exec("INSERT INTO reise (person, id, eintrag) VALUES (?, 'a', '{}')", (await z.wer(alt.marke)).person);
  for (let i = 0; i < 4; i += 1) { uhr.jetzt += 80 * TAG; assert.ok(await z.wer(benutzt.marke)); } // jeder Besuch zählt
  z.raeumeAuf();
  assert.equal(z.konten().alle, 2);
  uhr.jetzt += 46 * TAG;
  z.raeumeAuf();
  assert.deepEqual(sql.exec('SELECT id FROM konto').toArray().map((k) => k.id), [person]);
  assert.deepEqual(sql.exec('SELECT * FROM reise').toArray(), []);
  await weist(z.meldeAn(alt.geraet.anmelden(await z.aufgabe()), ort), /nicht bekannt/);
  assert.ok(await z.meldeAn(mara.geraet.anmelden(await z.aufgabe()), ort)); // Eingeladene bleiben
  // Eine Anmeldung zählt auch als Benutzung
  uhr.jetzt += 300 * TAG;
  await z.meldeAn(benutzt.geraet.anmelden(await z.aufgabe()), ort);
  uhr.jetzt += 300 * TAG;
  z.raeumeAuf();
  assert.equal(z.konten().alle, 1);
});

test('Konto: Schnittstelle zum Einrichten und Löschen', async () => {
  const ruf = async (z, methode, weg, inhalt, dazu = {}) => {
    const r = await antworteZugang(new Request(origin + weg, { method: methode, headers: { 'content-type': 'application/json' }, body: inhalt && JSON.stringify(inhalt) }), { zugang: z, rolle: 'offen', gasthaus: origin, abfragen: () => null, netz: '203.0.113.9', ...dazu });
    return { status: r.status, cookie: r.headers.get('set-cookie'), daten: await r.json() };
  };
  const { zugang: zu } = neu(0);
  assert.equal((await ruf(zu, 'POST', '/anmelden/aufgabe', {})).daten.selbst, undefined);
  assert.equal((await ruf(zu, 'POST', '/anmelden/neu', neuerPasskey(origin).einrichten(await zu.aufgabe()))).status, 404);
  assert.equal((await ruf(zu, 'GET', '/api/zugang', null, { rolle: 'betreiber' })).daten.konten, undefined);
  const { zugang: z } = neu(5);
  const drin = await ruf(z, 'POST', '/anmelden/neu', neuerPasskey(origin).einrichten(await z.aufgabe()));
  const { person } = await z.wer(/=([\w-]{43});/.exec(drin.cookie)[1]);
  assert.deepEqual((await ruf(z, 'GET', '/api/zugang', null, { rolle: 'betreiber' })).daten.konten, { alle: 1, neu: 1 });
  for (const rolle of ['offen', 'besuch', 'betreiber', null]) assert.notEqual((await ruf(z, 'DELETE', '/api/zugang', null, { rolle, person })).status, 200, `${rolle}`);
  assert.equal((await ruf(z, 'DELETE', `/api/zugang/${person}`, null, { rolle: 'konto', person: 'konto:aaaaaaaaaaaaaaaa' })).status, 403); // niemand löscht andere
  assert.equal(z.konten().alle, 1);
  assert.match((await ruf(z, 'DELETE', '/api/zugang', null, { rolle: 'konto', person })).cookie, /Max-Age=0/);
  assert.equal(z.konten().alle, 0);
});
