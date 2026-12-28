// Shop-Links mit Strecke und Datum. Alle Muster wurden am 26.12.2026 im Browser ausprobiert.
// treffer: Der Shop zeigt direkt Verbindungen. formular: Er füllt nur die Suche aus.
import { bahnhofBei, hauptbahnhofBei } from './bahnhoefe.mjs';
import { distanzKm } from './land.mjs';
import { ortszeitNachUtc } from './zeit.mjs';

const e = encodeURIComponent;
const MONATE_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

function paar(r, feld) {
  const a = bahnhofBei(r.von, feld);
  const b = bahnhofBei(r.nach, feld);
  return a && b && a.k[feld] !== b.k[feld] ? [a, b] : null;
}

const dbOrt = (b) => `A=1@O=${b.n}@X=${Math.round(b.x * 1e6)}@Y=${Math.round(b.y * 1e6)}@L=${b.k.db}@`;
// SNCF Connect versteht Städte, aber keine genauen Bahnhofsnamen
const stadtFr = (o) => { const b = hauptbahnhofBei(o); return b?.stadt ? b.stadt.fr || b.stadt.n : /^\p{L}+$/u.test(b?.n ?? '') ? b.n : null; };
// SJ führt seine Bahnhöfe unter englischen Namen, etwa «Stockholm Central»
const sjName = (b) => b.n.replace(/ C$/, ' Central').replace(/ Centralstation$/, ' Central');

const MUSTER = {
  db: (r) => { const p = paar(r, 'db'); return p && { url: `https://www.bahn.de/buchung/fahrplan/suche#sts=true&so=${e(p[0].n)}&zo=${e(p[1].n)}&kl=2&r=13:16:KLASSENLOS:${r.personen ?? 1}&soid=${e(dbOrt(p[0]))}&zoid=${e(dbOrt(p[1]))}&hd=${r.datum}T${r.zeit}:00&hza=D&ar=false&s=true&d=false`, art: 'treffer' }; },
  sbb: (r) => { const p = paar(r, 'sbb'); return p && { url: `https://www.sbb.ch/de?stops=${e(p[0].n)}_I${p[0].k.sbb}~${e(p[1].n)}_I${p[1].k.sbb}&day=${r.datum}&time=${r.zeit.replace(':', '_')}&moment=dep`, art: 'treffer' }; },
  sncf: (r) => {
    const [a, b] = [stadtFr(r.von), stadtFr(r.nach)];
    const [j, m, t] = r.datum.split('-').map(Number);
    return a && b && a !== b && { url: `https://www.sncf-connect.com/home/search?userInput=${e(`${a} ${b} ${t} ${MONATE_FR[m - 1]} ${j} ${Number(r.zeit.slice(0, 2))}h`)}`, art: 'treffer' };
  },
  eurostar: (r) => { const p = paar(r, 'uic'); return p && { url: `https://www.eurostar.com/search/uk-en?adult=${r.personen ?? 1}&origin=${p[0].k.uic}&destination=${p[1].k.uic}&outbound=${r.datum}${r.rueck ? `&inbound=${r.rueck}` : ''}`, art: 'treffer' }; },
  sj: (r) => { const p = paar(r, 'uic'); return p && { url: `https://www.sj.se/en/search-journey/choose-journey/${e(sjName(p[0]))}/${e(sjName(p[1]))}/${r.datum}`, art: 'treffer' }; },
  pkp: (r) => { const p = paar(r, 'db'); return p && { url: `https://ebilet.intercity.pl/wyszukiwanie?dwyj=${r.datum}&swyj=${p[0].k.db}&sprzy=${p[1].k.db}&time=${r.zeit}&przy=0&sprzez=&ticket100=1010&ticket50=&polbez=0`, art: 'treffer' }; },
  nationalrail: (r) => {
    const p = paar(r, 'crs');
    const viertel = String(Math.floor(Number(r.zeit.slice(3)) / 15) * 15).padStart(2, '0');
    return p && { url: `https://www.nationalrail.co.uk/journey-planner/?type=${r.rueck ? 'return' : 'single'}&origin=${p[0].k.crs}&destination=${p[1].k.crs}&leavingType=departing&leavingDate=${r.datum.slice(8)}${r.datum.slice(5, 7)}${r.datum.slice(2, 4)}&leavingHour=${r.zeit.slice(0, 2)}&leavingMin=${viertel}${r.rueck ? `&returnType=departing&returnDate=${r.rueck.slice(8)}${r.rueck.slice(5, 7)}${r.rueck.slice(2, 4)}&returnHour=07&returnMin=00` : ''}&adults=${r.personen ?? 1}`, art: 'treffer' };
  },
  vy: (r) => ({
    url: `https://www.vy.no/en/see-travel-suggestions?${new URLSearchParams({ from: r.von.name, to: r.nach.name, fromDateTime: ortszeitNachUtc(r.datum, r.zeit, 'Europe/Oslo').toISOString(), fromPosition: `${r.von.lat},${r.von.lon}`, toPosition: `${r.nach.lat},${r.nach.lon}` })}`,
    art: 'treffer',
  }),
  renfe: (r) => { const p = paar(r, 'renfe'); return p && { url: `https://www.renfe.com/es/en/buscador-billetes?origin=${p[0].k.renfe}&destination=${p[1].k.renfe}&departure-date=${r.datum}`, art: 'formular' }; },
  vr: (r) => { const p = paar(r, 'vr'); return p && { url: `https://www.vr.fi/en?from=${p[0].k.vr}&to=${p[1].k.vr}&outboundDate=${r.datum}`, art: 'formular' }; },
};

// Bei diesen Shops kommt die Personenzahl nachweislich an, bei den anderen stellt man sie dort ein
const MIT_PERSONEN = new Set(['db', 'eurostar', 'nationalrail', 'dfds', 'ventouris']);
const mitZahl = (shop, link, personen = 1) => (link && personen > 1 && MIT_PERSONEN.has(shop) ? { ...link, personen } : link);
// Hier lohnt sich die Rückfahrkarte, darum öffnet sich der Shop gleich mit beiden Daten
export const RUECKFAHRKARTE = {
  eurostar: 'Bei Eurostar ist hin und zurück zusammen günstiger als zwei einzelne Tickets.',
  nationalrail: 'In Grossbritannien kostet die Rückfahrkarte «Off-Peak Return» oft nur wenig mehr als die einfache Fahrt. Vergleich beides.',
};

/** r: { von: {name, lat, lon}, nach, datum: 'JJJJ-MM-TT', zeit: 'HH:MM', personen, rueck }. Ohne passendes Muster null. */
export const shoplink = (shop, r) => mitZahl(shop, MUSTER[shop]?.(r) || null, r.personen);

// ---------- Tagespreise ----------
// Wo der Shop zeigt, an welchem Tag oder zu welcher Tageszeit es am günstigsten ist (angeschaut am 26.12.2026).
// Mit url: eigene Ansicht. Ohne url: Die Preise stehen schon auf der Seite, die der Shop-Link öffnet.

const EUROSTAR_STAEDTE = {
  amsterdam: { lat: 52.379, lon: 4.9 }, antwerp: { lat: 51.217, lon: 4.421 }, brussels: { lat: 50.836, lon: 4.336 }, cologne: { lat: 50.943, lon: 6.959 },
  lille: { lat: 50.639, lon: 3.076 }, london: { lat: 51.531, lon: -0.126 }, paris: { lat: 48.881, lon: 2.355 }, rotterdam: { lat: 51.925, lon: 4.469 },
};
// Bei jeder anderen Strecke zeigt Eurostar ohne Meldung Paris–London
const EUROSTAR_KALENDER = {
  amsterdam: ['antwerp', 'brussels', 'london', 'paris'], brussels: ['amsterdam', 'cologne', 'london', 'paris', 'rotterdam'], cologne: ['brussels', 'paris'],
  london: ['amsterdam', 'brussels', 'lille', 'paris', 'rotterdam'], paris: ['amsterdam', 'antwerp', 'brussels', 'cologne', 'london', 'rotterdam'], rotterdam: ['brussels', 'london', 'paris'],
};
const eurostarStadt = (o) => Object.keys(EUROSTAR_STAEDTE).find((s) => distanzKm(EUROSTAR_STAEDTE[s], o) < 5);

const NACHBARTAGE = 'Dort siehst du auch die Preise der Tage davor und danach.';
const TAGESPREISE = {
  // Am Reisetag selbst zeigt die Deutsche Bahn keine Bestpreise
  db: (r, link, heute) => link && r.datum > heute && { url: `${link.url}&bp=true`, text: 'Günstigster Preis je Tageszeit, mit den Pfeilen wechselst du den Tag. Zeigt nur Angebote der Deutschen Bahn.' },
  eurostar: (r, link) => {
    const [a, b] = [eurostarStadt(r.von), eurostarStadt(r.nach)];
    return EUROSTAR_KALENDER[a]?.includes(b) ? { url: `https://www.eurostar.com/rw-en/find-lowest-fares/${a}/${b}`, text: 'Preiskalender von Eurostar. Stell dort «One way» ein und blättere zu deinem Monat.' } : link && { text: NACHBARTAGE };
  },
  sncf: (r, link) => link && { text: NACHBARTAGE },
  renfe: (r, link) => link && { text: 'Nach dem Start der Suche siehst du dort auch die Preise der Tage davor und danach.' },
  // Nicht im Shop geprüft, sondern so beschrieben auf https://www.oebb.at/de/tickets-kundenkarten/oesterreich-europa/sparschiene
  oebb: () => ({ text: 'Setz im Shop in der Verbindungsübersicht das Häkchen «Bester Preis». Dann siehst du die günstigsten Preise der ÖBB.' }),
};

/** Ansicht mit Tagespreisen oder Hinweis darauf, sonst null. link: Ergebnis von shoplink. */
export const tagespreise = (shop, r, link, heute) => TAGESPREISE[shop]?.(r, link, heute) || null;

// ---------- Fähren ----------
// Alle Kürzel sind im Shop der Reederei abgelesen, nichts ist geraten: DFDS zeigt bei einem unbekannten Kürzel
// stillschweigend Calais–Dover. Reedereien ohne Eintrag kennen keinen solchen Link, dort bleibt die Buchungsseite.

const NUR_PERSONEN = 'Strecke und Datum sind schon übernommen, du gibst nur noch die Personen an.';
const SUCHE_STARTEN = 'Strecke, Datum und einfache Fahrt sind schon ausgefüllt. Prüf die Angaben und starte die Suche.';
const tmj = (datum) => datum.split('-').reverse(); // Tag, Monat, Jahr

/** Aus Hafenkürzeln und Strecken in eine Richtung werden beide Richtungen. */
function strecken(kuerzel, liste) {
  const aus = {};
  for (const [a, b] of liste) { aus[`${a}-${b}`] = [kuerzel[a], kuerzel[b]]; aus[`${b}-${a}`] = [kuerzel[b], kuerzel[a]]; }
  return aus;
}

const REEDEREIEN = {
  finnlines: {
    linien: strecken({ travemuende: 'DETRV', helsinki: 'FIHEL', naantali: 'FINLI', kapellskaer: 'SEKPS' }, [['travemuende', 'helsinki'], ['kapellskaer', 'naantali']]),
    link: ([a, b], d) => ({ url: `https://booking.finnlines.com/en/search?type=ONEWAY&departurePort=${a}&arrivalPort=${b}&startDate=${d}&ADULT=1`, art: 'formular', text: `${SUCHE_STARTEN} Zeigt der Shop eine ältere Suche von dir, stell Strecke und Datum dort um.` }),
  },
  stena: {
    linien: {
      'kiel-goeteborg': 'KIGO', 'goeteborg-kiel': 'GOKI', 'goeteborg-frederikshavn': 'GOFR', 'frederikshavn-goeteborg': 'FRGO', 'gdynia-karlskrona': 'GDKA', 'karlskrona-gdynia': 'KAGD',
      'nynaeshamn-ventspils': 'NYVE', 'ventspils-nynaeshamn': 'VENY', 'rostock-trelleborg': 'RSTB', 'trelleborg-rostock': 'TBRS', 'hoek-harwich': 'HOHA', 'harwich-hoek': 'HAHO',
      'holyhead-dublin': 'HHDB', 'dublin-holyhead': 'DBHH', 'fishguard-rosslare': 'FIRO', 'rosslare-fishguard': 'ROFI', 'liverpool-belfast': 'LPBF', 'belfast-liverpool': 'BFLP',
      'cairnryan-belfast': 'CNBF', 'belfast-cairnryan': 'BFCN',
    },
    link: (k, d) => ({ url: `https://book.stenaline.co.uk/redirect?routeOut=${k}&depDateOut=${d}&isOneWay=true`, art: 'formular', text: NUR_PERSONEN }),
  },
  grimaldi: {
    linien: strecken(
      { ancona: 'ITANC', brindisi: 'ITBDS', igoumenitsa: 'GRIGO', livorno: 'ITLIV', neapel: 'ITNAP', salerno: 'ITSAL', palermo: 'ITPMO', civitavecchia: 'ITCVV', olbia: 'ITOLB', cagliari: 'ITCAG', barcelona: 'ESBCN' },
      [['ancona', 'igoumenitsa'], ['brindisi', 'igoumenitsa'], ['livorno', 'palermo'], ['neapel', 'palermo'], ['salerno', 'palermo'], ['civitavecchia', 'olbia'], ['civitavecchia', 'cagliari'], ['neapel', 'cagliari'], ['livorno', 'olbia'], ['civitavecchia', 'barcelona']],
    ),
    link: ([a, b], d) => ({ url: `https://booking.grimaldi-lines.com/?l=en&c=GRI&l1=${a}-${b}&d1=${tmj(d).join('')}`, art: 'formular', text: 'Strecke und Datum sind schon ausgefüllt. Gib die Personen an und starte die Suche.' }),
  },
  dfds: {
    linien: {
      'dieppe-newhaven': ['DPNH', 22], 'newhaven-dieppe': ['NHDP', 22], 'ijmuiden-newcastle': ['ANNE', 19], 'newcastle-ijmuiden': ['NEAN', 19], 'kiel-klaipeda': ['KIKL', 19], 'klaipeda-kiel': ['KLKI', 19],
      'karlshamn-klaipeda': ['KHKL', 19], 'klaipeda-karlshamn': ['KLKH', 19], 'duenkirchen-rosslare': ['DKRO', 19], 'rosslare-duenkirchen': ['RODK', 19],
    },
    link: ([k, verkauf], d, n) => ({ url: `https://www.dfds.com/en/passenger-ferries/booking?salesOwner=${verkauf}&routeOut=${k}&routeHome=ONE_WAY&vty=NCAR&adl=${n}&depDateOut=${d}`, art: 'treffer', text: 'Öffnet sich mit deiner Strecke und deinem Datum. Bleibt das Datum leer, fährt an dem Tag kein Schiff.' }),
  },
  ttline: {
    linien: {
      'travemuende-trelleborg': 3, 'trelleborg-travemuende': 4, 'rostock-trelleborg': 5, 'trelleborg-rostock': 6, 'swinoujscie-trelleborg': 7, 'trelleborg-swinoujscie': 8, 'karlshamn-klaipeda': 24, 'klaipeda-karlshamn': 25,
    },
    link: (k, d) => ({ url: `https://booking.ttline.com/passage/en/Step1?RouteDate=${d}&lang=en&WayType=2&Route=${k}`, art: 'formular', text: 'Strecke, Datum und einfache Fahrt sind schon ausgefüllt. Gib die Personen an und starte die Suche.' }),
  },
  // ONE_WAY ist nötig: Sonst zeigt der Shop bei Nachtschiffen eine Minikreuzfahrt mit Rückfahrt.
  tallink: {
    linien: strecken({ stockholm: 'sto', tallinn: 'tal', helsinki: 'hel' }, [['stockholm', 'tallinn'], ['helsinki', 'tallinn']]),
    link: ([a, b], d) => ({ url: `https://book.tallink.com/?voyageType=ONE_WAY&from=${a}&to=${b}&date=${d}&locale=de&country=DE`, art: 'treffer', text: 'Öffnet sich mit deiner Strecke und deinem Datum. Prüf Tag und Zeit: Fährt dann kein Schiff, zeigt der Shop das nächste.', preise: { text: 'Unter «Reisedetails», «Bearbeiten» siehst du den Preis jeder Abfahrt.' } }),
  },
  ventouris: {
    linien: strecken({ bari: 'BAR', durres: 'DRZ', igoumenitsa: 'IGO' }, [['bari', 'durres'], ['bari', 'igoumenitsa']]),
    link: ([a, b], d, n) => ({ url: `https://tickets.ventouris.gr/itineraries.php?lang=en&from=${a}&to=${b}&dateFrom=${tmj(d).join('/')}&adults=${n}&vehicles=0`, art: 'treffer' }),
  },
  gnv: {
    linien: {
      'bari-durres': 'AZ', 'durres-bari': 'ZA', 'genua-palermo': 'GP', 'palermo-genua': 'PG', 'neapel-palermo': 'IP', 'palermo-neapel': 'PI', 'civitavecchia-palermo': 'CP', 'palermo-civitavecchia': 'PC',
      'barcelona-palma': 'BQ', 'palma-barcelona': 'QB', 'valencia-palma': 'VQ', 'palma-valencia': 'QV', 'barcelona-mahon': 'B3', 'mahon-barcelona': '3B', 'genua-barcelona': 'GB', 'barcelona-genua': 'BG',
      'genua-tunis': 'GU', 'tunis-genua': 'UG',
    },
    link: (k, d) => ({ url: `https://www.gnv.it/en/accommodation?outwardRouteCode=${k}&outwardDepartureDate=${d}&outwardNAdults=1&outwardNChildren=0&outwardNInfants=0&outwardNDogs=0&outwardNSmallPets=0&hasResidentFare=false`, art: 'treffer', preise: { text: NACHBARTAGE } }),
  },
  colorline: {
    linien: strecken({ kiel: 'KEL', oslo: 'OSL', hirtshals: 'HIR', kristiansand: 'KRS', larvik: 'LAR' }, [['kiel', 'oslo'], ['hirtshals', 'kristiansand'], ['hirtshals', 'larvik']]),
    link: ([a, b], d) => {
      const angaben = {
        pre: { lo: 'en', do: 'com', en: 'prod', lp: '', pa: { adt: 1, chd: 0 }, tt: 'oneway', or: `${a}|${b}`, de: `${b}|${a}`, dd: d },
        res: { em: false, lr: false, vr: false, hv: false, hc: false, vro: [`${a}|${b}`], vtt: ['oneway'] },
      };
      return { url: `https://www.colorline.com/booking?p=${Buffer.from(JSON.stringify(angaben)).toString('base64url')}`, art: 'formular', text: 'Strecke und Datum sind schon übernommen. Geh im Shop als Gast weiter («Continue as guest»), ein Konto brauchst du nicht.' };
    },
  },
  tirrenia: {
    linien: { 'civitavecchia-olbia': 'CO', 'olbia-civitavecchia': 'OC' }, // Genua–Porto Torres (GT) landete an drei Daten auf der Startseite
    link: (k, d) => ({ url: `https://en.tirrenia.it/mds/web/cminilink.app?codiceLineaAndata=${k}&dataAndata=${d}`, art: 'treffer', text: 'Öffnet sich mit deiner Strecke und deinem Datum. Landest du auf der Startseite, bietet Tirrenia an dem Tag nichts an.' }),
  },
};
REEDEREIEN.silja = { ...REEDEREIEN.tallink, linien: strecken({ stockholm: 'sto', turku: 'tur', helsinki: 'hel' }, [['stockholm', 'turku'], ['stockholm', 'helsinki']]) };

/** linie: Kennung aus daten/faehren.json, etwa «kiel-oslo-colorline». Ohne passendes Muster null. */
export function faehrlink(linie, datum, personen = 1) {
  const [, strecke, reederei] = /^(.+)-([a-z]+)$/.exec(linie ?? '') ?? [];
  const kuerzel = Object.hasOwn(REEDEREIEN, reederei ?? '') ? REEDEREIEN[reederei].linien[strecke] : null;
  return kuerzel ? mitZahl(reederei, REEDEREIEN[reederei].link(kuerzel, datum, personen), personen) : null;
}
