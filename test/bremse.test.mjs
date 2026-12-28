// Notbremse für Besuche ohne Anmeldung: eine Grenze pro Tag für alle, eine pro Stunde und Anschluss.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { alsBesuch, bremse, gebremst, grenzeTag, nimmGrenzen } from '../src/bremse.mjs';
import { richteEin, zaehlerInDatenbank } from '../src/datenbank.mjs';
import { Pause, strom, sucheOrte } from '../src/fahrplan.mjs';
import { abfragen, besuchHeute, nimmZaehler } from '../src/zaehler.mjs';

const PLAN = 'https://x/api/v6/plan?a=1'; const ORT = 'https://x/api/v1/geocode?text=b';
const um = (t) => Date.parse(t);
let stunde = 0;
/** Jeder Test beginnt mit leerer Datenbank und in einer eigenen Stunde. */
function neu(grenzen) {
  const db = new DatabaseSync(':memory:');
  const sql = { exec: (frage, ...werte) => { const zeilen = db.prepare(frage).all(...werte); return { toArray: () => zeilen }; } };
  richteEin(sql); nimmZaehler(zaehlerInDatenbank(sql)); nimmGrenzen(grenzen);
  stunde += 1;
  return um('2027-03-01T08:10:00Z') + stunde * 7 * 86400e3;
}
const mal = (n, netz, url, jetzt, dazu) => alsBesuch(netz, () => Array.from({ length: n }, () => bremse(url, { jetzt, ...dazu })));
const durch = (saetze) => saetze.filter((s) => s === null).length;

test('Notbremse: Wer angemeldet ist, kennt keine Grenze', () => {
  const jetzt = neu({ tag: '6', stunde: '2' });
  mal(20, 'a', PLAN, jetzt);
  for (let i = 0; i < 50; i += 1) assert.equal(bremse(PLAN, { jetzt }), null);
  assert.equal(gebremst(), null);
  assert.equal(besuchHeute(jetzt).verbindungen, 2); // was angemeldet hinausgeht, zählt nicht zum Besuch
});

test('Notbremse: am Tag alle zusammen, das letzte Sechstel nur für Plan B, am nächsten Tag wieder frei', () => {
  const jetzt = neu({ tag: '12', stunde: '100' });
  assert.equal(durch(['a', 'b', 'c'].flatMap((netz) => mal(6, netz, PLAN, jetzt))), 10);
  const zu = mal(1, 'd', PLAN, jetzt)[0];
  assert.match(zu, /erst morgen weiter/);
  assert.equal(durch(mal(5, 'd', PLAN, jetzt, { dringend: true })), 2);
  assert.equal(besuchHeute(jetzt).verbindungen, 12);
  assert.equal(durch(mal(3, 'd', ORT, jetzt)), 3); // Orte finden geht weiter
  assert.equal(durch(mal(3, 'a', PLAN, jetzt + 86400e3)), 3);
});

test('Notbremse: in der Stunde je Anschluss, mit der Zeit, ab der es weitergeht', () => {
  const jetzt = neu({ tag: '600', stunde: '4' });
  assert.equal(durch(mal(9, 'a', PLAN, jetzt)), 4);
  assert.match(mal(1, 'a', PLAN, jetzt)[0], /Ab \d\d:00 geht es weiter\.$/);
  assert.equal(durch(mal(9, 'b', PLAN, jetzt)), 4);
  assert.equal(durch(mal(30, 'a', ORT, jetzt)), 20); // leichte Abfragen fünfmal so viele
  assert.equal(durch(mal(9, 'a', PLAN, jetzt + 50 * 60e3)), 4);
});

test('Notbremse: ohne Angabe gelten 600 am Tag, Unsinn in der Einstellung öffnet nichts', () => {
  for (const falsch of [undefined, {}, { tag: '', stunde: 'viel' }, { tag: '-1' }]) { nimmGrenzen(falsch); assert.equal(grenzeTag(), 600); }
  const jetzt = neu({ tag: '0' });
  assert.equal(durch(mal(3, 'a', PLAN, jetzt)), 0);
});

test('Notbremse: Gebremstes geht nicht hinaus, Gespeichertes kommt trotzdem, die Suche erfährt davon', async (t) => {
  neu({ tag: '600', stunde: '0' });
  const hinaus = t.mock.method(globalThis, 'fetch', async () => new Response('[]'));
  await sucheOrte('Bremsort'); // angemeldet
  await alsBesuch('a', async () => {
    assert.deepEqual(await sucheOrte('Bremsort'), []);
    assert.equal(gebremst(), null);
    await assert.rejects(sucheOrte('Bremsdorf'), Pause);
    await assert.rejects(strom('/v1/one-to-all', { one: '1,2' }), Pause);
    assert.match(gebremst(), /deinem Anschluss/);
  });
  await sucheOrte('Bremsdorf'); // die Absage bleibt nicht für andere stehen
  assert.equal(hinaus.mock.callCount(), 2);
  assert.deepEqual(abfragen().tage.map((x) => [x.verbindungen, x.uebrige, x.besuch, x.besuchUebrige]), [[0, 2, 0, 0]]);
});
