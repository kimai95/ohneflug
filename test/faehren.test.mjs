import test from 'node:test';
import assert from 'node:assert/strict';
import { LINIEN, HAFENORTE, abfahrtenAm, naechste, ketten, sucheMitFaehre, linieMit, checkinMin, transferMin } from '../src/faehren.mjs';
import './faehren-muster.mjs';
import { gebietVon } from '../src/land.mjs';
import { ortszeit } from '../src/zeit.mjs';
import { analysieren, aufteilen } from '../src/empfehlung.mjs';
import { suche } from '../src/suche.mjs';
import { staedteZu, vorschlaege } from '../src/orte.mjs';
import { SHOPS, QUELLEN, produktVon } from '../src/regeln.mjs';

const stadt = async (n) => (await vorschlaege(n))[0];
const BERN = { name: 'Bern', art: 'stadt', land: 'CH', lat: 46.9488, lon: 7.4391, tz: 'Europe/Zurich' };
const HELSINKI = { name: 'Helsinki', art: 'stadt', land: 'FI', lat: 60.1719, lon: 24.9414, tz: 'Europe/Helsinki' };

// Erfundene Landstrecke: fährt stündlich und braucht für 100 km eine Stunde
const fahrt = (bremse = 1) => async ({ von, nach, zeit, ankunft }) => {
  const km = Math.hypot((von.lat - nach.lat) * 111, (von.lon - nach.lon) * 111 * Math.cos((von.lat * Math.PI) / 180));
  const dauer = km * 36000 * bremse;
  const ab = ankunft ? Math.floor((+zeit - dauer) / 3600e3) * 3600e3 : Math.ceil(+zeit / 3600e3) * 3600e3;
  const ort = (o) => ({ name: o.name ?? 'Ort', lat: o.lat, lon: o.lon, tz: o.tz ?? 'Europe/Berlin' });
  return [{ legs: [{ mode: 'LONG_DISTANCE', displayName: 'EC 1', agencyName: 'DB Fernverkehr AG', from: ort(von), to: ort(nach), startTime: new Date(ab).toISOString(), endTime: new Date(ab + dauer).toISOString() }] }];
};

test('Gebiete: was ohne Fähre erreichbar ist', () => {
  const g = (land, lat, lon) => gebietVon({ land, lat, lon });
  for (const o of [['GB', 51.5, -0.1], ['SE', 59.3, 18.05], ['NO', 60.4, 5.3], ['IT', 38.1, 13.4], ['PL', 52.2, 21], ['DK', 55.7, 12.6]]) assert.equal(g(...o), 'KONTINENT', o.join());
  assert.equal(g('IT', 40.92, 9.5), 'SARDINIEN');
  assert.equal(g('IT', 40.84, 14.25), 'KONTINENT');
  assert.equal(g('FR', 42.7, 9.45), 'KORSIKA');
  assert.equal(g('FR', 43.7, 7.26), 'KONTINENT');
  assert.equal(g('ES', 39.57, 2.65), 'MALLORCA');
  assert.equal(g('ES', 41.38, 2.18), 'KONTINENT');
  assert.equal(g('GB', 54.6, -5.93), 'IE');
  assert.equal(g('SE', 57.64, 18.3), 'GOTLAND');
  assert.equal(g('FI', 60.17, 24.94), 'FI');
  assert.deepEqual([[37.98, 23.73], [35.34, 25.14], [36.42, 25.43], [37.09, 25.15], [37.1, 25.38], [39.62, 19.92], [39.5, 20.26], [38.25, 21.73]].map((o) => g('GR', ...o)), ['GR', 'KRETA', 'SANTORIN', 'PAROS', 'NAXOS', 'KORFU', 'GR', 'GR']);
});

test('Fahrplan: Wochentag, Gültigkeit und nächste Abfahrt', () => {
  const l = { von: { tz: 'Europe/Berlin' }, nach: { tz: 'Europe/Helsinki' }, abfahrten: [
    { tage: [1, 3], ab: '20:00', an: '09:00', anTag: 1, von: '2027-01-01', bis: '2027-03-31' },
    { tage: [5], ab: '22:00', an: '11:00', anTag: 1, von: '2027-06-01', bis: '2027-08-31' }] };
  assert.equal(abfahrtenAm(l, '2027-01-20').length, 1); // Mittwoch
  assert.equal(abfahrtenAm(l, '2027-01-20')[0].gesichert, true);
  assert.equal(abfahrtenAm(l, '2027-01-21').length, 0);
  assert.equal(abfahrtenAm(l, '2027-07-02')[0].ab, '22:00');
  assert.equal(abfahrtenAm(l, '2027-04-05').length, 0); // Pause zwischen zwei belegten Zeiträumen
  assert.equal(abfahrtenAm(l, '2027-09-03')[0].gesichert, false); // danach: gleicher Wochentag aus der letzten belegten Woche
  assert.equal(abfahrtenAm(l, '2027-09-04').length, 0);
  const f = naechste(l, new Date('2027-01-20T20:00:00Z'));
  assert.equal(f.ab.toISOString(), '2027-01-25T19:00:00.000Z');
  assert.equal(f.an.toISOString(), '2027-01-26T07:00:00.000Z'); // Helsinki ist eine Stunde voraus
  const r = naechste(l, new Date('2027-01-21T08:00:00Z'), { rueckwaerts: true });
  assert.equal(r.ab.toISOString(), '2027-01-20T19:00:00.000Z');
});

test('Bern–Helsinki: Zug und Fähre passen mit Hafenweg und Check-in zusammen', async () => {
  const roh = await sucheMitFaehre({ von: BERN, nach: HELSINKI, zeit: new Date('2027-01-20T06:00:00Z'), ankunft: false, fahrt: fahrt() });
  assert.ok(roh.length >= 2);
  for (const i of roh) {
    const v = analysieren(i, { heute: '2026-12-26', vonStadt: true, nachStadt: true });
    assert.ok(v.zuege.some((z) => z.faehre));
    assert.equal(v.an.land, 'FI');
    for (const u of v.umstiege) assert.notEqual(u.stufe, 'kritisch', `${v.schluessel}: ${u.text}`);
    const n = v.zuege.findIndex((z) => z.faehre);
    const l = linieMit(i.legs.find((x) => x.faehre).faehre);
    assert.ok(v.umstiege[n - 1].minuten >= checkinMin(l) + transferMin(l.von));
    const k = v.kaeufe.find((x) => x.faehre);
    assert.equal(k.shop.name, l.reederei);
    assert.match(v.plan, /zuerst die Fähre/);
  }
});

test('Ankunft bis: rückwärts gerechnet kommt niemand zu spät an', async () => {
  const bis = new Date('2027-01-24T12:00:00Z');
  const roh = await sucheMitFaehre({ von: BERN, nach: HELSINKI, zeit: bis, ankunft: true, fahrt: fahrt() });
  assert.ok(roh.length);
  for (const i of roh) assert.ok(Date.parse(i.legs.at(-1).endTime) <= +bis, i.legs.at(-1).endTime);
});

test('Ketten: Ziel bestimmt den Hafen, zwei Fähren nur ohne direkte Linie', () => {
  const ziel = (land, lat, lon) => ketten(BERN, { name: 'Z', land, lat, lon });
  assert.ok(ziel('GR', 37.98, 23.73).every((k) => k.linien.length === 1 && k.linien[0].nach.land === 'GR'));
  assert.ok(ziel('IT', 39.22, 9.11).length, 'Sardinien');
  assert.ok(ziel('ES', 39.57, 2.65).length, 'Mallorca');
  const dublinHelsinki = ketten({ name: 'Dublin', land: 'IE', lat: 53.35, lon: -6.25 }, HELSINKI);
  assert.ok(dublinHelsinki.length && dublinHelsinki.every((k) => k.linien.length === 2));
});

test('Kein Anschluss ab Hafen: Die Verbindung bleibt, mit klarem Hinweis', async () => {
  const nurHin = async (f) => (gebietVon(f.von) === 'KONTINENT' ? fahrt()(f) : []);
  const [i] = await sucheMitFaehre({ von: BERN, nach: { name: 'Athen', land: 'GR', lat: 37.99, lon: 23.72 }, zeit: new Date('2027-01-20T06:00:00Z'), ankunft: false, fahrt: nurHin });
  const v = analysieren(i, { heute: '2026-12-26', vonStadt: true, nachStadt: true });
  assert.equal(v.offen.wo, 'Ziel');
  assert.match(v.offen.strecke, /nach Athen/);
  assert.match(v.offen.text, /KTEL/);
});

test('Suche: über das Meer automatisch mit Fähre, sonst nur auf Wunsch', async () => {
  const optionen = { jetzt: new Date('2026-12-26T10:00:00Z'), hole: async () => [], teil: async () => [], land: () => fahrt() };
  const r = await suche({ von: BERN, nach: HELSINKI, datum: '2027-01-20' }, optionen);
  assert.equal(r.nurFaehre, true);
  assert.ok(r.verbindungen.length);
  assert.ok(r.verbindungen[0].etiketten.includes('Empfohlen'));
});

test('Athen: Patras und Igoumenitsa mit dem gleichen Schiff bleiben zwei Vorschläge', async () => {
  const athen = await stadt('Athen');
  const optionen = { jetzt: new Date('2026-12-26T10:00:00Z'), hole: async () => [], teil: async () => [], land: () => fahrt() };
  const r = await suche({ von: BERN, nach: athen, datum: '2027-01-20' }, optionen);
  const haefen = new Set(r.verbindungen.map((v) => v.an.ort.split(',')[0]));
  assert.ok(haefen.has('Patras') && haefen.has('Igoumenitsa'), [...haefen].join());
  for (const v of r.verbindungen) assert.match(v.offen.text, /KTEL/);
});

test('Saison: Sommerlinien gelten nicht als Muster für den Winter', () => {
  const l = linieMit('civitavecchia-olbia-grimaldi');
  for (const d of ['2027-01-20', '2027-04-30', '2027-10-15']) assert.equal(abfahrtenAm(l, d).length, 0, d);
  assert.ok(['2027-07-14', '2027-07-15', '2027-07-16'].some((d) => abfahrtenAm(l, d).length));
  const olbia = ketten(BERN, { name: 'Olbia', land: 'IT', lat: 40.92, lon: 9.5 }, { datum: '2027-01-20' });
  assert.ok(olbia.length && !olbia.some((k) => k.linien[0].id === l.id));
});

test('Fähre gewünscht: Die beste steht in der Liste, auch wenn der Zug schneller ist', async () => {
  const oslo = await stadt('Oslo');
  const zug = await fahrt()({ von: BERN, nach: oslo, zeit: new Date('2027-01-20T08:00:00Z') });
  const optionen = { jetzt: new Date('2026-12-26T10:00:00Z'), hole: async () => zug, teil: async () => [], land: () => fahrt() };
  const schiffe = async (faehre) => (await suche({ von: BERN, nach: oslo, datum: '2027-01-20', faehre }, optionen)).verbindungen.filter((v) => v.zuege.some((z) => z.faehre)).length;
  assert.equal(await schiffe(false), 0);
  assert.ok(await schiffe(true) > 0);
});

test('Umwege: eine freiwillige Fähre führt nicht am Ziel vorbei', () => {
  const o = (land, lat, lon) => ({ name: land, land, lat, lon });
  for (const k of ketten(BERN, o('EE', 59.44, 24.75))) assert.ok(!['SE', 'NO', 'GB'].includes(k.linien[0].nach.land), k.linien[0].id);
  for (const k of ketten(BERN, o('NO', 59.91, 10.75))) assert.notEqual(k.linien[0].von.land, 'SE', k.linien[0].id);
});

test('Irland: Zug und Fähre als ein Ticket', () => {
  const zug = produktVon({ modus: 'HIGHSPEED_RAIL', betreiber: 'Avanti West Coast', zug: 'Avanti', vonLand: 'GB', nachLand: 'GB' });
  const schiff = produktVon({ modus: 'FERRY', faehre: 'holyhead-dublin-stena', vonLand: 'GB', nachLand: 'IE' });
  assert.deepEqual(aufteilen([zug, schiff]).map((g) => g.shop), ['sailrail']);
  assert.deepEqual(aufteilen([zug]).map((g) => g.shop), ['nationalrail']);
  assert.deepEqual(aufteilen([schiff]).map((g) => g.shop), ['faehre:Stena Line']);
});

test('Orte: Inseln und kleine Bahnhöfe sind wählbar', async () => {
  assert.equal((await stadt('Bern')).name, 'Bern');
  assert.equal((await stadt('Zermatt')).land, 'CH');
  for (const h of HAFENORTE) assert.ok(staedteZu(h.name).length, h.name);
  for (const q of Object.values(QUELLEN)) assert.match(q.url, /^https:/);
});

test('Ausfall: an Tagen ohne Schiff schlägt das Tool die Linie nicht vor', () => {
  const l = { von: { tz: 'Europe/Stockholm' }, nach: { tz: 'Europe/Helsinki' }, ausfall: ['2027-01-19', '2027-01-20', '2027-01-23'], abfahrten: [{ tage: [1, 2, 3, 4, 5, 6, 7], ab: '07:00', an: '18:30', anTag: 0, von: null, bis: null }] };
  assert.deepEqual(['2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-23'].map((d) => abfahrtenAm(l, d).length), [1, 0, 0, 1, 0]);
});

test('Ketten: ein direktes Schiff von Ort zu Ort fällt nie weg', () => {
  const ort = (name, land, lat, lon) => ({ name, land, lat, lon });
  const [kiel, hamburg, oslo, stockholm, tallinn] = [ort('Kiel', 'DE', 54.3147, 10.1319), ort('Hamburg', 'DE', 53.5528, 10.0067), ort('Oslo', 'NO', 59.9104, 10.7531), ort('Stockholm', 'SE', 59.33, 18.058), ort('Tallinn', 'EE', 59.4405, 24.737)];
  for (const von of [kiel, hamburg]) assert.equal(ketten(von, oslo)[0].linien[0].id, 'kiel-oslo-colorline');
  assert.equal(ketten(stockholm, tallinn, { datum: '2027-01-12' })[0].linien[0].id, 'stockholm-tallinn-tallink');
  assert.ok(!ketten(BERN, { name: 'Paris', land: 'FR', lat: 48.88, lon: 2.355 }).length);
});

test('Fahrplan: ausserhalb des belegten Zeitraums steht dabei, von welchem Tag die Zeit stammt', () => {
  const l = { abfahrten: [{ tage: [1, 2, 3, 6, 7], ab: '23:00', an: '18:00', anTag: 1, von: '2026-12-14', bis: '2027-01-04' }, { tage: [4, 5], ab: '22:00', an: '17:00', anTag: 1, von: '2026-12-14', bis: '2026-12-25' }] };
  const am = (d) => abfahrtenAm(l, d).map((a) => [a.ab, a.gesichert, a.vom]);
  assert.deepEqual(am('2027-01-04'), [['23:00', true, null]]);
  assert.deepEqual(am('2027-07-12'), [['23:00', false, '2027-01-04']]); // Montag
  assert.deepEqual(am('2027-07-16'), [['22:00', false, '2026-12-25']]); // Freitag: am 1. Januar fährt nichts, darum die Woche davor
  assert.deepEqual(am('2027-01-01'), []);
});

test('Sommerfahrplan: gilt ab seinem ersten Tag, dazwischen zählt der nähere Zeitraum', () => {
  const winter = { tage: [1, 4], ab: '20:00', an: '07:00', anTag: 1, von: '2027-01-01', bis: '2027-01-31' };
  const sommer = { tage: [1, 2, 3, 4, 5, 6, 7], ab: '08:00', an: '14:00', anTag: 0, von: '2027-06-01', bis: '2027-09-30' };
  const am = (l, d) => abfahrtenAm(l, d).map((a) => [a.ab, a.gesichert, a.vom]);
  const l = { abfahrten: [winter], spaeter: [sommer] };
  assert.deepEqual(am(l, '2027-01-04'), [['20:00', true, null]]);
  assert.deepEqual(am(l, '2027-07-13'), [['08:00', true, null]]);
  assert.deepEqual(am(l, '2027-02-08'), [['20:00', false, '2027-01-25']]);
  assert.deepEqual(am(l, '2027-02-09'), []); // Dienstag im Winter
  assert.deepEqual(am(l, '2027-05-18'), [['08:00', false, '2027-06-01']]);
  assert.deepEqual(am(l, '2027-10-05'), [['08:00', false, '2027-09-28']]);
  const offen = { abfahrten: [{ ...winter, bis: null }], spaeter: [sommer] };
  assert.deepEqual([am(offen, '2027-05-31'), am(offen, '2027-06-07')], [[['20:00', false, null]], [['08:00', true, null]]]);
  const lang = { abfahrten: [{ ...winter, bis: '2027-06-10' }], spaeter: [sommer] };
  assert.deepEqual([am(lang, '2027-06-07'), am(lang, '2027-06-14')], [[['20:00', true, null]], [['08:00', true, null]]]);
});

const ATHEN = { name: 'Athen', land: 'GR', lat: 37.9838, lon: 23.7275, tz: 'Europe/Athens', art: 'stadt' };
const HERAKLION = { name: 'Heraklion', land: 'GR', lat: 35.343, lon: 25.144, tz: 'Europe/Athens', art: 'stadt' };
const nurZuege = async (f) => ([f.von, f.nach].some((o) => o.lat < 40.9 && o.lon > 19.3) ? [] : fahrt()(f)); // in Griechenland kennt der Dienst nichts
const CTX = { heute: '2026-12-29', vonStadt: true, nachStadt: true };

test('Griechische Inseln: ab Athen mit der Metro nach Piräus und aufs Schiff', async () => {
  const [i] = await sucheMitFaehre({ von: ATHEN, nach: HERAKLION, zeit: new Date('2027-07-14T10:00:00Z'), ankunft: false, fahrt: nurZuege });
  const v = analysieren(i, CTX);
  assert.equal(v.offen, null);
  assert.deepEqual([v.zuege.length, v.zuege[0].faehre, v.an.ort], [1, true, 'Hafen Heraklion']);
  assert.deepEqual(v.zubringer.map((z) => z.zug), ['Metro', 'Weg zum Hafen']);
  assert.ok(Date.parse(v.abIso) >= Date.parse('2027-07-14T10:00:00Z'));
  const [zurueck] = await sucheMitFaehre({ von: HERAKLION, nach: ATHEN, zeit: new Date('2027-07-16T09:00:00Z'), ankunft: true, fahrt: nurZuege });
  const r = analysieren(zurueck, { ...CTX, ankunft: true });
  assert.deepEqual([r.offen, r.zubringer.at(-1).zug], [null, 'Metro']);
  assert.ok(Date.parse(r.anIso) <= Date.parse('2027-07-16T09:00:00Z'));
});

test('Bern–Kreta: zwei Schiffe, dazwischen der Landweg von Patras nach Piräus', async () => {
  for (const [von, nach, ankunft] of [[BERN, HERAKLION, false], [BERN, HERAKLION, true], [HERAKLION, BERN, false], [HERAKLION, BERN, true]]) {
    const roh = await sucheMitFaehre({ von, nach, zeit: new Date('2027-07-14T06:00:00Z'), ankunft, fahrt: nurZuege });
    const alle = roh.map((i) => analysieren(i, { ...CTX, ankunft }));
    assert.ok(alle.length, `${von.name} ${ankunft}`);
    for (const v of alle) {
      const schiffe = v.zuege.filter((z) => z.faehre); assert.equal(schiffe.length, 2);
      assert.ok([v.ab.ort, v.an.ort].some((o) => /Heraklion/.test(o)), `${v.ab.ort} – ${v.an.ort}`); // nicht still nur bis Chania
      assert.equal(v.offen.wo, 'Mitte'); assert.match(v.offen.strecke, /Piräus/); assert.match(v.offen.text, /Athen/);
      assert.equal(v.zuege[v.offen.vorZug], schiffe[1]);
      assert.ok(Date.parse(schiffe[1].ab.iso) - Date.parse(schiffe[0].an.iso) >= v.offen.minuten * 60000); // Zeit für den Landweg
    }
    assert.ok(alle.some((v) => /Patras/.test(v.offen.strecke)));
  }
});

test('Korfu: im Sommer direkt ab Italien, sonst über Igoumenitsa', () => {
  const korfu = { name: 'Korfu', land: 'GR', lat: 39.624, lon: 19.9217 };
  assert.ok(ketten(BERN, korfu, { datum: '2027-07-14' }).every((k) => k.linien.length === 1));
  const winter = ketten(BERN, korfu, { datum: '2027-01-14' });
  assert.ok(winter.length && winter.every((k) => k.linien.length === 2 && k.linien[1].von.ort === 'Igoumenitsa'));
});

test('Jede Abfahrt einzeln belegt: vor der ersten und nach der Saison fährt nichts', () => {
  const hin = linieMit('toulon-ilerousse-corsicaferries'); const bonifacio = linieMit('bonifacio-santateresagallura-ichnusalines');
  assert.equal(abfahrtenAm(hin, hin.abfahrten[0].von).length, 1);
  assert.equal(abfahrtenAm({ ...hin, abfahrten: [{ ...hin.abfahrten[0], tage: [1, 2, 3, 4, 5, 6, 7] }] }, '2027-04-10').length, 0);
  assert.deepEqual(['2027-03-25', '2027-07-14', '2027-11-15'].map((d) => abfahrtenAm(bonifacio, d).length > 0), [false, true, false]);
  const [k] = ketten({ name: 'Bastia', land: 'FR', lat: 42.7, lon: 9.45 }, { name: 'Olbia', land: 'IT', lat: 40.92, lon: 9.5 }, { datum: '2027-07-14' });
  assert.deepEqual([k.linien[0].reederei, k.linien.length], ['Ichnusa Lines', 1]); // früher ging es nur über das Festland
});

test('Zwei Schiffe: Das erste fährt so spät, wie es für das zweite noch reicht', async () => {
  const roh = await sucheMitFaehre({ von: HERAKLION, nach: BERN, zeit: new Date('2027-07-24T04:00:00Z'), ankunft: false, fahrt: nurZuege });
  const abends = roh.map((i) => analysieren(i, CTX)).find((v) => /Igoumenitsa/.test(v.offen.strecke) && v.zuege[1].zug.includes('Grimaldi'));
  assert.deepEqual([abends.ab.datum, abends.ab.zeit], ['2027-07-24', '21:00']); // nicht das Schiff um 09:30, das nur länger warten lässt
});
