import test from 'node:test';
import assert from 'node:assert/strict';
import { suche, Eingabefehler } from '../src/suche.mjs';
import { staedteUnterwegs, sucheMitNacht, paare } from '../src/uebernachtung.mjs';
import { staedteZu } from '../src/orte.mjs';

const stadt = (n) => staedteZu(n)[0];
const jetzt = new Date('2026-12-26T10:00:00Z');

// Kleiner Fahrplan: ein Zug je Strecke, Zeiten in Weltzeit
const punkt = (o, tz) => ({ name: o.name, lat: o.lat, lon: o.lon, tz: tz ?? o.tz });
const fahrt = (von, nach, ab, an, extra = {}) => ({ legs: [{ mode: 'LONG_DISTANCE', from: punkt(von), to: punkt(nach), scheduledStartTime: ab, scheduledEndTime: an, startTime: ab, endTime: an, displayName: 'IC 1', agencyName: 'Bahn', ...extra }] });

test('Städte unterwegs: zwischen Start und Ziel, grosse Knoten zuerst', () => {
  const namen = (a, b) => staedteUnterwegs(stadt(a), stadt(b)).map((s) => s.name);
  assert.ok(namen('Bern', 'Porto').includes('Barcelona'));
  assert.ok(namen('Bern', 'Stockholm').includes('Hamburg'));
  assert.ok(!namen('Bern', 'Stockholm').includes('Barcelona'));
  assert.ok(namen('Zürich', 'Warschau').length <= 5);
});

test('Übernachtung: zwei Tagesreisen, Tickets durchgehend nummeriert, Nacht als eigener Abschnitt', async () => {
  const [bern, barcelona, madrid] = ['Bern', 'Barcelona', 'Madrid'].map(stadt);
  const hole = async ({ von, nach, zeit }) => {
    const tag = zeit.toISOString().slice(0, 10);
    if (von.name === 'Bern' && nach.name === 'Barcelona') return [fahrt(bern, barcelona, `${tag}T08:04:00Z`, `${tag}T18:23:00Z`)];
    if (von.name === 'Barcelona' && nach.name === 'Madrid') return [fahrt(barcelona, madrid, `${tag}T08:00:00Z`, `${tag}T10:45:00Z`, { displayName: 'AVE 2', agencyName: 'Renfe' })];
    return [];
  };
  const r = await suche({ von: bern, nach: madrid, datum: '2027-01-20', zwischenhalt: barcelona }, { jetzt, hole, teil: async () => [] });
  const [v] = r.verbindungen;
  assert.equal(r.verbindungen.length, 1);
  assert.deepEqual([v.ab.datum, v.an.datum], ['2027-01-20', '2027-01-21']);
  assert.deepEqual(v.umstiege.map((u) => u.stufe), ['hotel']);
  assert.equal(v.umstiege[0].minuten, 13 * 60 + 37);
  assert.deepEqual(v.kaeufe.map((k) => [k.nr, k.datum]), [[1, '2027-01-20'], [2, '2027-01-21']]);
  assert.deepEqual(v.zuege.map((z) => z.kauf), [1, 2]);
  assert.equal(v.uebernachtung.stadt, 'Barcelona');
  assert.deepEqual(v.etiketten, ['Empfohlen']);
  assert.equal(v.warnung, false);

  // «Ankunft bis»: Das Datum ist der zweite Tag
  const an = await suche({ von: bern, nach: madrid, datum: '2027-01-21', zeit: '20:00', ankunft: true, zwischenhalt: 'auto' }, { jetzt, hole, teil: async () => [] });
  assert.deepEqual([an.verbindungen[0].ab.datum, an.verbindungen[0].an.datum], ['2027-01-20', '2027-01-21']);
  assert.equal(an.verbindungen[0].uebernachtung.stadt, 'Barcelona');
});

test('Übernachtung: nur abends ankommen, genug Schlaf, richtiger Tag', () => {
  const v = (abD, abZ, anD, anZ) => ({ ab: { datum: abD, zeit: abZ, ort: 'A' }, an: { datum: anD, zeit: anZ, ort: 'B' }, dauerMin: 300, punkte: 300, laender: [], zuege: [], umstiege: [], kaeufe: [], ticketzahl: 0, zubringer: [], etiketten: [], warnung: false });
  const tage = ['2027-01-20', '2027-01-21'];
  const zahl = (a, b) => paare([a], [b], { name: 'B' }, { tage }).length;
  const [gut, weiter] = [v('2027-01-20', '08:00', '2027-01-20', '19:00'), v('2027-01-21', '09:00', '2027-01-21', '15:00')];
  assert.equal(zahl(gut, weiter), 1);
  assert.equal(zahl(v('2027-01-20', '16:00', '2027-01-21', '00:30'), weiter), 0);
  assert.equal(zahl(v('2027-01-20', '16:00', '2027-01-20', '23:10'), v('2027-01-21', '06:30', '2027-01-21', '15:00')), 0); // nur gut sieben Stunden
  assert.equal(zahl(gut, v('2027-01-21', '03:15', '2027-01-21', '15:00')), 0);
  assert.equal(zahl(gut, v('2027-01-22', '09:00', '2027-01-22', '15:00')), 0);
  assert.equal(zahl(v('2027-01-21', '08:00', '2027-01-21', '19:00'), weiter), 0);
});

test('Übernachtung: Fernbus nur, wo die Bahn fehlt', async () => {
  const gefragt = [];
  const tag = async (etappe, { bus = false }) => { gefragt.push(bus); return { verbindungen: [], geschaetzt: null }; };
  const r = await sucheMitNacht({ von: stadt('Bern'), nach: stadt('Porto'), datum: '2027-01-20', zeit: '07:00', ankunft: false, stadt: null }, tag);
  assert.deepEqual(r.verbindungen, []);
  assert.ok(gefragt.length && gefragt.every((b) => b === false)); // ohne ersten Tag wird der zweite nicht gesucht
});

test('Übernachtung: unpassende Eingaben werden erklärt', async () => {
  const frage = { von: stadt('Bern'), nach: stadt('Porto'), datum: '2027-01-20' };
  const mit = (extra) => suche({ ...frage, ...extra }, { jetzt, hole: async () => [], teil: async () => [] });
  await assert.rejects(mit({ zwischenhalt: stadt('Bern') }), Eingabefehler);
  await assert.rejects(mit({ zwischenhalt: 'auto', filter: { nacht: 'nur' } }), /Nachtzug und Übernachtung/);
  await assert.rejects(mit({ zwischenhalt: 'auto', nach: stadt('Helsinki') }), /Fähre/);
  await assert.rejects(mit({ zwischenhalt: { name: 'Mond' } }), Eingabefehler);
});
