// Land eines Bahnhofs aus Zeitzone und Koordinaten.
// Der Fahrplandienst liefert kein Land, und einige Zeitzonen gelten für mehrere
// Länder (Kopenhagen und Stockholm kommen z. B. als Europe/Berlin).

const EINDEUTIG = {
  'Europe/Zurich': 'CH', 'Europe/Busingen': 'CH', 'Europe/Vaduz': 'LI',
  'Europe/Vienna': 'AT', 'Europe/Paris': 'FR', 'Europe/Monaco': 'FR',
  'Europe/Rome': 'IT', 'Europe/Vatican': 'IT', 'Europe/San_Marino': 'IT',
  'Europe/Madrid': 'ES', 'Europe/Andorra': 'ES', 'Europe/Lisbon': 'PT',
  'Europe/London': 'GB', 'Europe/Belfast': 'GB', 'Europe/Dublin': 'IE',
  'Europe/Amsterdam': 'NL', 'Europe/Luxembourg': 'LU',
  'Europe/Copenhagen': 'DK', 'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO',
  'Europe/Helsinki': 'FI', 'Europe/Prague': 'CZ', 'Europe/Bratislava': 'SK',
  'Europe/Budapest': 'HU', 'Europe/Warsaw': 'PL', 'Europe/Ljubljana': 'SI',
  'Europe/Zagreb': 'HR', 'Europe/Sarajevo': 'BA', 'Europe/Podgorica': 'ME',
  'Europe/Skopje': 'MK', 'Europe/Bucharest': 'RO', 'Europe/Sofia': 'BG',
  'Europe/Athens': 'GR', 'Europe/Istanbul': 'TR', 'Europe/Tallinn': 'EE',
  'Europe/Riga': 'LV', 'Europe/Vilnius': 'LT', 'Europe/Tirane': 'AL',
  'Europe/Kiev': 'UA', 'Europe/Kyiv': 'UA', 'Europe/Chisinau': 'MD', 'Europe/Mariehamn': 'AX',
  'Europe/Malta': 'MT', 'Atlantic/Reykjavik': 'IS', 'Africa/Abidjan': 'IS', /* so nennt der Fahrplandienst die Zeit in Island */ 'Atlantic/Faroe': 'FO', 'Africa/Casablanca': 'MA', 'Africa/Tunis': 'TN',
  'Europe/Jersey': 'JE', 'Europe/Guernsey': 'GG', 'Europe/Isle_of_Man': 'IM', 'Europe/Gibraltar': 'GI', 'Asia/Nicosia': 'CY', 'Asia/Famagusta': 'CY',
  'Atlantic/Canary': 'ES', 'Atlantic/Madeira': 'PT', 'Atlantic/Azores': 'PT', 'Arctic/Longyearbyen': 'NO',
};

function berlinOderNorden(lat, lon) {
  if (lat < 54.81) return 'DE';
  if (lat < 55.06 && lon < 8.7) return 'DE'; // Sylt und Niebüll
  if (lat >= 68) return lon < 17.95 ? 'NO' : 'SE';
  if (lat >= 65) return lon < 15.5 ? 'NO' : 'SE';
  if (lat >= 59) return lon < 12.1 ? 'NO' : 'SE';
  if (lat >= 58) return lon < 10.9 ? 'NO' : 'SE';
  if (lon >= 12.66 || (lat > 56.3 && lon > 11.2)) return 'SE';
  if (lat > 57.9) return 'NO';
  return 'DK';
}

function balkan(lat, lon) {
  if (lat >= 45.6 && lat < 46.35 && lon < 15.7) return 'SI';
  if (lat >= 45.45 && lat < 45.6 && lon < 15.3) return 'SI';
  if (lat >= 46.35 && lon < 16.35) return 'SI';
  if (lat < 45.2 && lat > 42.6 && lon > 15.9 && lon < 19.3 && !(lat < 43.6 && lon < 17.4)) return 'BA';
  if (lon < 19.05 && lat > 42.4) return 'HR';
  if (lat >= 42.15 && lat < 43 && lon > 20.2 && lon < 21.4) return 'XK';
  if (lat < 42.35 && lon > 20.5) return 'MK';
  if (lat < 43.4 && lon < 20) return 'ME';
  return 'RS';
}

function benelux(lat, lon) {
  if (lat < 50.18 && lon > 5.85) return 'LU';
  if (lat >= 51.47) return 'NL';
  if (lon >= 5.66 && lat >= 50.76 && !(lon < 5.7 && lat < 50.8)) return 'NL';
  if (lat > 51.28 && lon > 5.1) return 'NL';
  return 'BE';
}

export function landVon({ tz, lat, lon }) {
  switch (tz) {
    case 'Europe/Berlin': return berlinOderNorden(lat, lon);
    case 'Europe/Belgrade': return balkan(lat, lon);
    case 'Europe/Brussels': return benelux(lat, lon);
    case 'Europe/Prague': return lon > 18.9 || (lat < 48.75 && lon > 16.95) ? 'SK' : 'CZ';
    default: return EINDEUTIG[tz] ?? null;
  }
}

export const LANDNAMEN = {
  CH: 'Schweiz', LI: 'Liechtenstein', DE: 'Deutschland', AT: 'Österreich', FR: 'Frankreich',
  IT: 'Italien', ES: 'Spanien', PT: 'Portugal', GB: 'Grossbritannien', IE: 'Irland',
  BE: 'Belgien', NL: 'Niederlande', LU: 'Luxemburg', DK: 'Dänemark', SE: 'Schweden',
  NO: 'Norwegen', FI: 'Finnland', PL: 'Polen', CZ: 'Tschechien', SK: 'Slowakei',
  HU: 'Ungarn', SI: 'Slowenien', HR: 'Kroatien', BA: 'Bosnien und Herzegowina', RS: 'Serbien',
  ME: 'Montenegro', MK: 'Nordmazedonien', AL: 'Albanien', RO: 'Rumänien', BG: 'Bulgarien',
  GR: 'Griechenland', TR: 'Türkei', EE: 'Estland', LV: 'Lettland', LT: 'Litauen',
  UA: 'Ukraine', MD: 'Moldau', MC: 'Monaco', MT: 'Malta', AX: 'Åland', IS: 'Island', FO: 'Färöer', MA: 'Marokko', TN: 'Tunesien', AD: 'Andorra',
  XK: 'Kosovo', CY: 'Zypern', JE: 'Jersey', GG: 'Guernsey', IM: 'Isle of Man', GI: 'Gibraltar', SM: 'San Marino',
};

/** Griechische Inseln mit eigener Fährlinie in der Tabelle: [Name, Süd, Nord, West, Ost]. Die übrigen zählen zum Festland, dort sucht der Fahrplandienst. */
const INSELN_GR = [
  ['KRETA', 34.7, 35.75, 23.3, 26.5], ['SANTORIN', 36.3, 36.5, 25.3, 25.5], ['PAROS', 36.95, 37.2, 24.95, 25.32], ['NAXOS', 36.9, 37.22, 25.32, 25.65],
  ['MYKONOS', 37.38, 37.52, 25.25, 25.5], ['RHODOS', 35.85, 36.5, 27.65, 28.3], ['KOS', 36.65, 36.93, 26.9, 27.4], ['KORFU', 39.33, 39.85, 19.6, 20.15],
];
/** Gehört das Gebiet zu Griechenland, Festland oder Insel? */
export const griechisch = (gebiet) => gebiet === 'GR' || INSELN_GR.some(([name]) => name === gebiet);
const inselGr = (lat, lon) => INSELN_GR.find(([, s, n, w, o]) => lat >= s && lat <= n && lon >= w && lon <= o)?.[0] ?? 'GR';

/**
 * Gebiet, in dem man ohne Fähre reisen kann. Der Kontinent schliesst Grossbritannien (Tunnel),
 * Skandinavien (Öresund) und Sizilien (der Zug fährt auf die Fähre) ein.
 */
export function gebietVon({ land, lat, lon }) {
  switch (land) {
    case 'GR': return inselGr(lat, lon);
    case 'FI': case 'AX': case 'AL': case 'IE': case 'MT': case 'IS': case 'FO': case 'MA': case 'TN': case 'CY': case 'JE': case 'GG': case 'IM': return land;
    case 'PT': return lon < -20 ? 'AZOREN' : lon < -12 ? 'MADEIRA' : 'KONTINENT';
    case 'NO': return lat > 73 ? 'SPITZBERGEN' : 'KONTINENT';
    case 'GB': return lon < -5.35 && lat > 54 && lat < 55.35 ? 'IE' : lat > 59.6 ? 'SHETLAND' : lat > 58.7 ? 'ORKNEY' : 'KONTINENT';
    case 'IT': return lon > 8 && lon < 9.95 && lat > 38.8 && lat < 41.35 ? 'SARDINIEN' : 'KONTINENT';
    case 'FR': return lon > 8.5 && lat < 43.1 ? 'KORSIKA' : 'KONTINENT';
    case 'ES': return lon > 1.1 && lat < 40.2 ? (lon < 1.8 ? 'IBIZA' : lon > 3.7 ? 'MENORCA' : 'MALLORCA') : lat < 36 && lon < -5.2 && lon > -5.5 ? 'MA' : lat < 30 ? 'KANAREN' : 'KONTINENT';
    case 'SE': return lon > 18 && lat < 58.1 ? 'GOTLAND' : 'KONTINENT';
    default: return 'KONTINENT';
  }
}

export function distanzKm(a, b) {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
