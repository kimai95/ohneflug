// Orte ohne Bahnhof: Vorschläge, Suche mit Linienbus und kleiner Fähre, und die Erklärung, wenn nichts fährt
import test from 'node:test';
import assert from 'node:assert/strict';
import './faehren-muster.mjs';
import { naechsteStadt, ortschaften, staedteZu, vorschlaege } from '../src/orte.mjs';
import { schiffsluecke } from '../src/faehren.mjs';
import { analysieren, zugName } from '../src/empfehlung.mjs';
import { gebietVon, landVon, LANDNAMEN } from '../src/land.mjs';
import { suche } from '../src/suche.mjs';
import { dauerText } from '../src/zeit.mjs';

const platz = (name, country, category, lat, lon, mehr = {}) => ({ type: 'PLACE', name, country, category, lat, lon, tz: 'Europe/Rome', areas: [], ...mehr });
const region = (name) => ({ areas: [{ name, adminLevel: 4 }] });
const LIVIGNO = platz('Livigno', 'IT', 'town', 46.538, 10.135, region('Lombardei'));
const dienst = (t, antwort) => t.mock.method(globalThis, 'fetch', async (url) => new Response(JSON.stringify(typeof antwort === 'function' ? antwort(new URL(url)) : antwort)));

test('Orte: aus der Antwort des Fahrplandiensts bleiben nur Ortschaften in Europa', () => {
  const o = ortschaften([platz('Livigno', 'IT', 'hotel_16', 46.5, 10.1), LIVIGNO, platz('Livigno', 'PL', 'apartment', 50, 20), platz('Livigno', 'US', 'town', 40, -80), { type: 'STOP', name: 'Livigno', country: 'IT', lat: 46.5, lon: 10.1 }], 'livigno');
  assert.deepEqual(o, [{ art: 'stadt', name: 'Livigno', zusatz: 'Lombardei, Italien', land: 'IT', lat: 46.538, lon: 10.135, tz: 'Europe/Rome', linienbus: true }]);
});

test('Orte: der genaue Name zuerst, Insel und Hauptort nur einmal, lange Regionen nur zur Unterscheidung', () => {
  const namen = (roh, text) => ortschaften(roh, text).map((o) => `${o.name} (${o.zusatz})`);
  assert.deepEqual(namen([platz('Iostanbúl', 'TR', 'place_6', 41, 29), platz('Ios', 'GR', 'island', 36.7, 25.2)], 'ios'), ['Ios (Griechenland)', 'Iostanbúl (Türkei)']);
  const lang = region('Gespanschaft Split-Dalmatien');
  assert.deepEqual(namen([platz('Hvar', 'HR', 'island', 43.19, 16.36, lang), platz('Hvar', 'HR', 'town', 43.17, 16.44, lang)], 'hvar'), ['Hvar (Kroatien)']);
  assert.deepEqual(namen([platz('Samos', 'ES', 'town', 42.7, -7.3, region('Galicien')), platz('Samos', 'GR', 'town', 37.7, 26.9, region('Ägäis'))], 'samos'), ['Samos (Galicien, Spanien)', 'Samos (Ägäis, Griechenland)']);
  assert.deepEqual(namen([platz('Inseldorf', 'DE', 'hamlet', 50, 8), platz('Inseldorfen', 'DE', 'hamlet', 51, 9)], 'inseldorf'), ['Inseldorf (Deutschland)']); // Weiler nur beim genauen Namen
});

test('Orte: Island hat beim Fahrplandienst eine fremde Zeitzone', () => {
  const [o] = ortschaften([platz('Húsavík', 'IS', 'town', 66.04, -17.34, { tz: 'Africa/Abidjan' })], 'husavik');
  assert.equal(o.tz, 'Atlantic/Reykjavik');
  assert.equal(landVon({ tz: 'Africa/Abidjan', lat: 65.6, lon: -18 }), 'IS');
});

test('Vorschläge: bekannte Städte brauchen keine Abfrage, unklare Namen eine', async (t) => {
  const hinaus = dienst(t, [LIVIGNO]);
  for (const name of ['Zürich', 'Barc', 'Island', 'Nordkap', 'Skye']) assert.ok((await vorschlaege(name)).length, name);
  assert.equal(hinaus.mock.callCount(), 0);
  assert.equal((await vorschlaege('Livigno'))[0].linienbus, true);
  assert.equal(hinaus.mock.callCount(), 1);
  assert.match(String(hinaus.mock.calls[0].arguments[0]), /geocode\?text=Livigno/);
});

test('Vorschläge: geläufige Namen führen zum richtigen Ort', () => {
  const erster = (n) => staedteZu(n)[0];
  assert.deepEqual(['Island', 'Reykjavik', 'Nordkap', 'Bornholm', 'Skye', 'Texel', 'Teneriffa', 'Zypern', 'Gozo', 'Åland', 'Sylt', 'Delphi'].map((n) => erster(n)?.name), ['Reykjavík', 'Reykjavík', 'Honningsvåg', 'Rønne', 'Portree', 'Den Burg', 'Santa Cruz de Tenerife', 'Limassol', 'Victoria', 'Mariehamn', 'Westerland', 'Delfi']);
  assert.ok(staedteZu('Island').some((o) => o.name === 'Seyðisfjörður'));
  assert.equal(erster('Seydisfjordur').name, 'Seyðisfjörður');
});

test('Vorschläge: hat der Ort einen Bahnhof in der Liste, gilt dieser', async (t) => {
  dienst(t, [platz('Zernez', 'CH', 'village', 46.699, 10.093), platz('Livigno', 'IT', 'town', 46.538, 10.135)]);
  const z = await vorschlaege('Zernez');
  assert.equal(z[0].art, 'bahnhof');
  assert.ok(!z.some((o) => o.linienbus));
});

test('Vorschläge: antwortet der Fahrplandienst nicht, bleiben die eigenen Listen', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('weg'); });
  assert.deepEqual(await vorschlaege('Unbekanntdorf'), []);
  assert.ok((await vorschlaege('Kiewit')).length);
});

test('Gebiete: Inseln ohne Landweg, jedes mit einem Namen', () => {
  const g = (land, lat, lon) => gebietVon({ land, lat, lon });
  assert.deepEqual([g('IS', 64.1, -21.9), g('CY', 34.7, 33), g('PT', 32.6, -16.9), g('PT', 37.7, -25.7), g('PT', 38.7, -9.1), g('NO', 78.2, 15.6), g('NO', 71, 26), g('JE', 49.2, -2.1)], ['IS', 'CY', 'MADEIRA', 'AZOREN', 'KONTINENT', 'SPITZBERGEN', 'KONTINENT', 'JE']);
  assert.equal(landVon({ tz: 'Europe/Belgrade', lat: 42.66, lon: 21.16 }), 'XK');
  assert.equal(landVon({ tz: 'Europe/Belgrade', lat: 44.8, lon: 20.46 }), 'RS');
  for (const land of ['XK', 'CY', 'JE', 'GG', 'IM', 'GI', 'SM']) assert.ok(LANDNAMEN[land], land);
});

// ---------- Schiffe, die gerade nicht fahren ----------

const ort = (n) => staedteZu(n)[0];
test('Kein Schiff: sagt, wann das nächste fährt und ab wann sich die Suche lohnt', () => {
  const l = schiffsluecke(ort('Zürich'), ort('Reykjavik'), '2027-01-20');
  assert.deepEqual([l.art, l.reederei, l.von, l.nach, l.ab, l.bis], ['pause', 'Smyril Line', 'Hirtshals', 'Seyðisfjörður', '2027-03-28', '2027-11-04']);
  assert.ok(l.suchtag >= '2027-03-25' && l.suchtag < l.ab, l.suchtag); // genug Zeit für die Anreise
  const r = schiffsluecke(ort('Reykjavik'), ort('Zürich'), '2027-01-20');
  assert.deepEqual([r.art, r.von, r.ab], ['pause', 'Seyðisfjörður', '2027-04-01']);
  assert.equal(schiffsluecke(ort('Zürich'), ort('Reykjavik'), '2027-06-13'), null);
  assert.deepEqual([schiffsluecke(ort('Zürich'), ort('Reykjavik'), '2027-11-20')].map((x) => [x.art, x.bis]), [['vorbei', '2027-10-31']]);
});

test('Kein Schiff: Inseln ohne Linie und Linien ohne Fahrplan', () => {
  assert.deepEqual(schiffsluecke(ort('Zürich'), ort('Zypern'), '2027-06-13'), { art: 'keins', ort: 'Limassol' });
  assert.deepEqual(schiffsluecke(ort('Zürich'), ort('Åland'), '2027-06-13'), { art: 'keins', ort: 'Mariehamn' });
  assert.equal(ortschaften([platz('Eckerö', 'FI', 'village', 60.2, 19.5, { tz: 'Europe/Mariehamn' })], 'eckerö')[0].land, 'AX');
  assert.deepEqual(schiffsluecke(ort('Madeira'), ort('Zürich'), '2027-06-13'), { art: 'keins', ort: 'Funchal' });
  const malta = schiffsluecke(ort('Zürich'), ort('Malta'), '2027-06-13');
  assert.deepEqual([malta.art, malta.reederei], ['ohne', 'Virtu Ferries']);
  assert.match(malta.url, /^https:/);
});

// ---------- Suche ----------

const ZERNEZ = { name: 'Zernez, staziun', lat: 46.699, lon: 10.093, tz: 'Europe/Zurich' };
const ZUERICH = { name: 'Zürich HB', lat: 47.378, lon: 8.54, tz: 'Europe/Zurich' };
const HALT = { name: 'Centro Bus Station', lat: 46.54, lon: 10.137, tz: 'Europe/Rome' };
const leg = (mode, from, to, startTime, endTime, mehr = {}) => ({ mode, from, to, startTime: `2027-01-12T${startTime}:00Z`, endTime: `2027-01-12T${endTime}:00Z`, ...mehr });
const BUS = leg('BUS', ZERNEZ, HALT, '09:31', '10:11', { displayName: '815', agencyName: 'Silvestri' });
const REISE = { legs: [leg('REGIONAL_RAIL', ZUERICH, ZERNEZ, '06:00', '08:28', { displayName: 'RE13', agencyName: 'Rhätische Bahn' }), BUS, leg('WALK', HALT, { name: 'END', lat: 46.538, lon: 10.135 }, '10:11', '10:27')] };
const NACH = { art: 'stadt', name: 'Livigno', land: 'IT', lat: 46.538, lon: 10.135, tz: 'Europe/Rome', linienbus: true };
const VON = { art: 'stadt', name: 'Zürich', land: 'CH', lat: 47.378, lon: 8.54, tz: 'Europe/Zurich' };
const ctx = { heute: '2026-12-29', vonStadt: true, nachStadt: false, linienbus: true, orte: { Start: false, Ziel: NACH } };

test('Linienbus: eigene Fahrt mit Zeit, Ortsnamen an der Haltestelle und dem Weg zu Fuss', () => {
  const v = analysieren(REISE, ctx);
  assert.deepEqual(v.zuege.map((z) => [z.zug, z.bus, z.linienbus, z.ab.zeit, z.an.ort]), [['RE13', false, false, '07:00', 'Zernez, staziun'], ['Bus 815', true, true, '10:31', 'Livigno, Centro Bus Station']]);
  assert.deepEqual(v.zubringer.map((z) => [z.zug, z.dauerMin, z.nach, z.fuss]), [['Zu Fuss', 16, 'Livigno', true]]);
  assert.match(v.umstiege[0].text, /Verpasst du den Bus, wartest du auf den nächsten/);
  assert.equal(v.kaeufe[1].shop, null);
  assert.match(v.kaeufe[1].hinweise.join(' '), /Silvestri.*beim Einsteigen/);
  // Ohne diese Angabe bleibt der kurze Bus Nahverkehr am Rand
  assert.equal(analysieren(REISE, { heute: '2026-12-29' }).zuege.length, 1);
});

test('Linienbus: mehrere vom gleichen Betreiber sind ein Ticket, das Postauto gehört zur SBB', () => {
  const [a, b, c] = [[65.2, -14], [65.6, -18], [64.1, -21.9]].map(([lat, lon], i) => ({ name: `Halt ${i}`, lat, lon, tz: 'Atlantic/Reykjavik' }));
  const v = analysieren({ legs: [leg('BUS', a, b, '08:00', '11:30', { displayName: '56', agencyName: 'Strætó' }), leg('BUS', b, c, '13:00', '19:00', { displayName: '57', agencyName: 'Strætó' })] }, { ...ctx, orte: {} });
  assert.deepEqual([v.kaeufe.length, v.zuege.map((z) => z.zug)], [1, ['Bus 56', 'Bus 57']]);
  assert.match(v.kaeufe[0].hinweise.join(' '), /2 Fahrten/);
  assert.doesNotMatch(v.umstiege[0].text, /weiterbefördern/);
  const post = analysieren({ legs: [REISE.legs[0], leg('BUS', ZERNEZ, { name: 'Müstair', lat: 46.62, lon: 10.45, tz: 'Europe/Zurich' }, '09:15', '10:20', { displayName: '811', agencyName: 'PostAuto AG' })] }, { ...ctx, orte: {} });
  assert.deepEqual([post.kaeufe.length, post.kaeufe[0].shop.id], [1, 'sbb']);
});

test('Kleine Fähre und Seilbahn: Name statt Nummer, kein langer Check-in', () => {
  const [a, b] = [{ name: 'Den Helder', lat: 52.963, lon: 4.78, tz: 'Europe/Amsterdam' }, { name: "'t Horntje", lat: 53.004, lon: 4.79, tz: 'Europe/Amsterdam' }];
  const zug = leg('REGIONAL_RAIL', { name: 'Amsterdam Centraal', lat: 52.379, lon: 4.9, tz: 'Europe/Amsterdam' }, a, '08:00', '09:15', { displayName: 'IC 1', agencyName: 'NS' });
  const v = analysieren({ legs: [zug, leg('FERRY', a, b, '09:30', '09:50', { displayName: 'Veer', agencyName: 'TESO' })] }, { ...ctx, orte: {} });
  assert.deepEqual([v.zuege[1].zug, v.zuege[1].schiff, v.zuege[1].faehre, v.umstiege[0].stufe], ['Fähre TESO', true, false, 'knapp']);
  assert.match(v.umstiege[0].text, /Verpasst du das Schiff/);
  assert.equal(zugName({ mode: 'AERIAL_LIFT', displayName: '24600' }), 'Seilbahn');
  assert.equal(zugName({ mode: 'COACH', displayName: 'FlixBus N1152' }), 'FlixBus N1152');
});

const jetzt = new Date('2026-12-29T12:00:00Z');
const frage = { von: VON, nach: NACH, datum: '2027-01-12', zeit: '06:00' };
test('Suche: zu Orten ohne Bahnhof gehören Linienbus und kleine Fähre von Anfang an', async () => {
  const gesehen = [];
  const r = await suche(frage, { jetzt, hole: async (x) => { gesehen.push(x.linienbus); return [REISE]; }, teil: async () => [], land: () => async () => [] });
  assert.deepEqual([r.linienbus, r.ersatzBus, r.luecke, r.verbindungen.length], [true, false, null, 1]);
  assert.deepEqual(new Set(gesehen), new Set([true]));
});

test('Suche: der Bus kommt auch bei Bahnhöfen dazu, wenn die Bahn allein nicht reicht', async () => {
  const gesehen = [];
  const r = await suche({ ...frage, nach: { ...NACH, linienbus: undefined } }, { jetzt, hole: async (x) => { gesehen.push(Boolean(x.linienbus)); return x.linienbus ? [REISE] : []; }, teil: async () => [], land: () => async () => [] });
  assert.deepEqual([gesehen, r.ersatzBus, r.verbindungen[0].zuege.length], [[false, true], true, 2]);
});

test('Suche: fährt nichts bis zum Ort, nennt sie eine Stadt in der Nähe', async () => {
  const hvar = { art: 'stadt', name: 'Hvar', land: 'HR', lat: 43.172, lon: 16.442, tz: 'Europe/Zagreb', linienbus: true };
  const nichts = { jetzt, hole: async () => [], teil: async () => [], land: () => async () => [] };
  const r = await suche({ ...frage, nach: hvar }, nichts);
  assert.deepEqual([r.luecke.art, r.luecke.ort, r.luecke.start, r.luecke.stadt.name], ['ort', 'Hvar', false, 'Split']);
  assert.equal((await suche({ ...frage, von: hvar, nach: VON }, nichts)).luecke.start, true);
  assert.equal(naechsteStadt({ name: 'Mitten im Meer', land: 'IS', lat: 60, lon: -30 }), null);
  const winter = await suche({ ...frage, nach: ort('Reykjavik') }, nichts);
  assert.equal(winter.luecke.art, 'pause');
});

test('Die Abfrage verlangt alle Verkehrsmittel und einen längeren Weg zu Fuss', async (t) => {
  const hinaus = dienst(t, { itineraries: [] });
  const { sucheVerbindungen, sucheLand } = await import('../src/fahrplan.mjs');
  const letzte = () => new URL(hinaus.mock.calls.at(-1).arguments[0]).searchParams;
  await sucheVerbindungen({ von: VON, nach: NACH, zeit: jetzt, linienbus: true });
  assert.match(letzte().get('transitModes'), /RAIL,COACH,BUS,FERRY/);
  assert.equal(letzte().get('maxPostTransitTime'), '1500');
  await sucheVerbindungen({ von: VON, nach: { ...NACH, lat: 46.6 }, zeit: jetzt });
  assert.deepEqual([letzte().get('transitModes'), letzte().get('maxPostTransitTime')], ['RAIL', null]);
  await sucheLand('IS', false)({ von: { lat: 65.26, lon: -14 }, nach: ort('Reykjavik'), zeit: jetzt });
  assert.equal(letzte().get('maxTravelTime'), '4320');
});

test('Karte «Wohin?»: ab einem Ort ohne Bahn nennt sie eine Stadt mit Bahnhof', async () => {
  const { wohin } = await import('../src/wohin.mjs');
  const leer = async () => new Blob(['{"all":[]}']).stream();
  await assert.rejects(wohin({ von: { ...NACH, name: 'Livigno ohne Bahn' }, datum: '2027-01-12' }, { jetzt, hole: leer }), /In Livigno ohne Bahn fährt keine Bahn.*zum Beispiel /);
});

test('Reisetag: findet auch den Linienbus wieder, und Plan B sucht mit Bus weiter', async () => {
  const { reisetag, planB } = await import('../src/unterwegs.mjs');
  const v = analysieren(REISE, ctx);
  const eintrag = { id: 'x', frage: { von: VON, nach: NACH, reisende: { ohne: 1 } }, verbindung: v };
  const gefragt = []; let suchte = null;
  const dienst = { abfahrten: async (x) => { gefragt.push(x.linienbus); return []; }, zuglauf: async () => null, suche: async (x) => { suchte = x; return []; } };
  const am = Date.parse('2027-01-12T08:00:00Z');
  const tag = await reisetag(eintrag, { jetzt: am, dienst });
  assert.equal(tag.zuege.length, 2);
  assert.deepEqual(gefragt, [false, true]);
  await planB(eintrag, 1, { jetzt: am, dienst });
  assert.deepEqual([suchte.linienbus, suchte.nach.name], [true, 'Livigno']);
});

test('Lange Reisen stehen in Tagen da', () => {
  assert.deepEqual([90, 2879, 2880, 6500].map(dauerText), ['1 Std. 30 Min.', '47 Std. 59 Min.', '2 Tage', '4 Tage 12 Std.']);
});
