import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leseHalte, sammler, wohin } from '../src/wohin.mjs';
import { gruppen, stufen, stufeVon, passende, kurz } from '../web/wohin.js';
import ZIELE from '../daten/ziele.json' with { type: 'json' };

const halt = (lat, lon, duration, k, modes = ['LONG_DISTANCE']) => ({ place: { name: 'X', stopId: 'a', importance: 0.1, lat, lon, level: 0, tz: 'Europe/Zurich', arrival: '2027-01-20T08:00:00Z', vertexType: 'TRANSIT', modes }, duration, k });
const antwort = (halte) => JSON.stringify({ one: { name: 'START', lat: 1, lon: 1 }, all: halte });
/** Zerschneidet die Antwort in Stücke von n Bytes, auch mitten in einem Umlaut. */
const inStuecken = (text, n) => (async function* () { const b = new TextEncoder().encode(text); for (let i = 0; i < b.length; i += n) yield b.slice(i, i + n); }());

test('Die Antwort wird in beliebigen Stücken gleich gelesen', async () => {
  const text = antwort([halt(46.948, 7.437, 0, 0), { ...halt(47.378, 8.54, 62, 1), place: { ...halt(47.378, 8.54, 62, 1).place, name: 'Zürich {"place" HB' } }, halt(47.4, 8.6, 70, 2, ['BUS']), halt(48.88, 2.36, 280, 3)]);
  for (const n of [1, 7, 64, 100000]) {
    const zeilen = [];
    assert.equal(await leseHalte(inStuecken(text, n), (...z) => zeilen.push(z)), 4, `Stücke zu ${n}`);
    assert.deepEqual(zeilen, [[46.948, 7.437, 0, 0], [47.378, 8.54, 62, 0], [48.88, 2.36, 280, 2]], 'der Bus zählt nicht als Bahnhof');
  }
  assert.equal(await leseHalte(inStuecken('{"one":{},"all":[]}', 5), () => assert.fail()), 0);
});

test('Je Ziel zählt der schnellste Bahnhof in der Nähe, je Feld die kürzeste Zeit', () => {
  const s = sammler([{ name: 'Köln', lat: 50.943, lon: 6.959, art: ['gross'] }, { name: 'Zell', lat: 47.32, lon: 12.79, art: ['klein'] }]);
  s.zeile(50.943, 6.959, 310, 1); s.zeile(50.941, 6.975, 300, 0); // Köln Messe/Deutz
  s.zeile(47.36, 12.79, 400, 1); // 4,4 km neben dem kleinen Ort
  const r = s.fertig();
  assert.deepEqual(r.ziele, [{ i: 0, minuten: 300, umstiege: 0 }]);
  assert.equal(r.punkte.length % 3, 0);
  assert.equal(r.punkte[2], 400, 'das Weiteste kommt zuerst');
  const west = sammler([]); west.zeile(38.71, -9.12, 900, 3);
  assert.deepEqual(west.fertig().punkte, [3871, -912, 900], 'westlich von Greenwich stimmt der Punkt');
});

test('Ankunft in Ortszeit, der Startort fehlt in der Liste', async () => {
  const bern = { name: 'Bern', lat: 46.94883, lon: 7.43913, tz: 'Europe/Zurich' };
  const london = ZIELE.find((z) => z.name === 'London');
  let gefragt = null;
  const hole = async (pfad, params) => { gefragt = { pfad, params }; return inStuecken(antwort([halt(46.948, 7.437, 0, 0), halt(london.lat, london.lon, 512, 4)]), 50); };
  const r = await wohin({ von: bern, datum: '2027-01-20', zeit: '07:00' }, { jetzt: new Date('2026-12-27T10:00:00Z'), hole });
  assert.equal(gefragt.pfad, '/v1/one-to-all');
  assert.equal(gefragt.params.time, '2027-01-20T06:00:00.000Z');
  assert.deepEqual(r.ziele.map((z) => [z.name, z.minuten, z.umstiege, z.an.datum, z.an.zeit]), [['London', 512, 3, '2027-01-20', '14:32']]);
  assert.equal(r.geschaetzt, null);
  const spaet = await wohin({ von: bern, datum: '2027-06-16', zeit: '20:00' }, { jetzt: new Date('2026-12-27T10:00:00Z'), hole });
  assert.equal(spaet.geschaetzt, '2027-01-20', 'weit voraus zählt der gleiche Wochentag');
  assert.equal(spaet.ziele[0].an.datum, '2027-06-17', 'die Ankunft steht am echten Reisetag');
});

test('Falsche Angaben und leere Antworten geben einen klaren Satz', async () => {
  const jetzt = new Date('2026-12-27T10:00:00Z');
  const bern = { name: 'Bern', lat: 46.9, lon: 7.4, tz: 'Europe/Zurich' };
  await assert.rejects(wohin({ datum: '2027-01-20' }, { jetzt }), /Startort/);
  await assert.rejects(wohin({ von: bern, datum: '2026-12-01' }, { jetzt }), /Vergangenheit/);
  await assert.rejects(wohin({ von: bern, datum: 'morgen' }, { jetzt }), /Datum/);
  await assert.rejects(wohin({ von: { ...bern, lat: 46.1 }, datum: '2027-01-21' }, { jetzt, hole: async () => inStuecken('{"all":[]}', 9) }), /keine Ziele/);
});

test('Zeitstufen, Filter und Gruppen passen zusammen', () => {
  assert.deepEqual([1, 3, 8, 9, 14].map(stufen), [[1], [1, 2, 3], [2, 4, 6, 8], [3, 6, 9], [4, 8, 12, 14]]);
  assert.equal(stufeVon(121, [2, 4]), 1);
  assert.equal(stufeVon(241, [2, 4]), -1);
  const ziele = [{ name: 'a', minuten: 60, art: ['see'] }, { name: 'b', minuten: 120, art: ['meer'] }, { name: 'c', minuten: 400, art: ['meer'] }, { name: 'd', minuten: 500, art: ['meer'] }];
  assert.deepEqual(gruppen(ziele, { grenze: 8, art: 'meer' }).map((g) => [g.von, g.bis, g.ziele.map((z) => z.name).join()]), [[0, 2, 'b'], [6, 8, 'c']]);
  assert.equal(passende(ziele, { grenze: 14, art: 'alle' }).length, 4);
  assert.equal(kurz(65), '1:05');
});

test('Die Zielliste ist vollständig und eindeutig', () => {
  assert.ok(ZIELE.length > 200);
  assert.equal(new Set(ZIELE.map((z) => z.name)).size, ZIELE.length);
  for (const z of ZIELE) {
    assert.ok(z.lat > 34 && z.lat < 71 && z.lon > -11 && z.lon < 30, z.name);
    assert.ok(z.art.length && z.text.length > 5 && z.text.length < 70 && !/ß/.test(z.text + z.name), z.name);
    assert.doesNotThrow(() => new Intl.DateTimeFormat('de', { timeZone: z.tz }), z.name);
  }
});
