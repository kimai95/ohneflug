import test from 'node:test';
import assert from 'node:assert/strict';
import { abstand, auffaellig, faellig, lies, maengel, trageNach, zuletzt } from '../werkzeuge/faehren-pruefung.mjs';

const HEUTE = '2027-02-01';
const hafen = (ort, land, lat, lon, tz) => ({ ort, land, lat, lon, tz });
const abfahrt = (mehr = {}) => ({ tage: [1, 3, 5], ab: '22:00', an: '08:00', anTag: 1, von: '2027-01-01', bis: '2027-03-31', ...mehr });
const linie = (id, mehr = {}) => ({ id, reederei: 'Beispiel', buchung: 'https://example.org/', von: hafen('Bari', 'IT', 41.14, 16.86, 'Europe/Rome'), nach: hafen('Durrës', 'AL', 41.31, 19.45, 'Europe/Tirane'),
  abfahrten: [abfahrt()], fusspassagiere: true, quellen: [{ titel: 'Beispiel', url: 'https://example.org/plan' }], bemerkung: '', ...mehr });
const trage = (alt, neu) => trageNach([alt], [{ id: alt.id, ...neu }], HEUTE);

test('Fährtabelle: alle Linien bestehen die Prüfung', () => {
  for (const l of lies()) assert.deepEqual(maengel(l), [], l.id);
});

test('Auswahl: Auslaufende Fahrpläne zuerst, Hin- und Rückweg zusammen, nie zu viele', () => {
  const zurueck = { von: linie('a').nach, nach: linie('a').von };
  const bald = [abfahrt({ bis: '2027-02-05' })];
  assert.deepEqual([linie('a', { abfahrten: bald }), linie('a'), linie('a', { abfahrten: [] }), linie('a', { fusspassagiere: false }), linie('a', { abfahrten: bald, saisonBis: '2027-01-31' })].map((l) => abstand(l, HEUTE)), [21, 56, 84, 180, 56]);
  const linien = [linie('lang', { reederei: 'Lang', gelesen: '2027-01-05' }), linie('hin', { gelesen: '2027-01-18' }), linie('her', { ...zurueck, abfahrten: bald, gelesen: '2027-01-18' }), linie('frisch', { reederei: 'Frisch', gelesen: '2027-01-28' }), linie('versucht', { reederei: 'Versucht', abfahrten: bald, versucht: '2027-01-30' })];
  assert.deepEqual(faellig(linien, HEUTE).map((l) => l.id), ['hin', 'her', 'lang']);
  assert.deepEqual(faellig(linien, HEUTE, 2).map((l) => l.id), ['hin', 'her']); // die dringendsten zwei
  assert.deepEqual(faellig(linien, HEUTE, 1).map((l) => l.id), ['lang']); // ein Paar wird nie getrennt
});

test('Auswahl: In zwölf Wochen kommt jede Linie mit Fahrplan dran, auch wenn sich nie etwas ändert', () => {
  let linien = lies().map(({ gelesen, versucht, ...l }) => l); const dran = new Set();
  for (let w = 0; w < 12; w += 1) {
    const tag = new Date(Date.UTC(2027, 0, 4 + 7 * w)).toISOString().slice(0, 10); const f = faellig(linien, tag);
    assert.ok(f.length <= 40); for (const l of f) dran.add(l.id);
    linien = trageNach(linien, f.map((l) => ({ id: l.id, stand: 'gleich' })), tag).linien;
  }
  assert.deepEqual(linien.filter((l) => l.abfahrten.length && l.fusspassagiere !== false && !dran.has(l.id)).map((l) => l.id), []);
});

test('Eintragen: gleich, unklar und neu', () => {
  const alt = linie('a', { versucht: '2027-01-20', ausfall: ['2027-01-10', '2027-02-10'] });
  assert.deepEqual(trage(alt, { stand: 'gleich' }).linien[0], { ...linie('a', { ausfall: alt.ausfall }), gelesen: HEUTE });
  const unklar = trage(alt, { stand: 'unklar', grund: 'nur Preise' });
  assert.deepEqual([unklar.linien[0].gelesen, unklar.linien[0].versucht, zuletzt(unklar.linien[0]), unklar.bericht.unklar], [undefined, HEUTE, HEUTE, [{ id: 'a', grund: 'nur Preise' }]]);
  const { linien: [neu], bericht } = trage(alt, { stand: 'neu', abfahrten: [abfahrt({ ab: '23:00', bis: '2027-05-31' })], bemerkung: 'Strasse, nicht Straße', grund: 'Sommerfahrplan' });
  assert.deepEqual([neu.abfahrten[0].ab, neu.gelesen, neu.versucht, neu.ausfall, neu.bemerkung, neu.grund], ['23:00', HEUTE, undefined, ['2027-02-10'], 'Strasse, nicht Strasse', undefined]);
  assert.deepEqual(bericht.neu[0].felder, ['abfahrten', 'ausfall', 'bemerkung']);
  assert.equal('ausfall' in trage(alt, { stand: 'neu', ausfall: [] }).linien[0], false);
});

test('Eintragen: Falsches bleibt draussen, Auffälliges braucht eine Begründung', () => {
  const alt = linie('a');
  const abgelehnt = (neu) => { const r = trage(alt, { stand: 'neu', ...neu }); assert.deepEqual(r.linien, [alt]); return r.bericht.abgelehnt[0].gruende.join(); };
  assert.match(abgelehnt({ abfahrten: [abfahrt({ ab: '7:00' })] }), /unlesbar/);
  assert.match(abgelehnt({ abfahrten: [abfahrt({ anTag: 0 })] }), /dauert -/);
  assert.match(abgelehnt({ quellen: [] }), /Quelle fehlt/);
  assert.match(abgelehnt({ reederei: 'Andere' }), /reederei/);
  assert.match(abgelehnt({ stand: 'vielleicht' }), /gibt es nicht/);
  assert.match(trageNach([alt], [{ id: 'b', stand: 'gleich' }], HEUTE).bericht.abgelehnt[0].gruende[0], /unbekannt/);
  for (const [neu, grund] of [[{ abfahrten: [] }, /kein Fahrplan mehr/], [{ abfahrten: [abfahrt({ tage: [1] })] }, /1 statt 3 Abfahrten/], [{ abfahrten: [abfahrt({ an: '14:00' })] }, /Minuten/], [{ abfahrten: [abfahrt({ bis: '2027-02-10' })] }, /nur noch bis/], [{ fusspassagiere: false }, /Fusspassagiere/]]) {
    assert.match(abgelehnt(neu), grund);
    assert.equal(trage(alt, { stand: 'neu', ...neu, bestaetigt: 'zwei Quellen' }).bericht.neu.length, 1);
  }
  assert.deepEqual(auffaellig(alt, linie('a', { abfahrten: [abfahrt({ bis: '2027-06-30' })] })), []);
});
