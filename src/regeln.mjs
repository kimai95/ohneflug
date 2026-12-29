// Kaufregeln: Wer verkauft welchen Zug, ab wann, zu welcher Art Preis.
// Jede Angabe hat eine Quelle oder ist als «nicht belegt» gekennzeichnet.
// Stand der Recherche: 26.12.2026.

import { GRUNDTABELLE, linieMit, checkinMin } from './faehren.mjs';

export const STAND = '2026-12-26';

export const QUELLEN = {
  s61shops: { titel: 'Seat61: Tickets online kaufen', url: 'https://www.seat61.com/european-train-tickets-online.htm' },
  s61frist: { titel: 'Seat61: Vorverkaufsfristen', url: 'https://www.seat61.com/european-train-booking-horizons.htm' },
  s61ch: { titel: 'Seat61: Schweiz', url: 'https://www.seat61.com/Switzerland.htm' },
  s61lyria: { titel: 'Seat61: TGV Lyria', url: 'https://www.seat61.com/trains-and-routes/lyria.htm' },
  s61it: { titel: 'Seat61: Italien', url: 'https://www.seat61.com/Italy-trains.htm' },
  s61es: { titel: 'Seat61: Spanien', url: 'https://www.seat61.com/Spain-trains.htm' },
  s61de: { titel: 'Seat61: Deutschland', url: 'https://www.seat61.com/Germany-trains.htm' },
  s61at: { titel: 'Seat61: Österreich', url: 'https://www.seat61.com/Austria.htm' },
  s61bcn: { titel: 'Seat61: Paris–Barcelona', url: 'https://www.seat61.com/trains-and-routes/paris-to-barcelona-by-train.htm' },
  s61cph: { titel: 'Seat61: ab Kopenhagen', url: 'https://www.seat61.com/international-trains/trains-from-Copenhagen.htm' },
  s61bru: { titel: 'Seat61: ab Brüssel', url: 'https://www.seat61.com/international-trains/trains-from-Brussels.htm' },
  s61paris: { titel: 'Seat61: Bahnhofswechsel in Paris', url: 'https://www.seat61.com/changing-stations-in-paris.htm' },
  sncf: { titel: 'SNCF Connect: Verkaufsbeginn', url: 'https://www.sncf-connect.com/de-ch/hilfe/verkaufsbeginn' },
  lyria: { titel: 'TGV Lyria: Verkaufskalender', url: 'https://www.tgv-lyria.com/ch/en/fares-promotions/fares/train-ticket-prices/ticket-sales-opening' },
  nightjet: { titel: 'Nightjet: Fragen zur Buchung', url: 'https://www.nightjet.com/de/buchung/faq/buchung-im-nightjet' },
  nightjetstart: { titel: 'Nightjet: Startseite am 26.12.2026', url: 'https://www.nightjet.com/de/' },
  ns: { titel: 'NS International: Verkaufsbeginn', url: 'https://www.nsinternational.com/nl/tickets-kopen/wanneer-treintickets-boeken' },
  ajc: { titel: 'CIT: Abkommen zur Weiterreise (AJC)', url: 'https://www.cit-rail.org/en/passenger-traffic/corner/' },
  sbbbed: { titel: 'SBB: Bedingungen für internationale Billette', url: 'https://www.sbb.ch/en/offers/conditions' },
  sbbga: { titel: 'SBB: Vorteile des GA', url: 'https://www.sbb.ch/de/angebote/ga-vorteile' },
  sbbeu: { titel: 'SBB: Europa-Angebote', url: 'https://www.sbb.ch/de/angebote/europa-interrail' },
  rdc: { titel: 'RDC: Übernahme des EuroNight ab 1.9.2026', url: 'https://www.rdc-deutschland.de/en/press/press-releases/germany-takes-over-the-euronight-berlin-hamburg-stockholm-from-1-september-2026/' },
  renfe: { titel: 'Renfe: eigene Suche im Shop am 26.12.2026', url: 'https://www.renfe.com/es/en' },
  s61irland: { titel: 'Seat61: Zug und Fähre nach Irland', url: 'https://www.seat61.com/train-and-ferry-to-dublin.htm' },
  tfw: { titel: 'Transport for Wales: SailRail', url: 'https://tfw.wales/ways-to-travel/rail/ticket-types/sailrail' },
  stenarail: { titel: 'Stena Line: Rail and Sail', url: 'https://www.stenaline.co.uk/rail-and-sail/to-holland' },
  ajcblatt: { titel: 'CIT und EPF: Was tun bei verpasstem Anschluss (1.8.2026)', url: 'https://cit-rail.org/media/files/civ-products-april-2025/ajc-note_2026-08-01_en.pdf' },
  dbbindung: { titel: 'DB: Wann die Zugbindung aufgehoben ist', url: 'https://www.bahn.de/faq/zugbindung-aufgehoben-bedeutung' },
  eurechte: { titel: 'Your Europe: Rechte von Bahnreisenden', url: 'https://europa.eu/youreurope/citizens/travel/passenger-rights/rail/index_de.htm' },
  eu: { titel: 'Verordnung (EU) 2021/782, Artikel 12 und 18', url: 'https://eur-lex.europa.eu/eli/reg/2021/782/oj' },
};

// trainline: laut Quelle auch dort erhältlich, als zweiter Blick auf den Preis.
export const SHOPS = {
  sbb: { name: 'SBB', url: 'https://www.sbb.ch/de' },
  db: { name: 'Deutsche Bahn', url: 'https://int.bahn.de/de', hinweis: 'Keine Buchungsgebühr.' },
  oebb: { name: 'ÖBB', url: 'https://shop.oebbtickets.at/de/ticket', hinweis: 'Keine Buchungsgebühr.' },
  nightjet: { name: 'ÖBB Nightjet', url: 'https://www.nightjet.com/de/ticket-buchen', hinweis: 'Keine Buchungsgebühr.' },
  sncf: { name: 'SNCF Connect', url: 'https://www.sncf-connect.com/de-ch/', hinweis: 'Keine Buchungsgebühr.' },
  trenitalia: { name: 'Trenitalia', url: 'https://www.trenitalia.com/', hinweis: 'Bahnhöfe italienisch eingeben, zum Beispiel «Milano Centrale».' },
  italo: { name: 'Italo', url: 'https://www.italotreno.com/' },
  trenord: { name: 'Trenord', url: 'https://www.trenord.it/en/' },
  renfe: { name: 'Renfe', url: 'https://www.renfe.com/es/en', hinweis: 'Die Website lehnt ausländische Karten manchmal ab. Dann hilft Trainline. Für Verspätungen wegen Langsamfahrstellen zahlt Renfe laut Hinweis im Shop keine Entschädigung.' },
  ouigoes: { name: 'Ouigo España', url: 'https://www.ouigo.com/es/' },
  iryo: { name: 'Iryo', url: 'https://iryo.eu/' },
  eurostar: { name: 'Eurostar', url: 'https://www.eurostar.com/' },
  nsint: { name: 'NS International', url: 'https://www.nsinternational.com/en' },
  ns: { name: 'NS', url: 'https://www.ns.nl/en' },
  sncb: { name: 'SNCB', url: 'https://www.belgiantrain.be/de' },
  cfl: { name: 'CFL', url: 'https://www.cfl.lu/de-de' },
  cd: { name: 'Tschechische Bahn (ČD)', url: 'https://www.cd.cz/en/' },
  regiojet: { name: 'RegioJet', url: 'https://regiojet.com/' },
  leo: { name: 'Leo Express', url: 'https://www.leoexpress.com/en' },
  zssk: { name: 'Slowakische Bahn (ZSSK)', url: 'https://www.zssk.sk/en/' },
  mav: { name: 'Ungarische Bahn (MÁV)', url: 'https://jegy.mav.hu/' },
  pkp: { name: 'PKP Intercity', url: 'https://www.intercity.pl/en/' },
  sz: { name: 'Slowenische Bahn (SŽ)', url: 'https://potniski.sz.si/en/' },
  hz: { name: 'Kroatische Bahn (HŽPP)', url: 'https://www.hzpp.hr/en' },
  dsb: { name: 'DSB', url: 'https://www.dsb.dk/en/' },
  sj: { name: 'SJ', url: 'https://www.sj.se/en', hinweis: 'Keine Buchungsgebühr.' },
  vy: { name: 'Vy', url: 'https://www.vy.no/en' },
  vr: { name: 'VR', url: 'https://www.vr.fi/en' },
  snalltaget: { name: 'Snälltåget', url: 'https://www.snalltaget.se/en' },
  europeansleeper: { name: 'European Sleeper', url: 'https://www.europeansleeper.eu/' },
  nachtexpress: { name: 'RDC Nachtexpress', url: 'https://www.nachtexpress.de/', hinweis: 'Der Betreiber hat im September 2026 gewechselt. Kontrollier im Shop, ob der Zug an deinem Tag fährt.' },
  westbahn: { name: 'WESTbahn', url: 'https://www.westbahn.at/' },
  flix: { name: 'Flix (FlixTrain und FlixBus)', url: 'https://www.flixbus.ch/' },
  blablacar: { name: 'BlaBlaCar Bus', url: 'https://www.blablacar.fr/bus' },
  nationalrail: { name: 'National Rail', url: 'https://www.nationalrail.co.uk/' },
  irishrail: { name: 'Irish Rail', url: 'https://www.irishrail.ie/' },
  cp: { name: 'Comboios de Portugal', url: 'https://www.cp.pt/passageiros/en' },
  cfr: { name: 'CFR Călători', url: 'https://www.cfrcalatori.ro/en/' },
  bdz: { name: 'BDŽ', url: 'https://www.bdz.bg/en' },
  srbija: { name: 'Srbija Voz', url: 'https://www.srbijavoz.rs/' },
  ht: { name: 'Hellenic Train', url: 'https://www.hellenictrain.gr/en' },
  translink: { name: 'Translink', url: 'https://www.translink.co.uk/' },
  euskotren: { name: 'Euskotren', url: 'https://www.euskotren.eus/en' },
  ltg: { name: 'LTG Link', url: 'https://ltglink.lt/en' },
  vivi: { name: 'Vivi', url: 'https://www.vivi.lv/en/' },
  elron: { name: 'Elron', url: 'https://elron.ee/en' },
  tcdd: { name: 'Türkische Bahn (TCDD)', url: 'https://ebilet.tcddtasimacilik.gov.tr/' },
  zpcg: { name: 'Bahn Montenegro (ŽPCG)', url: 'https://www.zpcg.me/en/home' },
};

// Kombitickets: Bahn in Grossbritannien und Fähre in einem Ticket
Object.assign(SHOPS, {
  sailrail: { name: 'SailRail bei Transport for Wales', url: 'https://tfw.wales/ways-to-travel/rail/ticket-types/sailrail', kombi: true, quellen: ['s61irland', 'tfw'], preisText: 'Fester Preis für Zug und Fähre zusammen, im Vorverkauf etwas günstiger. London–Dublin kostet laut Seat61 ab 53.40 Pfund.', hinweis: 'Kauf spätestens am Vortag bis 18 Uhr.' },
  stenarail: { name: 'Stena Line Rail and Sail', url: 'https://www.stenaline.co.uk/rail-and-sail/to-holland', kombi: true, quellen: ['stenarail'], preisText: 'Fester Preis für Zug und Fähre zusammen, laut Stena Line ab 84.30 Pfund.', hinweis: 'Auf der Nachtfähre brauchst du zusätzlich eine Kabine. Die Bahn in den Niederlanden ist nicht dabei.' },
});
const KOMBI = [[/^(holyhead-dublin|dublin-holyhead|fishguard-rosslare|rosslare-fishguard|pembroke-rosslare|rosslare-pembroke|cairnryan-belfast|belfast-cairnryan)/, 'sailrail'], [/^(hoek-harwich|harwich-hoek)/, 'stenarail']];
const kombiFuer = (id) => KOMBI.filter(([r]) => r.test(id)).map(([, s]) => s);

// Je Reederei ein Shop. Führt eine Linie auf eine eigene Buchungsseite, gilt diese.
const shopId = (reederei) => `faehre:${reederei}`;
for (const l of GRUNDTABELLE) SHOPS[shopId(l.reederei)] ??= { name: l.reederei, url: l.buchung };

export const TRAINLINE = { name: 'Trainline', url: 'https://www.thetrainline.com/de' };
const TL_LAENDER = new Set(['CH', 'DE', 'AT', 'FR', 'IT', 'ES']);

const NATIONAL = {
  CH: 'sbb', LI: 'oebb', DE: 'db', AT: 'oebb', FR: 'sncf', IT: 'trenitalia', ES: 'renfe', PT: 'cp',
  GB: 'nationalrail', IE: 'irishrail', BE: 'sncb', NL: 'ns', LU: 'cfl', CZ: 'cd', SK: 'zssk', HU: 'mav',
  LT: 'ltg', LV: 'vivi', EE: 'elron', TR: 'tcdd', ME: 'zpcg',
  PL: 'pkp', SI: 'sz', HR: 'hz', DK: 'dsb', SE: 'sj', NO: 'vy', FI: 'vr', RO: 'cfr', BG: 'bdz', RS: 'srbija', GR: 'ht',
};

// Shops, die Inlandzüge dieses Landes als Zubringer in ein internationales Ticket einrechnen.
const ZUBRINGER = {
  CH: ['db', 'oebb'], DE: ['oebb', 'sbb'], AT: ['db', 'sbb'], NL: ['db', 'nsint'], BE: ['db'],
  DK: ['db'], GB: ['sailrail', 'stenarail'], CZ: ['db', 'oebb'], HU: ['oebb'], SK: ['oebb', 'cd'], SI: ['oebb'], HR: ['oebb'],
};

// Reihenfolge, in der bei grenzüberschreitenden Zügen empfohlen wird.
const VORRANG = ['db', 'oebb', 'sncf', 'trenitalia', 'sbb', 'cd', 'nsint', 'pkp', 'mav', 'sj', 'dsb'];
const rang = (s) => (VORRANG.includes(s) ? VORRANG.indexOf(s) : 99);

const tage = (min, max, quellen, belegt = true) => ({ min, max, quellen, belegt });

const FENSTER_TGV = [{ bis: '2027-07-02', offenAb: '2026-11-12' }];
const FENSTER_LYRIA = [
  { bis: '2027-03-31', offenAb: '2026-09-30' },
  { bis: '2027-07-02', offenAb: '2026-11-12' },
  { bis: '2027-12-11', offenAb: '2027-03-10' },
];
const FENSTER_OUIGO = [{ bis: '2027-07-02', offenAb: '2026-09-30' }];

// Am 26.12.2026 reichte der Renfe-Kalender für Lyon–Madrid mindestens bis Ende März 2027.
const FENSTER_RENFE = [{ bis: '2027-03-31', offenAb: null }];

const INLAND = {
  CH: { preis: 'sparfest', reservierung: 'keine', vorverkauf: tage(180, 180, ['s61frist']), quellen: ['s61ch'] },
  DE: { preis: 'dynamisch', reservierung: 'freiwillig', vorverkauf: tage(365, 365, ['s61frist', 's61de']), quellen: ['s61de'] },
  AT: { preis: 'dynamisch', reservierung: 'freiwillig', vorverkauf: tage(180, 180, ['s61frist']), quellen: ['s61at'] },
  IT: { preis: 'dynamisch', reservierung: 'inbegriffen', vorverkauf: tage(30, 120, ['s61it', 's61frist']), quellen: ['s61it'] },
  ES: { preis: 'dynamisch', reservierung: 'inbegriffen', vorverkauf: { ...tage(15, 330, ['s61es', 's61frist', 'renfe']), fenster: FENSTER_RENFE }, quellen: ['s61es'] },
  FR: { preis: 'dynamisch', reservierung: 'inbegriffen', vorverkauf: { ...tage(120, 120, ['sncf']), fenster: FENSTER_TGV }, quellen: ['s61shops', 'sncf'] },
  CZ: { preis: 'dynamisch', reservierung: 'unbekannt', vorverkauf: tage(60, 90, ['s61frist']), quellen: ['s61shops'] },
  PL: { preis: 'unbekannt', reservierung: 'unbekannt', vorverkauf: tage(30, 30, ['s61frist']), quellen: ['s61frist'] },
  HU: { preis: 'unbekannt', reservierung: 'unbekannt', vorverkauf: tage(60, 180, ['s61frist']), quellen: ['s61frist'] },
  SI: { preis: 'unbekannt', reservierung: 'unbekannt', vorverkauf: tage(60, 60, ['s61frist']), quellen: ['s61frist'] },
  HR: { preis: 'unbekannt', reservierung: 'unbekannt', vorverkauf: tage(60, 60, ['s61frist']), quellen: ['s61frist'] },
  PT: { preis: 'unbekannt', reservierung: 'unbekannt', vorverkauf: tage(60, 60, ['s61frist']), quellen: ['s61frist'] },
  DK: { preis: 'dynamisch', reservierung: 'unbekannt', vorverkauf: null, quellen: ['s61cph'] },
  SE: { preis: 'dynamisch', reservierung: 'unbekannt', vorverkauf: null, vorverkaufText: 'SJ gibt Tickets blockweise frei, etwa viermal im Jahr.', quellen: ['s61cph'] },
};

// geprueft: Shops, für die eine Quelle den Verkauf dieses Zuges bestätigt.
const p = (o) => ({ mit: [], reservierung: 'unbekannt', preis: 'unbekannt', vorverkauf: null, quellen: [], belegt: true, trainline: false, geprueft: o.kern.slice(0, 1), ...o });

function faehrprodukt(l, betreiber) {
  if (!l) return p({ art: 'Fähre', faehre: true, kern: [], preis: 'dynamisch', belegt: false });
  return p({
    art: 'Fähre', faehre: true, linie: l, kern: [shopId(l.reederei), ...kombiFuer(l.id)], preis: 'dynamisch', url: l.buchung, belegt: true, checkinMin: checkinMin(l),
    vorverkaufText: 'Prüf zuerst im Shop, ob dein Datum schon buchbar ist.', eigeneQuellen: l.quellen,
    kombiText: kombiFuer(l.id).includes('sailrail') ? 'Reist du mit dem Zug aus Grossbritannien an, gibt es Zug und Fähre als ein Ticket: SailRail bei Transport for Wales (tfw.wales).' : null,
    besonders: [
      l.fusspassagiere === true ? null : 'Es ist nicht belegt, ob diese Fähre Reisende ohne Fahrzeug mitnimmt. Klär das, bevor du die Zugtickets kaufst.',
      [l.von.land, l.nach.land].includes('DZ') ? 'Für Algerien braucht es meist ein Visum. Klär das, bevor du etwas kaufst.' : null,
      l.gerechnet ? 'Die Ankunft steht nicht im Fahrplan. Sie ist aus der üblichen Fahrzeit gerechnet.' : null,
    ].filter(Boolean).join(' ') || null,
  });
}

/**
 * Ordnet einem Zug seine Verkaufsstellen zu.
 * kern: Shops, für die dieser Zug zum eigenen Angebot gehört.
 * mit:  Shops, die ihn nur zusammen mit einem Kernzug verkaufen.
 */
export function produktVon({ modus, betreiber = '', zug = '', vonLand, nachLand, dauerMin = 0, faehre = null, klein = false }) {
  if (modus === 'FERRY' && klein) return p({ art: 'Kleine Fähre', kern: [], preis: 'fest', belegt: false, linienbus: true });
  if (modus === 'FERRY') return faehrprodukt(linieMit(faehre), betreiber);
  const b = betreiber.toLowerCase();
  const z = zug.trim();
  const inland = vonLand === nachLand;
  const laender = new Set([vonLand, nachLand]);
  const hat = (l) => laender.has(l);
  const regional = ['REGIONAL_RAIL', 'REGIONAL_FAST_RAIL', 'SUBURBAN'].includes(modus);
  const istSncf = /sncf/.test(b);
  const tl = [...laender].every((l) => TL_LAENDER.has(l));

  // Fernbus
  if (modus === 'COACH' || modus === 'BUS') {
    if (/flix/.test(b + z.toLowerCase())) return p({ art: 'FlixBus', kern: ['flix'], preis: 'dynamisch', reservierung: 'inbegriffen', belegt: false });
    if (/blabla/.test(b)) return p({ art: 'BlaBlaCar Bus', kern: ['blablacar'], preis: 'dynamisch', reservierung: 'inbegriffen', belegt: false });
    // Das Postauto gehört in der Schweiz zum gleichen Tarif wie die Bahn
    if (modus === 'BUS') return p({ art: 'Linienbus', kern: inland && vonLand === 'CH' ? ['sbb'] : [], preis: 'fest', reservierung: inland && vonLand === 'CH' ? 'keine' : 'unbekannt', belegt: false, linienbus: true });
    return p({ art: 'Bus', kern: [], belegt: false });
  }

  if (/translink|northern ireland/.test(b)) return p({ art: 'Zug', kern: ['translink'], preis: 'fest', reservierung: 'keine', belegt: false });
  if (hat('IE')) return p({ art: 'Zug', kern: ['irishrail'], preis: 'dynamisch', belegt: false });

  // Marken, die unabhängig vom Land gelten
  if (/^(est|eurostar)\b/i.test(z) || /eurostar|thalys/.test(b)) {
    const london = hat('GB');
    return p({
      art: 'Eurostar', kern: ['eurostar', 'sncf'], geprueft: ['eurostar', 'sncf'], preis: 'dynamisch', reservierung: 'inbegriffen', trainline: true, checkin: london,
      vorverkauf: london ? tage(180, 330, ['s61frist', 'sncf']) : tage(120, 360, ['sncf', 'ns']), quellen: ['s61shops', 'sncf'],
    });
  }
  if (/lyria/i.test(z) || ((istSncf || /^tgv/i.test(z)) && modus === 'HIGHSPEED_RAIL' && hat('CH') && hat('FR'))) {
    return p({
      art: 'TGV Lyria', kern: ['sncf', 'sbb'], geprueft: ['sncf', 'sbb'], preis: 'dynamisch', reservierung: 'inbegriffen', trainline: true,
      vorverkauf: { ...tage(180, 180, ['lyria']), fenster: FENSTER_LYRIA }, quellen: ['s61lyria', 'lyria', 'sbbeu'],
    });
  }
  if (/european sleeper/.test(b) || /^es \d/i.test(z)) {
    return p({ art: 'European Sleeper', kern: ['europeansleeper', 'nightjet'], geprueft: ['europeansleeper', 'nightjet'], reservierung: 'inbegriffen', quellen: ['s61bru', 'nightjetstart'] });
  }
  if (/sn[äa]llt[åa]get/.test(b)) {
    return p({ art: 'Snälltåget', kern: ['snalltaget'], preis: 'dynamisch', reservierung: 'inbegriffen', vorverkauf: tage(120, 180, ['s61cph']), quellen: ['s61cph'] });
  }
  if (/^nj\b|nightjet/i.test(z) || (modus === 'NIGHT_RAIL' && /öbb|oebb|österreichische/.test(b))) {
    return p({
      art: 'Nightjet', kern: ['nightjet', 'oebb'], geprueft: ['nightjet', 'oebb'], mit: ['sbb', 'db'], preis: 'dynamisch', reservierung: 'inbegriffen', nacht: true, trainline: tl,
      vorverkauf: hat('FR') || hat('BE') || hat('NL') ? tage(60, 360, ['nightjet', 's61frist']) : tage(180, 360, ['nightjet', 's61frist']),
      quellen: ['nightjet', 's61at'],
    });
  }
  if (/bahntouristik|\brdc\b/.test(b) && hat('SE')) {
    return p({ art: 'EuroNight', kern: ['nachtexpress'], reservierung: 'inbegriffen', nacht: true, quellen: ['rdc'] });
  }
  if (/italo|nuovo trasporto/.test(b)) return p({ art: 'Italo', kern: ['italo'], preis: 'dynamisch', reservierung: 'inbegriffen', trainline: true, quellen: ['s61it'] });
  if (/iryo|intermodalidad/.test(b)) return p({ art: 'Iryo', kern: ['iryo'], preis: 'dynamisch', reservierung: 'inbegriffen', trainline: true, quellen: ['s61es'] });
  if (/euskotren/.test(b)) return p({ art: 'Regionalzug', kern: ['euskotren'], preis: 'fest', reservierung: 'keine', belegt: false });
  if (/regiojet/.test(b)) return p({ art: 'RegioJet', kern: ['regiojet'], preis: 'dynamisch', reservierung: 'inbegriffen', belegt: false });
  if (/leo express/.test(b)) return p({ art: 'Leo Express', kern: ['leo'], preis: 'dynamisch', reservierung: 'inbegriffen', belegt: false });
  if (/westbahn/.test(b)) return p({ art: 'WESTbahn', kern: ['westbahn'], preis: 'dynamisch', reservierung: 'freiwillig', belegt: false });
  if (/flix/.test(b) || /^flx/i.test(z)) return p({ art: 'FlixTrain', kern: ['flix'], preis: 'dynamisch', reservierung: 'inbegriffen', belegt: false });
  if (/ouigo/i.test(b + z) && inland && vonLand === 'ES') return p({ art: 'Ouigo España', kern: ['ouigoes'], preis: 'dynamisch', reservierung: 'inbegriffen', trainline: true, quellen: ['s61es'] });

  // Spanien–Frankreich: Renfe und SNCF verkaufen getrennt
  if (/renfe/.test(b) && hat('FR')) {
    return p({ art: 'Renfe AVE', kern: ['renfe'], preis: 'dynamisch', reservierung: 'inbegriffen', trainline: true, vorverkauf: tage(120, 120, ['s61cph']), quellen: ['s61bru', 's61cph', 'renfe'], durchgehendUnsicher: true, besonders: 'SNCF Connect verkauft diesen Zug nicht.' });
  }

  // Frankreich mit SNCF
  if (istSncf && regional) {
    const kern = hat('CH') ? ['sncf', 'sbb'] : ['sncf'];
    return p({ art: 'TER', kern, preis: 'fest', reservierung: 'keine', trainline: tl, vorverkauf: tage(90, 150, ['sncf', 's61frist']), quellen: ['s61ch', 'sncf'] });
  }
  if (istSncf) {
    if (/ouigo/i.test(z)) return p({ art: 'OUIGO', kern: ['sncf'], preis: 'dynamisch', reservierung: 'inbegriffen', vorverkauf: { ...tage(60, 270, ['sncf', 's61frist']), fenster: FENSTER_OUIGO }, quellen: ['sncf'] });
    if (hat('ES')) return p({ art: 'TGV INOUI', kern: ['sncf'], preis: 'dynamisch', reservierung: 'inbegriffen', trainline: true, vorverkauf: { ...tage(180, 180, ['sncf', 's61bcn']), fenster: FENSTER_TGV }, quellen: ['s61bcn', 'sncf'] });
    if (hat('DE')) return p({ art: 'DB-SNCF-Kooperation', kern: ['sncf', 'db'], preis: 'dynamisch', reservierung: 'inbegriffen', trainline: true, vorverkauf: tage(180, 180, ['sncf']), quellen: ['sncf'] });
    if (!inland) return p({ art: 'TGV INOUI', kern: ['sncf'], preis: 'dynamisch', reservierung: 'inbegriffen', trainline: true, vorverkauf: tage(120, 120, ['sncf']), quellen: ['sncf'] });
    const ic = /intercit|^icn?\s*\d/i.test(z); // im Fahrplan oft nur «IC 3645», nachts «ICN 3751»
    return p({ art: ic ? 'Intercités' : 'TGV INOUI', kern: ['sncf'], ...INLAND.FR, trainline: true, ...(ic ? { vorverkauf: tage(120, 120, ['sncf']) } : {}) });
  }
  if (/trenitalia/.test(b) && (hat('FR'))) return p({ art: 'Frecciarossa', kern: ['trenitalia'], preis: 'dynamisch', reservierung: 'inbegriffen', trainline: true, belegt: false });

  // Inland
  if (inland && vonLand) {
    const shop = NATIONAL[vonLand];
    if (!shop) return p({ art: 'Zug', kern: [], belegt: false });
    const basis = INLAND[vonLand];
    if (vonLand === 'IT' && /trenord/.test(b)) return p({ art: 'Trenord', kern: ['trenord'], mit: ['trenitalia'], preis: 'fest', reservierung: 'keine', belegt: false });
    const mit = ZUBRINGER[vonLand] ?? [];
    if (regional && vonLand !== 'CH') {
      return p({ art: 'Regionalzug', kern: [shop], mit, preis: 'fest', reservierung: 'keine', trainline: tl, belegt: false, quellen: [] });
    }
    if (!basis) return p({ art: 'Zug', kern: [shop], mit, belegt: false });
    return p({ art: vonLand === 'CH' ? 'Schweizer Inlandzug' : 'Fernzug', kern: [shop], mit, trainline: tl, ...basis });
  }

  // Schweiz–Italien
  if (hat('CH') && hat('IT')) {
    if (regional) return p({ art: 'Regionalzug', kern: ['sbb', 'trenitalia'], preis: 'fest', reservierung: 'keine', belegt: false });
    return p({ art: 'EuroCity', kern: ['trenitalia', 'sbb'], geprueft: ['trenitalia', 'sbb'], preis: 'dynamisch', reservierung: 'inbegriffen', trainline: true, vorverkauf: tage(30, 120, ['s61it']), quellen: ['s61it', 'sbbeu'] });
  }

  // Übrige grenzüberschreitende Züge: die Bahnen beider Länder
  const kern = [...laender].map((l) => (l === 'NL' ? 'nsint' : NATIONAL[l])).filter(Boolean).sort((x, y) => rang(x) - rang(y));
  if (!kern.length || /bahntouristik|rdc|train ?4 ?you|urlaubs/.test(b)) return p({ art: 'Zug', kern: [], belegt: false });
  const mit = ['db', 'oebb'].filter((s) => !kern.includes(s) && [...laender].every((l) => (ZUBRINGER[l] ?? []).includes(s)));
  // Manche Fernzüge laufen im Fahrplan als Regionalzug, etwa München–Prag
  if (regional && dauerMin < 150) return p({ art: 'Regionalzug', kern, mit, preis: 'fest', reservierung: 'keine', belegt: false });

  let vorverkauf = null;
  if (hat('PL')) vorverkauf = tage(60, 60, ['s61frist']);
  else if (hat('CZ')) vorverkauf = tage(90, 180, ['s61frist']);
  else if (hat('SI') || hat('HR')) vorverkauf = tage(60, 180, ['s61frist']);
  else if (hat('DE') || hat('AT') || hat('CH')) vorverkauf = tage(180, 180, ['s61frist']);
  const belegt = (hat('DE') || hat('AT')) && ['CH', 'DE', 'AT', 'DK', 'NL', 'BE'].some((l) => hat(l));
  return p({
    art: modus === 'NIGHT_RAIL' ? 'Nachtzug' : 'Internationaler Fernzug', kern, mit, preis: 'dynamisch',
    reservierung: hat('PL') ? 'pflicht' : modus === 'NIGHT_RAIL' ? 'inbegriffen' : 'freiwillig', nacht: modus === 'NIGHT_RAIL',
    trainline: tl, vorverkauf, belegt, geprueft: kern.filter((s, i) => i === 0 || (s === 'sbb' && (hat('DE') || hat('AT')))), quellen: hat('DE') ? ['s61de'] : hat('AT') ? ['s61at'] : ['s61frist'],
  });
}

// Bahnen im CIT-Abkommen zur Weiterreise (AJC), Stand 1.8.2026
const AJC = [
  /öbb|oebb|österreichische bundes/, /sncb|nmbs/, /eurostar|thalys/, /sbb|schweizerische bundes/, /\bbls\b/,
  /^db |deutsche bahn|db fernverkehr|db regio/, /české dráhy|\bčd\b/, /\bdsb\b/, /renfe/, /sncf/, /hžpp|hž putni/, /ltg/, /gysev/,
  /máv/, /trenitalia/, /\bcfl\b/, /^ns\b/, /^vy\b/, /pkp intercity/, /^sj\b/, /sn[äa]llt[åa]get/, /slovenske železnice/, /zssk|železničná spoločnosť/,
];
export const imAjc = (betreiber = '') => AJC.some((r) => r.test(betreiber.toLowerCase()));
/** Die gleiche Bahn heisst je nach Quelle anders, zum Beispiel «SBB» oder «Schweizerische Bundesbahnen SBB». */
export function gleicheBahn(a = '', b = '') {
  const [x, y] = [a, b].map((n) => n.toLowerCase());
  const nr = AJC.findIndex((r) => r.test(x));
  return nr >= 0 ? AJC[nr].test(y) : Boolean(x) && x === y;
}
