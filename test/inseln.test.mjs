// Kleine Inseln: jede hat eine Linie in der Tabelle, und die Ketten führen über den richtigen Hafen
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GRUNDTABELLE, checkinMin, ketten, nimmTabelle, schiffsluecke, sucheMitFaehre } from '../src/faehren.mjs';
import { INSELGEBIETE, gebietVon, griechisch } from '../src/land.mjs';
import { staedteZu } from '../src/orte.mjs';
import { analysieren } from '../src/empfehlung.mjs';

// Fester Stand vom 29.12.2026 mit einigen Linien. Die echte Tabelle ändert sich jede Woche.
const MUSTER = JSON.parse(fs.readFileSync(new URL('muster-inseln.json', import.meta.url), 'utf8'));
nimmTabelle(MUSTER);
const ZUERICH = staedteZu('Zürich')[0];
const g = (land, lat, lon) => gebietVon({ land, lat, lon });

test('Inseln: jedes eigene Gebiet ist mit einer Fähre in beide Richtungen erreichbar', () => {
  const fahrend = GRUNDTABELLE.filter((l) => l.fusspassagiere !== false);
  const [hin, zurueck] = [new Set(fahrend.map((l) => gebietVon(l.nach))), new Set(fahrend.map((l) => gebietVon(l.von)))];
  assert.deepEqual(INSELGEBIETE.filter((n) => !hin.has(n) || !zurueck.has(n)), []);
});

test('Inseln: der Hafen auf dem Festland zählt nicht zur Insel', () => {
  for (const [land, lat, lon] of [['HR', 43.504, 16.443], ['HR', 42.976, 17.18], ['HR', 45.02, 14.5], ['HR', 44.118, 15.235], ['HR', 43.294, 17.02], ['IT', 40.6295, 14.376], ['IT', 42.931, 10.542], ['IT', 38.216, 15.2445], ['ES', 36.5375, -6.2895], ['FR', 43.0275, 6.1555], ['FR', 47.4765, -3.1245], ['GB', 50.1175, -5.5325]]) assert.equal(g(land, lat, lon), 'KONTINENT', `${lat} ${lon}`);
  for (const [lat, lon] of [[37.936, 21.134], [39.3585, 22.9435], [40.858, 24.703], [36.5117, 23.0617], [37.495, 23.452]]) assert.equal(g('GR', lat, lon), 'GR', `${lat} ${lon}`);
  assert.ok(griechisch('MILOS') && griechisch('GR') && !griechisch('HVAR'));
  assert.equal(g('MT', 35.988, 14.329), 'MT');
  assert.equal(g('AX', 60.1, 19.94), 'KONTINENT'); // das Schiff ab Schweden kennt der Fahrplandienst
});

const ziel = (name, datum = '2027-07-14') => ketten(ZUERICH, staedteZu(name)[0], { datum }).map((k) => k.linien.map((l) => `${l.von.ort}>${l.nach.ort}`).join(' '));
test('Inseln: die Kette führt über den Hafen in der Nähe', () => {
  assert.ok(ziel('Hvar').includes('Split>Hvar'));
  assert.ok(ziel('Brač').includes('Split>Supetar'));
  assert.ok(ziel('Mljet').some((k) => /^Dubrovnik>/.test(k)));
  assert.ok(ziel('Milos').every((k) => / Piräus>Milos$/.test(k)));
  assert.ok(ziel('Capri').some((k) => /^(Neapel|Sorrent)>Capri$/.test(k)));
  assert.ok(ziel('Isle of Man').some((k) => /^(Heysham|Liverpool)>Douglas$/.test(k)));
  assert.ok(ziel('Jersey').some((k) => />Jersey$/.test(k)));
  assert.ok(ziel('Gran Canaria').some((k) => /^(Cádiz|Huelva)>/.test(k)));
  assert.ok(ziel('Formentera').some((k) => /Ibiza>Formentera$/.test(k)));
});

test('Inseln: bei kurzen Fahrten genügt eine halbe Stunde vor der Abfahrt, ausser die Reederei verlangt mehr', () => {
  const l = MUSTER.find((x) => x.von.ort === 'Split' && x.nach.ort === 'Hvar');
  assert.equal(checkinMin({ ...l, checkinMin: null }), 30);
  assert.equal(checkinMin({ ...l, checkinMin: 45 }), 45);
  assert.equal(checkinMin(MUSTER.find((x) => x.checkinMin == null && x.nach.ort === 'Milos')), 60);
});

test('Inseln: Felder, die sich überdecken, führen zur kleineren Insel', () => {
  for (const [land, lat, lon, name] of [['GR', 36.934, 25.602, 'KOUFONISIA'], ['GR', 37.106, 25.371, 'NAXOS'], ['GR', 38.35, 20.674, 'ITHAKA'], ['GR', 38.252, 20.647, 'KEFALONIA'], ['GR', 36.787, 24.582, 'KIMOLOS'], ['GR', 36.727, 24.446, 'MILOS'],
    ['IT', 41.213, 9.404, 'MADDALENA'], ['IT', 41.182, 9.384, 'SARDINIEN'], ['IT', 39.145, 8.31, 'SANPIETRO'], ['IT', 39.193, 8.392, 'SARDINIEN'], ['IT', 37.987, 12.34, 'LEVANZO'], ['IT', 37.932, 12.327, 'FAVIGNANA'],
    ['FR', 43.01, 6.381, 'PORT-CROS'], ['FR', 43.017, 6.442, 'LEVANT'], ['HR', 45.024, 14.499, 'KONTINENT'], ['HR', 44.98, 14.446, 'LOSINJ'], ['ES', 35.892, -5.316, 'MA'], ['ES', 35.291, -2.934, 'MA'], ['ES', 36.128, -5.439, 'KONTINENT'], ['ES', 36.01, -5.6, 'KONTINENT'], ['DZ', 36.78, 3.07, 'DZ']]) assert.equal(g(land, lat, lon), name, `${lat} ${lon}`);
});

test('Küste: ein Schiff bis ins Ziel zählt, auch wenn sein Hafen weiter weg liegt', () => {
  const positano = { art: 'stadt', name: 'Positano', land: 'IT', lat: 40.628, lon: 14.486, tz: 'Europe/Rome', linienbus: true };
  assert.ok(ketten(ZUERICH, positano, { datum: '2027-01-20' }).some((k) => k.linien[0].id === 'salerno-positano-travelmar'));
});

test('Inseln: ohne jeden Weg zum Hafen kommt kein Vorschlag, der erst weit weg beginnt', async () => {
  for (const ankunft of [false, true]) assert.deepEqual(await sucheMitFaehre({ von: ZUERICH, nach: staedteZu('Capri')[0], zeit: new Date('2027-07-14T18:00:00Z'), ankunft, fahrt: async () => [] }), []);
});

test('Inseln: Fehlt der Fahrplan für die erste von zwei Fähren, sagt das Tool, für welche', () => {
  assert.deepEqual([schiffsluecke(ZUERICH, staedteZu('Gozo')[0], '2027-07-14')].map((l) => [l?.art, l?.von, l?.nach]), [['ohne', 'Pozzallo', 'Valletta']]);
  assert.deepEqual([schiffsluecke(ZUERICH, staedteZu('Malta')[0], '2027-07-14')].map((l) => [l?.art, l?.von, l?.nach]), [['ohne', 'Pozzallo', 'Valletta']]); // ein Schiff Gozo–Valletta hilft nicht
});

test('Inseln: kennt der Fahrplan den Weg zwischen zwei Häfen nicht, bleibt er als Lücke mit geschätzter Zeit', async () => {
  const bis = (hafen) => async ({ von, nach, zeit }) => (nach.name?.includes(hafen) ? [{ legs: [{ mode: 'LONG_DISTANCE', displayName: 'EC 1', agencyName: 'DB Fernverkehr AG', from: { ...von, tz: 'Europe/Zurich' }, to: { ...nach, tz: 'Europe/Rome' }, startTime: new Date(+zeit).toISOString(), endTime: new Date(+zeit + 10 * 3600e3).toISOString() }] }] : []);
  const roh = await sucheMitFaehre({ von: ZUERICH, nach: staedteZu('Zakynthos')[0], zeit: new Date('2027-07-14T05:00:00Z'), ankunft: false, fahrt: bis('Bari') });
  const mitte = roh.find((r) => r.offen?.wo === 'Mitte');
  assert.ok(mitte);
  assert.match(mitte.offen.strecke, /nach Kyllini$/);
  const v = analysieren(mitte, { heute: '2027-07-01' });
  assert.equal(v.zuege.at(-1).an.ort.includes('Zakynthos'), true);
});
