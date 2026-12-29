import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { landVon } from '../src/land.mjs';
import { fahrplanwechsel, ortszeitNachUtc, ortszeit } from '../src/zeit.mjs';
import { produktVon, SHOPS, QUELLEN } from '../src/regeln.mjs';
import { analysieren, aufteilen, verkaufsstand, umsteigebedarf, bahnhofName, kaufplan } from '../src/empfehlung.mjs';
import { schaetzung, suche, vergleichstag, Eingabefehler } from '../src/suche.mjs';
import { staedteZu } from '../src/orte.mjs';
import { Fahrplanfehler } from '../src/fahrplan.mjs';

const muster = (n) => JSON.parse(fs.readFileSync(new URL(`./muster-${n}.json`, import.meta.url)));
const stadt = (n) => staedteZu(n)[0];
const sucheMit = (n, a, b, extra = {}, jetzt = '2026-12-26T10:00:00Z') => suche({ von: stadt(a), nach: stadt(b), datum: '2027-01-20', ...extra }, { jetzt: new Date(jetzt), hole: async () => muster(n), teil: async () => [] });

test('Land: Zeitzonen, die mehrere Länder abdecken', () => {
  const faelle = [
    ['DE', 'Europe/Berlin', 53.55, 10.0], ['DE', 'Europe/Berlin', 54.78, 9.44], ['DE', 'Europe/Berlin', 54.91, 8.31], ['DK', 'Europe/Berlin', 55.67, 12.57], ['DK', 'Europe/Berlin', 56.15, 10.2],
    ['SE', 'Europe/Berlin', 55.61, 13.0], ['SE', 'Europe/Berlin', 57.71, 11.97], ['SE', 'Europe/Berlin', 59.33, 18.06], ['NO', 'Europe/Berlin', 59.91, 10.75], ['NO', 'Europe/Berlin', 60.39, 5.33], ['NO', 'Europe/Berlin', 68.44, 17.44],
    ['HR', 'Europe/Belgrade', 45.80, 15.98], ['HR', 'Europe/Belgrade', 43.50, 16.44], ['SI', 'Europe/Belgrade', 46.06, 14.51], ['SI', 'Europe/Belgrade', 46.55, 15.65], ['RS', 'Europe/Belgrade', 44.79, 20.45],
    ['BE', 'Europe/Brussels', 50.84, 4.34], ['BE', 'Europe/Brussels', 51.22, 4.42], ['BE', 'Europe/Brussels', 50.62, 5.57], ['BE', 'Europe/Brussels', 49.68, 5.81], ['NL', 'Europe/Brussels', 52.38, 4.9], ['NL', 'Europe/Brussels', 50.85, 5.71], ['LU', 'Europe/Brussels', 49.6, 6.13],
    ['CZ', 'Europe/Prague', 50.08, 14.44], ['CZ', 'Europe/Prague', 49.19, 16.61], ['SK', 'Europe/Prague', 48.16, 17.11], ['CH', 'Europe/Zurich', 47.55, 7.59],
  ];
  for (const [land, tz, lat, lon] of faelle) assert.equal(landVon({ tz, lat, lon }), land, `${tz} ${lat},${lon}`);
  assert.equal(landVon({ tz: undefined, lat: 0, lon: 0 }), null);
});

test('Zeit: Winter, Sommer und andere Zeitzonen', () => {
  assert.equal(ortszeitNachUtc('2027-01-20', '07:00', 'Europe/Zurich').toISOString(), '2027-01-20T06:00:00.000Z');
  assert.equal(ortszeitNachUtc('2027-07-01', '07:00', 'Europe/Zurich').toISOString(), '2027-07-01T05:00:00.000Z');
  assert.equal(ortszeitNachUtc('2027-07-01', '07:00', 'Europe/Lisbon').toISOString(), '2027-07-01T06:00:00.000Z');
  assert.deepEqual(ortszeit('2027-01-20T23:30:00Z', 'Europe/Zurich'), { datum: '2027-01-21', zeit: '00:30' });
});

test('Kaufregeln: jede Zuordnung zeigt auf einen bekannten Shop und bekannte Quellen', () => {
  const laender = ['CH', 'DE', 'AT', 'FR', 'IT', 'ES', 'PT', 'GB', 'BE', 'NL', 'LU', 'DK', 'SE', 'NO', 'PL', 'CZ', 'SK', 'HU', 'SI', 'HR', 'RS', 'RO', 'BG', 'GR', null];
  const betreiber = ['', 'SBB', 'SNCF VOYAGEURS', 'RENFE OPERADORA', 'TRENITALIA', 'DB Fernverkehr AG', 'Eurostar', 'ÖBB', 'Trenord', 'BahnTouristikExpress'];
  for (const vonLand of laender) for (const nachLand of laender) for (const b of betreiber) for (const modus of ['HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL', 'REGIONAL_RAIL']) {
    const r = produktVon({ modus, betreiber: b, zug: 'X 1', vonLand, nachLand });
    for (const s of [...r.kern, ...r.mit, ...r.geprueft]) assert.ok(SHOPS[s], `Shop ${s}`);
    for (const q of [...r.quellen, ...(r.vorverkauf?.quellen ?? [])]) assert.ok(QUELLEN[q], `Quelle ${q}`);
    if (r.belegt && r.kern.length) assert.ok(r.quellen.length, `${r.art} gilt als belegt, hat aber keine Quelle`);
  }
});

test('Kaufregeln: Renfe-AVE aus Frankreich nur bei Renfe, TGV nach Spanien nur bei SNCF', () => {
  assert.deepEqual(produktVon({ modus: 'HIGHSPEED_RAIL', betreiber: 'RENFE OPERADORA', zug: 'AVE 09742', vonLand: 'FR', nachLand: 'ES' }).kern, ['renfe']);
  assert.deepEqual(produktVon({ modus: 'HIGHSPEED_RAIL', betreiber: 'SNCF VOYAGEURS', zug: 'TGV INOUI 9715', vonLand: 'FR', nachLand: 'ES' }).kern, ['sncf']);
});

test('Aufteilung: möglichst wenige Tickets, unbekannte Züge einzeln', () => {
  const q = (kern, mit = []) => ({ kern, mit });
  assert.deepEqual(aufteilen([q(['db', 'sbb']), q(['db', 'nsint'])]).map((g) => g.shop), ['db']);
  assert.deepEqual(aufteilen([q(['sbb'], ['db']), q(['sncf', 'sbb']), q(['renfe'])]).map((g) => [g.shop, g.start, g.ende]), [['sbb', 0, 2], ['renfe', 2, 3]]);
  assert.deepEqual(aufteilen([q(['db']), q([])]).map((g) => g.shop), ['db', null]);
  // Ein reiner Zubringer macht einen Shop nicht zum Verkäufer
  assert.deepEqual(aufteilen([q(['sbb'], ['db'])]).map((g) => g.shop), ['sbb']);
});

test('Vorverkauf: feste Termine und rollende Fristen', () => {
  const lyria = produktVon({ modus: 'HIGHSPEED_RAIL', betreiber: 'SNCF VOYAGEURS', zug: 'TGV Lyria 9210', vonLand: 'CH', nachLand: 'FR' });
  assert.equal(verkaufsstand(lyria, '2027-06-01', '2026-12-26').stufe, 'offen');
  assert.deepEqual([verkaufsstand(lyria, '2027-08-01', '2026-12-26').stufe, verkaufsstand(lyria, '2027-08-01', '2026-12-26').ab], ['zu', '2027-03-10']);
  const pl = produktVon({ modus: 'LONG_DISTANCE', betreiber: 'PKP Intercity', zug: 'EIC 247', vonLand: 'DE', nachLand: 'PL' });
  assert.deepEqual([verkaufsstand(pl, '2027-04-01', '2026-12-26').stufe, verkaufsstand(pl, '2027-04-01', '2026-12-26').ab], ['zu', '2027-01-31']);
  assert.equal(verkaufsstand(pl, '2027-01-20', '2026-12-26').stufe, 'offen');
});

test('Umsteigebedarf: getrennte Tickets und Paris brauchen mehr Zeit', () => {
  const o = (name, lat, lon, land = 'FR') => ({ name, lat, lon, land });
  const est = o('Paris Est', 48.8766, 2.3592); const nord = o('Paris-Nord', 48.8809, 2.3553); const lyon = o('Paris Gare de Lyon', 48.8443, 2.3744);
  const b = (nach, von, checkin, getrennt = true) => umsteigebedarf({ nach }, { von, produkt: { checkin } }, { getrennt, zugbindung: true, wegMin: 8 });
  assert.deepEqual([b(est, nord, true).min, b(lyon, nord, true).min, b(est, nord, false).min, b(lyon, nord, false).min], [60, 105, 40, 60]);
  const part = o('Lyon Part Dieu', 45.76, 4.86);
  assert.equal(b(part, part, false).min, 30);
  assert.equal(b(part, part, false, false).min, 8);
});

test('Bahnhofsnamen werden lesbar', () => {
  assert.equal(bahnhofName('MILANO CENTRALE'), 'Milano Centrale');
  assert.equal(bahnhofName('ZUERICH HB'), 'Zürich HB');
  assert.equal(bahnhofName('Paris Gare de Lyon Hall 1 - 2'), 'Paris Gare de Lyon');
  assert.equal(bahnhofName('FRANKFURT(MAIN)HBF'), 'Frankfurt(Main) Hbf');
  assert.equal(bahnhofName('BASEL SBB'), 'Basel SBB');
});

test('Zürich–Barcelona: ein Ticket über Paris, Warnung bei 13 Minuten in Lyon', async () => {
  const r = await sucheMit('zuerich-barcelona', 'Zürich', 'Barcelona');
  const [erste] = r.verbindungen;
  assert.ok(erste.etiketten.includes('Empfohlen'));
  assert.equal(erste.kaeufe.length, 1);
  assert.equal(erste.kaeufe[0].shop.name, 'SNCF Connect');
  const knapp = r.verbindungen.find((v) => v.umstiege.some((u) => u.minuten === 13));
  assert.ok(knapp?.warnung);
  assert.equal(knapp.umstiege.at(-1).stufe, 'kritisch');
  assert.ok(knapp.umstiege.at(-1).getrennt);
});

test('Basel–London: die Empfehlung hält die Umsteigezeit in Paris ein', async () => {
  const r = await sucheMit('basel-london', 'Basel', 'London');
  assert.ok(r.verbindungen[0].etiketten.includes('Empfohlen'));
  assert.ok(!r.verbindungen[0].warnung);
});

test('Zu knapper Umstieg: sucht späteren Anschluss und früheren Zubringer, höchstens vier Abfragen', async () => {
  const roh = muster('zuerich-barcelona').filter((i) => i.legs.some((l) => /AVE 09742/.test(l.displayName ?? '')) && i.legs.some((l) => /TER 96564/.test(l.displayName ?? '')));
  assert.ok(roh.length);
  const fragen = [];
  const teil = async (f) => {
    fragen.push(f);
    if (!f.ankunft) return [];
    // Zubringer eine Stunde früher
    const davor = roh[0].legs.slice(0, roh[0].legs.findIndex((l) => /TER 96564/.test(l.displayName ?? '')) + 1);
    const frueher = (t) => new Date(Date.parse(t) - 3600e3).toISOString();
    return [{ legs: davor.map((l) => ({ ...l, startTime: frueher(l.startTime), endTime: frueher(l.endTime) })) }];
  };
  const r = await suche({ von: stadt('Zürich'), nach: stadt('Barcelona'), datum: '2027-01-20', zeit: '06:00' }, { jetzt: new Date('2026-12-26T10:00:00Z'), hole: async () => roh, teil });
  assert.ok(fragen.length >= 2 && fragen.length <= 4);
  assert.ok(r.verbindungen[0].etiketten.includes('Empfohlen'));
  assert.equal(r.verbindungen[0].umstiege.at(-1).minuten, 73);
  assert.ok(!r.verbindungen[0].warnung);
});

test('Zürich–Stockholm: jeder Zug gehört zu genau einem Ticket', async () => {
  const r = await sucheMit('zuerich-stockholm', 'Zürich', 'Stockholm');
  assert.ok(r.verbindungen.length);
  assert.ok(r.verbindungen.flatMap((v) => v.kaeufe).some((k) => k.shop?.name === 'RDC Nachtexpress'));
  for (const v of r.verbindungen) {
    assert.equal(v.umstiege.length, v.zuege.length - 1);
    assert.deepEqual([...new Set(v.zuege.map((z) => z.kauf))], v.kaeufe.map((k) => k.nr));
    assert.equal(v.kaeufe.reduce((n, k) => n + k.zuege.length, 0), v.zuege.length);
    // Für die Karte: jeder Zug hat den Weg vom Einstieg über die Halte bis zum Ausstieg
    for (const z of v.zuege) assert.ok(z.weg.length >= 2 && z.weg.every(([lat, lon]) => lat > 34 && lat < 72 && lon > -11 && lon < 45), z.zug);
  }
});

test('Kaufplan: warten, wenn ein Teil noch nicht im Verkauf ist', () => {
  const k = (nr, preisart, stufe, ab = null) => ({ nr, preisart, verkauf: { stufe, ab } });
  assert.match(kaufplan([k(1, 'dynamisch', 'offen'), k(2, 'dynamisch', 'zu', '2027-03-10')]), /Kauf noch nichts.*Ticket 2.*10\.3\.2027/);
  assert.match(kaufplan([k(1, 'fest', 'offen'), k(2, 'dynamisch', 'offen')]), /zuerst Ticket 2/);
  assert.match(kaufplan([k(1, 'fest', 'offen')]), /Reisetag/);
});

test('Eingaben: falsche Angaben geben verständliche Meldungen', async () => {
  const gut = { von: stadt('Bern'), nach: stadt('Rom'), datum: '2027-01-20' };
  const opt = { jetzt: new Date('2026-12-26T10:00:00Z'), hole: async () => [] };
  await assert.rejects(suche({ ...gut, von: null }, opt), Eingabefehler);
  await assert.rejects(suche({ ...gut, datum: '20.1.2027' }, opt), Eingabefehler);
  await assert.rejects(suche({ ...gut, datum: '2026-01-01' }, opt), /Vergangenheit/);
  await assert.rejects(suche({ ...gut, datum: '2028-06-01' }, opt), /ein Jahr/);
  await assert.rejects(suche({ ...gut, datum: '2027-13-45' }, opt), Eingabefehler);
  await assert.rejects(suche({ ...gut, nach: gut.von }, opt), /gleich/);
  assert.deepEqual((await suche(gut, opt)).verbindungen, []);
});

test('Städte: deutsche und fremde Schreibweisen', () => {
  for (const [q, n] of [['neapel', 'Neapel'], ['Napoli', 'Neapel'], ['zurich', 'Zürich'], ['Genève', 'Genf'], ['krakow', 'Krakau'], ['Paris', 'Paris']]) assert.equal(stadt(q)?.name, n);
});

test('Bewertung: die Empfehlung liegt nahe am Wunsch und steigt nicht mitten in der Nacht um', async () => {
  const r = await sucheMit('zuerich-stockholm', 'Zürich', 'Stockholm');
  const [erste] = r.verbindungen;
  assert.ok(erste.ab.zeit < '15:00', `Abfahrt ${erste.ab.zeit}`);
  if (r.verbindungen.some((v) => !v.umstiege.some((u) => u.nachts))) assert.ok(!erste.umstiege.some((u) => u.nachts));
});

test('Weit voraus: gleicher Wochentag in der gesicherten Zeit', () => {
  assert.equal(vergleichstag('2027-01-20', '2026-12-26'), '2027-01-20');
  for (const d of ['2027-01-23', '2027-02-17', '2027-08-10', '2027-12-26']) {
    const e = vergleichstag(d, '2026-12-26');
    assert.equal(new Date(e).getUTCDay(), new Date(d).getUTCDay());
    const voraus = (Date.parse(e) - Date.parse('2026-12-26')) / 864e5;
    assert.ok(voraus > 20 && voraus <= 27, `${d}: ${voraus}`);
  }
});

test('Weit voraus mit Frankreich: Schätzung, Verkaufstermin gilt für das echte Datum', async () => {
  const fragen = [];
  const r = await suche({ von: stadt('Zürich'), nach: stadt('Barcelona'), datum: '2027-08-10' }, { jetzt: new Date('2026-12-26T10:00:00Z'), hole: async (f) => { fragen.push(f.zeit.toISOString()); return muster('zuerich-barcelona'); }, teil: async () => [] });
  assert.deepEqual(fragen, ['2027-01-19T06:00:00.000Z']);
  assert.equal(r.geschaetzt, '2027-01-19');
  assert.deepEqual(r.schaetzung, { fern: true, echtAb: '2027-07-14' }); // Frankreich: vier Wochen vorher
  const paris = r.verbindungen.find((v) => v.kaeufe.length === 1 && v.kaeufe[0].shop.name === 'SNCF Connect');
  assert.match(paris.ab.datum, /^2027-08-1/);
  assert.equal(paris.kaeufe[0].verkauf.stufe, 'zu');
  assert.match(paris.plan, /10\.3\.2027/);
});

test('Weit voraus ohne Frankreich: nimmt den echten Tag, und die Schätzung, wenn er fehlt', async () => {
  const fall = (hole) => suche({ von: stadt('Zürich'), nach: stadt('Stockholm'), datum: '2027-02-17' }, { jetzt: new Date('2026-12-26T10:00:00Z'), hole, teil: async () => [] });
  let n = 0;
  assert.equal((await fall(async () => { n += 1; return muster('zuerich-stockholm'); })).geschaetzt, null);
  assert.equal(n, 2);
  n = 0;
  const ohne = await fall(async () => { n += 1; if (n === 2) throw new Fahrplanfehler('fehlt'); return muster('zuerich-stockholm'); });
  assert.equal(ohne.geschaetzt, '2027-01-20');
  assert.deepEqual(ohne.schaetzung, { fern: false, echtAb: null });
});

test('Richtwert: weit voraus oder über den Fahrplanwechsel hinweg', () => {
  assert.deepEqual(schaetzung('2027-07-14', '2026-12-29', '2027-01-20'), { fern: true, echtAb: '2027-04-28' });
  assert.deepEqual(schaetzung('2027-03-10', '2026-12-29', '2027-01-20', 27), { fern: false, echtAb: '2027-02-11' });
  assert.equal(schaetzung('2027-12-20', '2027-11-10', '2027-12-06', 27).fern, true);
  assert.deepEqual([['2026-12-12', '2026-12-13'], ['2026-12-13', '2027-12-11'], ['2027-12-11', '2027-12-12'], ['2028-12-09', '2028-12-10']].map((x) => fahrplanwechsel(...x)), [true, false, true, true]);
});

test('Renfe ab Frankreich: Hinweis auf Einzeltickets, Verkauf bis Ende März offen', () => {
  const ort = (name, land, lat, lon) => ({ name, lat, lon, tz: land === 'FR' ? 'Europe/Paris' : 'Europe/Madrid' });
  const lyon = ort('Lyon Part Dieu', 'FR', 45.7606, 4.8596);
  const bcn = ort('Barcelona-Sants', 'ES', 41.3793, 2.1403);
  const madrid = ort('Madrid-Puerta de Atocha', 'ES', 40.4066, -3.6892);
  const zug = (nr, a, b, ab, an) => ({ mode: 'HIGHSPEED_RAIL', displayName: nr, agencyName: 'RENFE OPERADORA', from: a, to: b, startTime: ab, endTime: an });
  const v = analysieren({ legs: [zug('AVE 09742', lyon, bcn, '2027-01-20T13:35:00Z', '2027-01-20T18:23:00Z'), zug('AVE 03202', bcn, madrid, '2027-01-20T19:00:00Z', '2027-01-20T22:44:00Z')] }, { heute: '2026-12-26' });
  assert.equal(v.kaeufe.length, 1);
  assert.equal(v.kaeufe[0].shop.name, 'Renfe');
  assert.equal(v.kaeufe[0].verkauf.stufe, 'offen');
  assert.match(v.kaeufe[0].hinweise[0], /nicht an jedem Datum.*Lyon Part Dieu – Barcelona-Sants, dann Barcelona-Sants – Madrid/);
  assert.match(v.umstiege[0].text, /nur Einzeltickets, ist der Umstieg knapp\. Besser wären dann 60 Minuten/);
});
