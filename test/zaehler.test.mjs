import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { richteEin, zaehlerInDatenbank } from '../src/datenbank.mjs';
import { sucheOrte } from '../src/fahrplan.mjs';
import { abfragen, nimmZaehler, RICHTWERT, zaehle } from '../src/zaehler.mjs';
import { antworteZugang } from '../src/zugang.mjs';

const PLAN = 'https://x/api/v6/plan?a=1'; const ORT = 'https://x/api/v1/geocode?text=plan?';
const um = (t) => Date.parse(t);
const KEIN_BESUCH = { besuch: 0, besuchUebrige: 0 };
function neu() {
  const db = new DatabaseSync(':memory:');
  const sql = { exec: (frage, ...werte) => { const zeilen = db.prepare(frage).all(...werte); return { toArray: () => zeilen }; } };
  richteEin(sql); nimmZaehler(zaehlerInDatenbank(sql));
  return sql;
}

test('Zähler: Verbindungen und Übriges getrennt, der Tag wechselt um Mitternacht in der Schweiz', () => {
  neu();
  for (const url of [PLAN, 'https://x/api/v1/one-to-all?b=2', ORT, 'https://x/api/v5/trip?c=3']) zaehle(url, um('2027-01-04T22:59:00Z'));
  zaehle(PLAN, um('2027-01-04T23:01:00Z'));
  const r = abfragen(um('2027-01-05T10:00:00Z'));
  assert.deepEqual(r.tage, [{ tag: '2027-01-04', verbindungen: 2, uebrige: 2, ...KEIN_BESUCH }, { tag: '2027-01-05', verbindungen: 1, uebrige: 0, ...KEIN_BESUCH }]);
  assert.equal(r.hoechster.tag, '2027-01-04');
  assert.equal(r.richtwert, RICHTWERT);
});

test('Zähler: sieben Tage mit Lücken, nichts vor dem ersten Tag, nach 30 Tagen gelöscht', () => {
  const sql = neu();
  assert.deepEqual(abfragen(um('2027-01-05T10:00:00Z')).tage, [{ tag: '2027-01-05', verbindungen: 0, uebrige: 0, ...KEIN_BESUCH }]);
  zaehle(PLAN, um('2027-01-01T10:00:00Z')); zaehle(PLAN, um('2027-01-01T11:00:00Z')); zaehle(PLAN, um('2027-01-04T10:00:00Z'));
  assert.deepEqual(abfragen(um('2027-01-05T10:00:00Z')).tage.map((t) => t.verbindungen), [2, 0, 0, 1, 0]);
  const spaeter = abfragen(um('2027-01-20T10:00:00Z'));
  assert.equal(spaeter.tage.length, 7);
  assert.equal(spaeter.hoechster.tag, '2027-01-01');
  assert.equal(abfragen(um('2027-01-31T10:00:00Z')).hoechster.tag, '2027-01-04'); // ohne neue Abfrage zählt der alte Tag auch nicht mehr
  zaehle(ORT, um('2027-02-02T10:00:00Z'));
  assert.deepEqual(sql.exec('SELECT tag FROM abfragen ORDER BY tag').toArray().map((z) => z.tag), ['2027-01-04', '2027-02-02']);
});

test('Zähler: Ein Fehler beim Zählen stört die Suche nicht', (t) => {
  t.mock.method(console, 'error', () => {});
  nimmZaehler({ zaehle: () => { throw new Error('voll'); }, tage: () => [] });
  assert.doesNotThrow(() => zaehle(PLAN));
  nimmZaehler(null);
  assert.doesNotThrow(() => zaehle(PLAN));
  assert.equal(abfragen().tage.length, 1);
});

test('Zähler: zählt, was wirklich hinausgeht, auch den zweiten Versuch, aber keine gespeicherte Antwort', async (t) => {
  neu();
  const antworten = [new Response('', { status: 429, headers: { 'retry-after': '0.01' } }), new Response('[]')];
  const hinaus = t.mock.method(globalThis, 'fetch', async () => antworten.shift());
  await sucheOrte('Zählerort'); await sucheOrte('Zählerort');
  assert.equal(hinaus.mock.callCount(), 2);
  assert.equal(abfragen().tage.reduce((s, x) => s + x.uebrige, 0), 2);
});

test('Zähler: Nur der Betreiber sieht die Zahlen', async () => {
  const frage = (rolle) => antworteZugang(new Request('https://a.example.org/api/zugang'), { zugang: { personen: () => [], selbst: () => null }, rolle, name: 'Mara', abfragen: () => 'Zahlen' }).then((r) => r.json());
  assert.equal((await frage('betreiber')).abfragen, 'Zahlen');
  for (const rolle of ['gast', 'offen', 'besuch', null]) assert.equal((await frage(rolle)).abfragen, undefined);
});
