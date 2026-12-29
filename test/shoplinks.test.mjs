import test from 'node:test';
import assert from 'node:assert/strict';
import { shoplink, faehrlink, tagespreise } from '../src/shoplinks.mjs';
import { LINIEN } from '../src/faehren.mjs';
import './faehren-muster.mjs';

const O = {
  bern: ['Bern', 46.9488, 7.4391], zuerich: ['Zürich HB', 47.3781, 8.5375], basel: ['Basel SBB', 47.5474, 7.5896], amsterdam: ['Amsterdam Centraal', 52.3789, 4.9003],
  genf: ['Genève Cornavin', 46.2102, 6.1424], lyon: ['Lyon Part Dieu', 45.7606, 4.8594], madrid: ['Madrid-Puerta de Atocha', 40.4062, -3.6897],
  parisNord: ['Paris-Nord', 48.8809, 2.3553], london: ['St-Pancras-International', 51.5305, -0.1255], kingsCross: ['London Kings Cross', 51.5308, -0.1229], edinburgh: ['Edinburgh', 55.9521, -3.1897],
  warschau: ['Warszawa Centralna', 52.2288, 21.0031], krakau: ['Kraków Główny', 50.0673, 19.9474], stockholm: ['Stockholm Centralstation', 59.33, 18.0576], malmoe: ['Malmö Centralstation', 55.6093, 13.0007],
  turku: ['Turku satama', 60.4349, 22.2199], helsinki: ['Helsinki', 60.1719, 24.9414], oslo: ['Oslo S', 59.9104, 10.7531], bergen: ['Bergen stasjon', 60.3904, 5.3335],
};
const hol = (shop, a, b, zeit = '09:34') => {
  const o = ([name, lat, lon]) => ({ name, lat, lon });
  return shoplink(shop, { von: o(O[a]), nach: o(O[b]), datum: '2027-01-20', zeit });
};

test('Shop-Links: Muster wie im Browser ausprobiert', () => {
  assert.match(hol('db', 'basel', 'amsterdam').url, /so=Basel%20SBB&zo=Amsterdam.*L%3D8500010.*L%3D8400058.*hd=2027-01-20T09:34:00/);
  assert.match(hol('sbb', 'bern', 'basel').url, /stops=Bern%20Hbf_I8507000~Basel%20SBB_I8500010&day=2027-01-20&time=09_34&moment=dep$/); // massgebend ist die Nummer
  assert.equal(decodeURIComponent(hol('sncf', 'genf', 'lyon').url.split('=')[1]), 'Genève Lyon 20 janvier 2027 9h');
  assert.match(hol('eurostar', 'parisNord', 'london').url, /origin=8727100&destination=7015400&outbound=2027-01-20/);
  assert.match(hol('nationalrail', 'kingsCross', 'edinburgh').url, /origin=KGX&destination=EDB.*leavingDate=200127&leavingHour=09&leavingMin=30/);
  assert.match(hol('pkp', 'warschau', 'krakau').url, /swyj=5100065&sprzy=5100028/);
  assert.match(hol('sj', 'stockholm', 'malmoe').url, /Stockholm%20Central\/Malm%C3%B6%20Central\/2027-01-20/);
  assert.match(hol('vy', 'oslo', 'bergen', '08:00').url, /from=Oslo\+S&to=Bergen\+stasjon&fromDateTime=2027-01-20T07%3A00/);
  assert.match(hol('renfe', 'lyon', 'madrid').url, /origin=87303&destination=60000&departure-date=2027-01-20/);
  assert.match(hol('vr', 'turku', 'helsinki').url, /from=TUS&to=HKI&outboundDate=2027-01-20/);
});

test('Shop-Links: lieber keiner als ein falscher', () => {
  assert.equal(hol('trenitalia', 'bern', 'basel'), null);
  assert.equal(hol('pkp', 'bern', 'bern'), null);
  assert.equal(shoplink('db', { von: { name: 'Nordsee', lat: 56, lon: 4 }, nach: { name: 'Bern', lat: 46.9488, lon: 7.4391 }, datum: '2027-01-20', zeit: '09:00' }), null);
});

test('Fähr-Links: Muster wie im Browser ausprobiert', () => {
  const url = (linie) => faehrlink(linie, '2027-01-20').url;
  assert.equal(url('naantali-kapellskaer-finnlines'), 'https://booking.finnlines.com/en/search?type=ONEWAY&departurePort=FINLI&arrivalPort=SEKPS&startDate=2027-01-20&ADULT=1');
  assert.equal(url('kiel-goeteborg-stena'), 'https://book.stenaline.co.uk/redirect?routeOut=KIGO&depDateOut=2027-01-20&isOneWay=true');
  assert.equal(url('brindisi-igoumenitsa-grimaldi'), 'https://booking.grimaldi-lines.com/?l=en&c=GRI&l1=ITBDS-GRIGO&d1=20012027');
  assert.match(url('dieppe-newhaven-dfds'), /salesOwner=22&routeOut=DPNH&routeHome=ONE_WAY&vty=NCAR&adl=1&depDateOut=2027-01-20$/);
  assert.match(url('karlshamn-klaipeda-dfds'), /salesOwner=19&routeOut=KHKL/); // KAKL kennt DFDS nicht und zeigt dann Calais–Dover
  assert.match(url('trelleborg-travemuende-ttline'), /RouteDate=2027-01-20&lang=en&WayType=2&Route=4$/);
  assert.match(url('bari-durres-ventouris'), /from=BAR&to=DRZ&dateFrom=20\/01\/2027/);
  assert.match(url('palermo-genua-gnv'), /outwardRouteCode=PG&outwardDepartureDate=2027-01-20/);
  assert.match(url('olbia-civitavecchia-tirrenia'), /codiceLineaAndata=OC&dataAndata=2027-01-20$/);
  for (const linie of ['stockholm-tallinn-tallink', 'stockholm-turku-silja']) assert.match(url(linie), /voyageType=ONE_WAY&from=sto&to=(tal|tur)&date=2027-01-20/); // sonst Minikreuzfahrt
  const { pre } = JSON.parse(Buffer.from(url('hirtshals-larvik-colorline').split('p=')[1], 'base64url'));
  assert.deepEqual([pre.or, pre.de, pre.dd, pre.tt], ['HIR|LAR', 'LAR|HIR', '2027-01-20', 'oneway']);
});

test('Fähr-Links: jede Linie der geprüften Reedereien hat einen eigenen Link, Hin- und Rückweg verschieden', () => {
  const OHNE = ['algeciras-tanger-med-dfds', 'tanger-med-algeciras-dfds', 'genua-porto-torres-tirrenia', 'porto-torres-genua-tirrenia']; // führen woanders hin
  const reedereien = /-(finnlines|stena|grimaldi|dfds|ttline|tallink|silja|ventouris|gnv|colorline|tirrenia)$/;
  const links = new Set();
  for (const { id } of LINIEN) {
    const treffer = faehrlink(id, '2027-01-20');
    if (!reedereien.test(id) || OHNE.includes(id)) { assert.equal(treffer, null, id); continue; }
    assert.ok(treffer, `${id} ohne Link`);
    assert.ok(!/undefined|null/.test(treffer.url) && ['treffer', 'formular'].includes(treffer.art), treffer.url);
    assert.ok(!links.has(treffer.url), `${id} doppelt`);
    links.add(treffer.url);
  }
  assert.ok(links.size > 90, `${links.size} Links`);
  for (const falsch of [undefined, '', 'kiel-oslo', 'kiel-oslo-constructor', 'kiel-mond-stena']) assert.equal(faehrlink(falsch, '2027-01-20'), null);
});

test('Tagespreise: eigene Ansicht bei Deutscher Bahn und Eurostar, sonst Hinweis oder nichts', () => {
  const preis = (shop, a, b, { datum = '2027-01-20', heute = '2026-12-26' } = {}) => {
    const o = ([name, lat, lon]) => ({ name, lat, lon });
    const r = { von: o(O[a]), nach: o(O[b]), datum, zeit: '09:34' };
    return tagespreise(shop, r, shoplink(shop, r), heute);
  };
  assert.match(preis('db', 'basel', 'amsterdam').url, /^https:\/\/www\.bahn\.de\/buchung\/fahrplan\/suche#.*hd=2027-01-20.*&bp=true$/);
  assert.equal(preis('db', 'basel', 'amsterdam', { datum: '2026-12-26' }), null); // am Reisetag gibt es keine Bestpreise
  assert.equal(preis('eurostar', 'parisNord', 'london').url, 'https://www.eurostar.com/rw-en/find-lowest-fares/paris/london');
  assert.equal(preis('eurostar', 'amsterdam', 'parisNord').url, 'https://www.eurostar.com/rw-en/find-lowest-fares/amsterdam/paris');
  assert.deepEqual([preis('sncf', 'genf', 'lyon').url, preis('renfe', 'lyon', 'madrid').url], [undefined, undefined]);
  assert.match(preis('sncf', 'genf', 'lyon').text, /Tage davor und danach/);
  assert.equal(preis('sbb', 'bern', 'basel'), null);
  assert.match(preis('oebb', 'zuerich', 'basel').text, /Bester Preis/);
  assert.equal(tagespreise('db', { datum: '2027-01-20' }, null, '2026-12-26'), null); // ohne Shop-Link auch keine Tagespreise
  assert.ok(faehrlink('genua-palermo-gnv', '2027-01-20').preise.text);
  assert.equal(faehrlink('kiel-goeteborg-stena', '2027-01-20').preise, undefined);
});
