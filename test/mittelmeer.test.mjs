// Rund ums Mittelmeer: drei Schiffe nacheinander, die türkische Küste und Zeitzonen ohne Sommerzeit
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ketten, nimmTabelle, sucheMitFaehre } from '../src/faehren.mjs';
import { analysieren } from '../src/empfehlung.mjs';
import { knapp, maengel, minuten, verbinde } from '../src/faehrtabelle.mjs';
import { gebietVon, LANDNAMEN } from '../src/land.mjs';
import { staedteZu } from '../src/orte.mjs';

// Fester Stand vom 29.12.2026 mit zehn Linien. Die echte Tabelle ändert sich jede Woche.
const MUSTER = JSON.parse(fs.readFileSync(new URL('muster-mittelmeer.json', import.meta.url), 'utf8'));
nimmTabelle(MUSTER);
const ort = (name) => staedteZu(name)[0];
const wege = (von, nach, datum) => ketten(ort(von), ort(nach), { datum }).map((k) => k.linien.map((l) => `${l.von.ort}–${l.nach.ort}`).join(', '));

test('Ketten: zur letzten kleinen Insel führen drei Schiffe', () => {
  assert.deepEqual(wege('Zürich', 'Kastellorizo', '2027-07-12'), ['Brindisi–Igoumenitsa, Piräus–Rhodos, Rhodos–Kastellorizo']);
  assert.deepEqual(wege('Athen', 'Kastellorizo', '2027-07-12'), ['Piräus–Rhodos, Rhodos–Kastellorizo']);
  assert.deepEqual(wege('Rhodos', 'Kastellorizo', '2027-07-12'), ['Rhodos–Kastellorizo']);
});

test('Drei Schiffe: losfahren, wenn das seltenste passt, nicht tagelang auf Rhodos warten', async () => {
  const [athen, insel] = ['Athen', 'Kastellorizo'].map(ort);
  const [i] = await sucheMitFaehre({ von: athen, nach: insel, zeit: new Date('2027-07-14T04:00:00Z'), fahrt: async () => [] });
  const schiffe = i.legs.filter((l) => l.mode === 'FERRY');
  const [rhodos, klein] = schiffe;
  const wartet = (Date.parse(klein.startTime) - Date.parse(rhodos.endTime)) / 3600e3;
  assert.ok(wartet > 1 && wartet < 48, `${wartet} Stunden auf Rhodos`);
});

test('Türkei: an die Küste über die griechischen Inseln, hin und zurück', () => {
  assert.deepEqual(wege('Athen', 'Bodrum', '2027-01-11'), ['Piräus–Kos, Kos–Bodrum']);
  assert.deepEqual(wege('Zürich', 'Bodrum', '2027-01-11'), ['Brindisi–Igoumenitsa, Piräus–Kos, Kos–Bodrum']);
  assert.deepEqual(wege('Bodrum', 'Zürich', '2027-01-11'), ['Bodrum–Kos, Kos–Piräus, Igoumenitsa–Brindisi']);
  assert.deepEqual(wege('Istanbul', 'Kos', '2027-01-11'), ['Bodrum–Kos']);
});

test('Türkei: kein Umweg über Italien vom Balkan her und innerhalb der Türkei, kein Rückweg über die Türkei', () => {
  for (const [von, nach] of [['Sofia', 'Bodrum'], ['Bodrum', 'Istanbul'], ['Istanbul', 'Bodrum']]) assert.ok(!wege(von, nach, '2027-01-11').some((w) => /Bodrum/.test(w)), `${von}–${nach}`);
  assert.ok(wege('Kos', 'Zürich', '2027-01-11').every((w) => w === 'Kos–Piräus, Igoumenitsa–Brindisi'));
});

test('Algerien, Ceuta und Melilla liegen jenseits des Meers', () => {
  assert.equal(LANDNAMEN.DZ, 'Algerien');
  assert.deepEqual([['DZ', 36.777, 3.066], ['ES', 35.8925, -5.316], ['ES', 35.291, -2.934], ['ES', 36.128, -5.439]].map(([land, lat, lon]) => gebietVon({ land, lat, lon })), ['DZ', 'MA', 'MA', 'KONTINENT']);
});

test('Dauer: Die Türkei stellt die Uhr nicht um, darum zählt der Tag der Fahrt', () => {
  const l = MUSTER.find((x) => x.id === 'kos-bodrum-dedetas');
  const am = (von, an) => minuten(l, { ab: '15:30', an, anTag: 0, tage: [3], von, bis: von });
  assert.deepEqual([am('2027-01-13', '17:15'), am('2027-07-14', '16:15')], [45, 45]);
  assert.deepEqual(maengel({ ...l, abfahrten: [{ ab: '15:30', an: '16:15', anTag: 0, tage: [3], von: '2027-07-14', bis: '2027-07-14' }] }), []);
});

test('Ticket: Eine gerechnete Ankunft steht als Hinweis dabei, eine aus dem Fahrplan nicht', async () => {
  const [i] = await sucheMitFaehre({ von: ort('Athen'), nach: ort('Bodrum'), zeit: new Date('2027-01-08T05:00:00Z'), fahrt: async () => [] });
  const v = analysieren(i, { heute: '2026-12-29', vonStadt: true, nachStadt: true });
  const [blueStar, dedetas] = v.kaeufe.map((k) => JSON.stringify(k.hinweise));
  assert.ok(/üblichen Fahrzeit gerechnet/.test(dedetas) && !/gerechnet/.test(blueStar));
});

test('Datenbank: Die kurze Fassung der Tabelle genügt, um neu zu starten', () => {
  const kurz = knapp(MUSTER);
  assert.ok(!/terminal|"lat"/.test(kurz) && kurz.length < JSON.stringify(MUSTER).length * 0.8);
  assert.deepEqual(verbinde(MUSTER, JSON.parse(kurz)), MUSTER);
});
