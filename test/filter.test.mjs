import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pruefeFilter, istAktiv, bahnarten, passt, faehrtDurchDieNacht, Filterfehler, OHNE_SCHNELLZUG } from '../src/filter.mjs';
import { filterAbfragen } from '../src/fahrplan.mjs';
import { suche, Eingabefehler } from '../src/suche.mjs';
import { staedteZu } from '../src/orte.mjs';
import { analysieren } from '../src/empfehlung.mjs';

const muster = (n) => JSON.parse(fs.readFileSync(new URL(`./muster-${n}.json`, import.meta.url)));
const stadt = (n) => staedteZu(n)[0];
const JETZT = new Date('2026-12-26T10:00:00Z');
const sucheMit = (n, a, b, filter, weitere = {}) => suche({ von: stadt(a), nach: stadt(b), datum: '2027-01-20', filter }, { jetzt: JETZT, hole: async () => muster(n), teil: async () => [], ...weitere });

test('Filter: Vorgaben, unbekannte Werte und Widerspruch', () => {
  assert.equal(istAktiv(pruefeFilter()), false);
  assert.equal(istAktiv(pruefeFilter({ nacht: 'egal', umstiege: null, umsteigezeit: 0, tickets: null, zuege: 'alle' })), false);
  assert.equal(istAktiv(pruefeFilter({ umstiege: 0 })), true);
  assert.throws(() => pruefeFilter({ nacht: 'vielleicht' }), Filterfehler);
  assert.throws(() => pruefeFilter({ umstiege: '1' }), Filterfehler);
  assert.throws(() => pruefeFilter({ nacht: 'nur', zuege: 'regio' }), /Fernzüge/);
});

test('Filter: Nachtzug an den Zeiten erkennen, wenn der Dienst ihn nicht kennzeichnet', () => {
  const zug = (ab, an, extra = {}) => ({ ab, an, von: { tz: 'Europe/Paris' }, nach: { tz: 'Europe/Paris' }, dauerMin: (Date.parse(an) - Date.parse(ab)) / 60000, modus: 'LONG_DISTANCE', ...extra });
  assert.equal(faehrtDurchDieNacht(zug('2027-01-20T20:40:00Z', '2027-01-21T06:10:00Z')), true); // Paris–Toulouse
  assert.equal(faehrtDurchDieNacht(zug('2027-01-20T23:30:00Z', '2027-01-21T06:10:00Z')), true); // Abfahrt nach Mitternacht
  assert.equal(faehrtDurchDieNacht(zug('2027-01-20T17:00:00Z', '2027-01-20T23:30:00Z')), false); // an um 00.30 Uhr
  assert.equal(faehrtDurchDieNacht(zug('2027-01-20T06:00:00Z', '2027-01-20T15:00:00Z')), false);
  assert.equal(faehrtDurchDieNacht(zug('2027-01-20T21:00:00Z', '2027-01-21T05:00:00Z', { modus: 'HIGHSPEED_RAIL' })), false); // ICE ohne Betten
});

test('Filter: jede Regel prüft die ganze Verbindung', () => {
  const v = (o = {}) => ({ zuege: [{ nacht: false, fern: true }, { nacht: false, fern: false }], umstiege: [{ minuten: 25 }], kaeufe: [1, 2], ...o });
  const geht = (f, x = v()) => passt(pruefeFilter(f), x);
  assert.equal(geht({}), true);
  assert.deepEqual([geht({ nacht: 'nur' }), geht({ nacht: 'ohne' })], [false, true]);
  const nacht = v({ zuege: [{ nacht: false, fern: false }, { nacht: true, fern: true }] });
  assert.deepEqual([geht({ nacht: 'nur' }, nacht), geht({ nacht: 'ohne' }, nacht)], [true, false]);
  assert.deepEqual([geht({ umstiege: 0 }), geht({ umstiege: 1 })], [false, true]);
  assert.deepEqual([geht({ umsteigezeit: 20 }), geht({ umsteigezeit: 30 })], [true, false]);
  assert.deepEqual([geht({ tickets: 1 }), geht({ tickets: 2 })], [false, true]);
  assert.deepEqual([geht({ zuege: 'regio' }), geht({ zuege: 'regio' }, v({ zuege: [{ nacht: false, fern: false }] }))], [false, true]);
});

test('Filter: die Abfrage selbst sucht anders', () => {
  const basis = { transitModes: 'RAIL', numItineraries: '6', searchWindow: '21600', time: '2027-01-20T06:00:00.000Z' };
  const frage = (f, extra = {}) => filterAbfragen(basis, pruefeFilter(f), { zeit: new Date(basis.time), ankunft: false, tz: 'Europe/Zurich', ...extra });
  assert.deepEqual(frage({}), [basis, { ...basis, minTransferTime: '40', numItineraries: '4' }]);
  assert.equal(bahnarten(pruefeFilter({ zuege: 'regio' })), 'REGIONAL_RAIL,SUBURBAN,SUBWAY');
  assert.doesNotMatch(bahnarten(pruefeFilter({ nacht: 'ohne' })), /NIGHT_RAIL/);

  const [ganz, abend] = frage({ nacht: 'nur' });
  assert.equal(ganz.searchWindow, String(18 * 3600)); // von 7 Uhr bis 1 Uhr nachts
  assert.equal(abend.time, '2027-01-20T14:00:00.000Z'); // ab 15 Uhr
  assert.equal(abend.searchWindow, String(10 * 3600));
  assert.equal(abend.transitModes, OHNE_SCHNELLZUG);
  assert.match(frage({ nacht: 'nur' }, { bus: true })[1].transitModes, /COACH/);
  assert.equal(frage({ nacht: 'nur' }, { ankunft: true }).every((a) => a.time === basis.time), true);

  assert.equal(frage({ umstiege: 0 }).length, 1);
  assert.equal(frage({ umstiege: 2 })[0].maxTransfers, '3');
  assert.deepEqual(frage({ umsteigezeit: 45 }).map((a) => a.minTransferTime), ['45']);
});

test('Suche mit Filter: zeigt nur Passendes und sucht nicht heimlich ohne Filter weiter', async () => {
  const alle = (await sucheMit('zuerich-stockholm', 'Zürich', 'Stockholm')).verbindungen;
  const mit = await sucheMit('zuerich-stockholm', 'Zürich', 'Stockholm', { nacht: 'nur' });
  assert.ok(alle.length && mit.verbindungen.length);
  assert.ok(mit.verbindungen.every((v) => v.zuege.some((z) => z.nacht)));
  assert.equal(mit.gefiltert, true);

  const ohne = await sucheMit('zuerich-stockholm', 'Zürich', 'Stockholm', { nacht: 'ohne' });
  assert.ok(ohne.verbindungen.every((v) => v.zuege.every((z) => !z.nacht)));

  const wenig = await sucheMit('zuerich-barcelona', 'Zürich', 'Barcelona', { umstiege: 2, umsteigezeit: 20 });
  assert.ok(wenig.verbindungen.every((v) => v.umstiege.length <= 2 && v.umstiege.every((u) => u.minuten >= 20)));

  let abfragen = 0;
  const leer = await sucheMit('zuerich-barcelona', 'Zürich', 'Barcelona', { umstiege: 0 }, { hole: async () => { abfragen += 1; return []; } });
  assert.deepEqual([leer.verbindungen.length, leer.gefiltert, abfragen], [0, true, 1]);
  await assert.rejects(sucheMit('zuerich-barcelona', 'Zürich', 'Barcelona', { nacht: 'x' }), Eingabefehler);
});

test('Griechenland: ohne Treffer hilft der gleiche Wochentag der laufenden Woche', async () => {
  const tage = [];
  const r = await suche({ von: stadt('Athen'), nach: { name: 'Thessaloniki', land: 'GR', lat: 40.64447, lon: 22.92927, tz: 'Europe/Athens' }, datum: '2027-01-20' }, {
    jetzt: JETZT, teil: async () => [], land: () => async () => [],
    hole: async (f) => { const tag = f.zeit.toISOString().slice(0, 10); tage.push(tag); return tag < '2027-01-01' ? muster('zuerich-stockholm') : []; },
  });
  assert.equal(tage.at(-1), '2026-12-30');
  assert.equal(r.geschaetzt, '2026-12-30');
  assert.ok(r.verbindungen.length);
});

test('Nightjet in den deutschen Daten: Linie 43N wird zu NJ 402 und führt in den richtigen Shop', async () => {
  // direkt aus dem Muster: Die Suche lässt die Reise weg, die um 02:42 aus dem Nachtzug aussteigt
  const alle = muster('bern-berlin-nacht').map((i) => analysieren(i, { heute: '2026-12-26', vonStadt: true, nachStadt: true }));
  const r = await sucheMit('bern-berlin-nacht', 'Bern', 'Berlin', { nacht: 'nur' });
  assert.ok(r.verbindungen.length && r.verbindungen.every((v) => !v.umstiege.some((u) => u.nachts)));
  const zuege = alle.flatMap((v) => v.zuege.map((z) => ({ ...z, shop: v.kaeufe[z.kauf - 1].shop?.name })));
  assert.ok(zuege.every((z) => !/^\d+N$/.test(z.zug)));
  const nj = zuege.find((z) => z.zug === 'NJ 402');
  assert.deepEqual([nj.nacht, nj.nachtUnklar, nj.art], [true, false, 'Nightjet']);
  assert.match(nj.shop, /Nightjet|ÖBB|SBB/);
  const sitzwagen = zuege.find((z) => z.zug === 'IC 60409');
  assert.deepEqual([sitzwagen.nacht, sitzwagen.nachtUnklar], [true, true]);
});
