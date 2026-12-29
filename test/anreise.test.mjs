// Lange Wege zum Schiff. Anlass war Bern–Reykjavík: ab 04:18 über Zürich nach Basel und die ganze Nacht in Regionalzügen bis Hirtshals.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sucheMitFaehre } from '../src/faehren.mjs';
import { analysieren } from '../src/empfehlung.mjs';
import { strapazen, muehe, aufwand, mitHotel, ausgeruht } from '../src/naechte.mjs';
import { inWoche, langeVoraus, verschiebe } from '../src/woche.mjs';
import { suche } from '../src/suche.mjs';
import { ortszeitNachUtc } from '../src/zeit.mjs';

const CET = 'Europe/Zurich';
const O = {
  Bern: { name: 'Bern', land: 'CH', art: 'stadt', lat: 46.9488, lon: 7.4391, tz: CET }, Basel: { name: 'Basel SBB', lat: 47.5476, lon: 7.5896, tz: CET },
  Hamburg: { name: 'Hamburg Hbf', land: 'DE', lat: 53.5528, lon: 10.0067, tz: 'Europe/Berlin' }, Fredericia: { name: 'Fredericia St.', lat: 55.5677, lon: 9.7418, tz: 'Europe/Copenhagen' },
  Hirtshals: { name: 'Hirtshals St.', land: 'DK', lat: 57.5905, lon: 9.962, tz: 'Europe/Copenhagen' }, Reykjavik: { name: 'Reykjavík', land: 'IS', art: 'stadt', lat: 64.146, lon: -21.9422, tz: 'Atlantic/Reykjavik' },
};
/** 'Bern 22 12:04 > Hamburg 22 22:15': Tag im Januar 2027 und Ortszeit */
const reise = (text, modus = {}) => ({ legs: text.split(' | ').map((t, n) => {
  const [a, b] = t.split(' > ').map((x) => { const [ort, tag, zeit] = x.split(' '); return [O[ort], ortszeitNachUtc(`2027-01-${tag}`, zeit, O[ort].tz).toISOString()]; });
  return { mode: modus[n] ?? 'LONG_DISTANCE', displayName: `ICE ${n + 1}`, agencyName: 'DB Fernverkehr AG', from: a[0], to: b[0], startTime: a[1], endTime: b[1] };
}) });

test('Strapazen: Nächte auf Bahnsteigen und zu lange Tage zählen, Hotel und Nachtzug nicht', () => {
  assert.equal(strapazen(reise('Bern 22 12:04 > Hamburg 22 22:15 | Hamburg 23 09:03 > Hirtshals 23 17:23')), 0); // Hotel
  assert.equal(strapazen(reise('Bern 22 21:04 > Basel 22 22:00 | Basel 22 22:16 > Hamburg 23 07:55 | Hamburg 23 08:55 > Hirtshals 23 17:23', { 1: 'NIGHT_RAIL' })), 0);
  assert.ok(strapazen(reise('Bern 23 04:18 > Hamburg 23 14:29 | Hamburg 23 15:32 > Fredericia 24 00:45 | Fredericia 24 01:08 > Hirtshals 24 07:23')) >= 2);
  assert.equal(strapazen(reise('Bern 23 04:38 > Hamburg 23 14:29 | Hamburg 23 14:53 > Hirtshals 23 23:30')), 1); // 19 Stunden am Stück
  assert.equal(strapazen(reise('Bern 23 04:00 > Hamburg 23 14:00')), 0); // früh los ist in Ordnung
  const [nachtzug, hotel] = [reise('Bern 22 21:04 > Hamburg 23 07:55 | Hamburg 23 08:55 > Hirtshals 23 17:23', { 0: 'NIGHT_RAIL' }), reise('Bern 22 12:04 > Hamburg 22 22:15 | Hamburg 23 09:03 > Hirtshals 23 17:23')];
  assert.ok(muehe(nachtzug) < muehe(hotel));
});

test('Hotel statt Nacht unterwegs: aussteigen in einer Stadt auf dem Weg, am Morgen weiter', async () => {
  const nacht = reise('Bern 22 12:04 > Hamburg 22 21:22 | Hamburg 22 21:55 > Fredericia 23 02:10 | Fredericia 23 05:00 > Hirtshals 23 10:00');
  const fragen = [];
  const fahrt = async (f) => { fragen.push([f.von.name, f.zeit.toISOString()]); return [reise('Hamburg 23 07:08 > Hirtshals 23 20:30'), reise('Hamburg 23 11:53 > Hirtshals 24 02:30')]; };
  const mit = await mitHotel([nacht], { nach: O.Hirtshals, fahrt });
  assert.deepEqual(fragen, [['Hamburg Hbf', '2027-01-23T05:30:00.000Z']]);
  assert.deepEqual(mit.legs.map((l) => l.to.name), ['Hamburg Hbf', 'Hirtshals St.']);
  assert.equal(strapazen(mit), 0);
  assert.equal(await mitHotel([nacht], { nach: O.Hirtshals, fahrt, spaetestens: +new Date('2027-01-23T15:00:00Z') }), null); // käme zu spät zum Schiff
  assert.equal(await ausgeruht({ von: O.Bern, nach: O.Hirtshals, fruehestens: +new Date('2027-01-24T00:00:00Z'), spaetestens: +new Date('2027-01-24T11:00:00Z'), fahrt, heikel: () => 0 }), null); // keine Zeit mehr
});

/** Ein kleiner Fahrplan rund um das Schiff vom 4. April: tagsüber mit Hotel oder als Nachtzug, und die Tortur, die der Dienst als späteste Abfahrt nennt. */
const dienst = (nachtzug) => {
  const angebote = [reise('Bern 22 12:04 > Hamburg 22 22:15 | Hamburg 23 09:03 > Hirtshals 23 17:23'), reise('Bern 22 04:18 > Hamburg 22 14:29 | Hamburg 22 15:32 > Fredericia 23 00:45 | Fredericia 23 01:08 > Hirtshals 23 07:23'),
    ...(nachtzug ? [reise('Bern 22 21:04 > Hamburg 23 07:55 | Hamburg 23 08:55 > Hirtshals 23 17:23', { 0: 'NIGHT_RAIL' })] : [])];
  const alle = [68, 69, 70, 71, 72, 73].flatMap((tage) => angebote.map((i) => verschiebe(i, tage)));
  return async ({ von, nach, zeit, ankunft }) => (von.land === 'IS' || nach.land === 'IS' ? [] : alle.filter((i) => {
    const [a, b] = [Date.parse(i.legs[0].startTime), Date.parse(i.legs.at(-1).endTime)];
    return ankunft ? b <= +zeit && b > +zeit - 6 * 3600e3 : a >= +zeit && a < +zeit + 6 * 3600e3;
  }));
};
for (const [nachtzug, ab] of [[true, '21:04'], [false, '12:04']]) {
  test(`Bern–Reykjavík: ausgeruht zum Schiff, ${nachtzug ? 'mit dem Nachtzug' : 'mit Hotel in Hamburg'}`, async () => {
    const [i] = await sucheMitFaehre({ von: O.Bern, nach: O.Reykjavik, zeit: new Date('2027-04-02T05:00:00Z'), ankunft: false, fahrt: dienst(nachtzug) });
    const v = analysieren(i, { heute: '2026-12-29', vonStadt: true, nachStadt: true });
    assert.equal(v.ab.zeit, ab);
    assert.ok(v.zuege.some((z) => z.zug === 'Fähre Smyril Line'));
    assert.equal(v.umstiege.filter((u) => u.nachts).length, 0);
    const vorSchiff = v.umstiege[v.zuege.findIndex((z) => z.faehre) - 1];
    assert.ok(vorSchiff.minuten < 30 * 60, `${vorSchiff.minuten} Minuten am Hafen`);
    if (!nachtzug) { // nach dem Hotel beginnt ein neues Ticket
      assert.deepEqual([v.umstiege[0].stufe, v.umstiege[0].naechte], ['nacht', 1]);
      assert.match(v.umstiege[0].text, /Hier übernachtest du\. Am nächsten Morgen geht es um 09:03 weiter\./);
      assert.notEqual(v.zuege[0].kauf, v.zuege[1].kauf);
    }
  });
}

test('Aufwand: am Abend los mit einer Nacht unterwegs, statt am Morgen los und einen Tag am Hafen warten', () => {
  const schiff = +new Date('2027-01-24T13:00:00Z');
  const abends = reise('Bern 23 18:00 > Basel 23 22:00 | Basel 24 07:00 > Hamburg 24 11:00');
  const morgens = reise('Bern 23 07:00 > Hamburg 23 15:00');
  assert.ok(aufwand(abends, schiff) < aufwand(morgens, schiff));
  assert.ok(muehe(abends) > muehe(morgens)); // unterwegs allein sieht der Morgen besser aus, das war der Fehler
});

test('Woche je Teilstück: möglichst nah am Reisetag, sonst die gesicherte Zeit, Sommerzeit stimmt', async () => {
  const heute = '2027-01-20';
  const gefragt = [];
  const frage = (hat) => async (f) => { const tag = f.zeit.toISOString().slice(0, 10); gefragt.push(tag); return hat(tag) ? [{ legs: [{ mode: 'RAIL', from: O.Bern, to: O.Hamburg, startTime: `${tag}T07:00:00Z`, endTime: `${tag}T15:00:00Z` }] }] : []; };
  const f = { von: O.Bern, nach: O.Hamburg, zeit: new Date('2027-05-12T05:00:00Z') }; // 07:00 im Sommer
  const [i] = await inWoche(heute, frage((t) => t < '2027-03-01'))(f);
  assert.deepEqual(gefragt, ['2027-04-07', '2027-02-10']); // zuerst elf Wochen voraus, dann vier
  assert.equal(i.legs[0].startTime, '2027-05-12T06:00:00.000Z'); // im Winter um 8 Uhr Ortszeit, im Sommer auch
  assert.equal(i.legs[0].zurueck, 91);
  gefragt.length = 0;
  await inWoche(heute, frage(() => true))({ ...f, nach: O.Reykjavik });
  assert.deepEqual(gefragt, ['2027-02-10']); // Island: nur die gesicherte Zeit
  assert.deepEqual([O.Bern, O.Hirtshals, O.Reykjavik, { land: 'FR', lat: 49.2, lon: -0.4 }, { land: 'GB', lat: 51.5, lon: 0 }, { land: 'IT', lat: 39.2, lon: 9.1 }].map(langeVoraus), [true, true, false, false, false, false]);
});

test('Suche über das Meer: nennt den Vergleichstag und wo er älter ist', async () => {
  const land = () => async ({ von, nach, zeit, ankunft }) => {
    const los = +zeit + (ankunft ? -10 : 1) * 3600e3;
    const tag = zeit.toISOString().slice(0, 10);
    const bus = von.land === 'IS';
    if (bus && tag > '2027-01-25') return []; // die Busse sind nur kurz voraus geladen
    return [{ legs: [{ mode: bus ? 'BUS' : 'NIGHT_RAIL', displayName: bus ? '56' : 'NJ 1', agencyName: bus ? 'Strætó BS' : 'ÖBB', from: { ...von, tz: von.tz ?? CET }, to: { ...nach, tz: nach.tz ?? 'Europe/Copenhagen' }, startTime: new Date(los).toISOString(), endTime: new Date(los + 8 * 3600e3).toISOString() }] }];
  };
  const r = await suche({ von: O.Bern, nach: O.Reykjavik, datum: '2027-04-23' }, { jetzt: new Date('2026-12-29T10:00:00Z'), land, teil: async () => [], hole: async () => [] });
  assert.ok(r.verbindungen.length);
  assert.equal(r.geschaetzt, '2027-03-12');
  assert.equal(r.aeltere?.[0].land, 'Island');
  assert.match(r.aeltere[0].vom, /^2027-01-/);
});
