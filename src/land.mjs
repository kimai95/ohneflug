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
  'Europe/Malta': 'MT', 'Atlantic/Reykjavik': 'IS', 'Africa/Abidjan': 'IS', /* so nennt der Fahrplandienst die Zeit in Island */ 'Atlantic/Faroe': 'FO', 'Africa/Casablanca': 'MA', 'Africa/Tunis': 'TN', 'Africa/Algiers': 'DZ', 'Africa/Ceuta': 'ES',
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
  UA: 'Ukraine', MD: 'Moldau', MC: 'Monaco', MT: 'Malta', AX: 'Åland', IS: 'Island', FO: 'Färöer', MA: 'Marokko', TN: 'Tunesien', DZ: 'Algerien', AD: 'Andorra',
  XK: 'Kosovo', CY: 'Zypern', JE: 'Jersey', GG: 'Guernsey', IM: 'Isle of Man', GI: 'Gibraltar', SM: 'San Marino',
};

/**
 * Inseln mit eigener Fährlinie in der Tabelle: [Name, Süd, Nord, West, Ost]. Ein Name darf mehrere Felder haben, das erste passende gilt.
 * Alle anderen Inseln zählen zum Festland, dort sucht der Fahrplandienst (Schottland, Dänemark, Norwegen, Åland).
 */
const INSELN = {
  GR: [
    ['KOUFONISIA', 36.9, 36.965, 25.57, 25.66], ['ITHAKA', 38.31, 38.5, 20.61, 20.77], // vor Naxos und Kefalonia, deren Felder sie sonst abdecken
    ['KRETA', 34.7, 35.75, 23.3, 26.5], ['SANTORIN', 36.3, 36.5, 25.3, 25.5], ['PAROS', 36.95, 37.2, 24.95, 25.32], ['NAXOS', 36.9, 37.22, 25.32, 25.65],
    ['MYKONOS', 37.38, 37.52, 25.25, 25.5], ['RHODOS', 35.85, 36.5, 27.65, 28.3], ['KOS', 36.65, 36.93, 26.9, 27.4], ['KORFU', 39.33, 39.85, 19.6, 20.15],
    ['MILOS', 36.63, 36.78, 24.3, 24.56], ['IOS', 36.64, 36.79, 25.23, 25.4], ['SYROS', 37.35, 37.52, 24.83, 24.99], ['TINOS', 37.52, 37.7, 24.95, 25.27],
    ['SIFNOS', 36.88, 37.05, 24.62, 24.78], ['SERIFOS', 37.09, 37.23, 24.4, 24.57], ['FOLEGANDROS', 36.57, 36.68, 24.82, 25], ['AMORGOS', 36.76, 36.94, 25.74, 26.1],
    ['SAMOS', 37.6, 37.83, 26.55, 27.08], ['CHIOS', 38.1, 38.62, 25.83, 26.18], ['LESBOS', 38.95, 39.4, 25.8, 26.62], ['PATMOS', 37.26, 37.4, 26.48, 26.62],
    ['KARPATHOS', 35.38, 35.9, 27.05, 27.28], ['LEMNOS', 39.77, 40.05, 25.02, 25.47], ['ZAKYNTHOS', 37.63, 37.94, 20.6, 21], ['KEFALONIA', 38.03, 38.5, 20.32, 20.83],
    ['SKIATHOS', 39.12, 39.22, 23.38, 23.53], ['SKOPELOS', 39.05, 39.22, 23.55, 23.8], ['ALONISSOS', 39.1, 39.35, 23.8, 24.1], ['AEGINA', 37.66, 37.79, 23.41, 23.57],
    ['HYDRA', 37.28, 37.4, 23.37, 23.6], ['SPETSES', 37.23, 37.285, 23.08, 23.19], ['POROS', 37.4965, 37.55, 23.44, 23.54], ['THASOS', 40.55, 40.8, 24.5, 24.8],
    ['PAXOS', 39.13, 39.26, 20.1, 20.24], ['KYTHIRA', 36.12, 36.4, 22.88, 23.13],
    ['ANDROS', 37.68, 38, 24.65, 25], ['KALYMNOS', 36.92, 37.06, 26.88, 27.07], ['LEROS', 37.07, 37.2, 26.78, 26.92], ['LIPSI', 37.25, 37.33, 26.7, 26.82],
    ['IKARIA', 37.5, 37.7, 25.97, 26.37], ['ASTYPALEA', 36.5, 36.65, 26.25, 26.47], ['SYMI', 36.53, 36.68, 27.76, 27.91], ['NISYROS', 36.55, 36.64, 27.1, 27.22],
    ['TILOS', 36.38, 36.5, 27.28, 27.45], ['KASTELLORIZO', 36.12, 36.17, 29.55, 29.62], ['KYTHNOS', 37.3, 37.5, 24.35, 24.5], ['KEA', 37.53, 37.72, 24.24, 24.41],
    ['SKYROS', 38.74, 39, 24.42, 24.68], ['SAMOTHRAKI', 40.38, 40.53, 25.45, 25.73], ['KIMOLOS', 36.765, 36.84, 24.561, 24.63], ['SIKINOS', 36.64, 36.73, 25.05, 25.18], ['ANAFI', 36.33, 36.4, 25.72, 25.84],
  ],
  HR: [
    ['HVAR', 43.11, 43.235, 16.35, 17.1], ['BRAC', 43.25, 43.42, 16.4, 16.92], ['VIS', 42.98, 43.1, 16.02, 16.3], ['KORCULA', 42.88, 42.968, 16.6, 17.22],
    ['MLJET', 42.68, 42.81, 17.28, 17.77], ['LASTOVO', 42.7, 42.8, 16.7, 17], ['UGLJAN', 44.03, 44.16, 15, 15.205], ['DUGIOTOK', 43.85, 44.17, 14.8, 15.19],
    ['SOLTA', 43.34, 43.42, 16.15, 16.39], ['SILBA', 44.33, 44.42, 14.65, 14.75], ['ZLARIN', 43.665, 43.71, 15.8, 15.87], ['RAB', 44.68, 44.86, 14.64, 14.88], ['LOSINJ', 44.4, 44.8, 14.25, 14.6], ['LOSINJ', 44.8, 45.19, 14.25, 14.46],
  ],
  IT: [
    ['MADDALENA', 41.19, 41.28, 9.36, 9.5], ['SANPIETRO', 39.09, 39.2, 8.2, 8.325], // vor Sardinien
    ['SARDINIEN', 38.8, 41.35, 8, 9.95], ['CAPRI', 40.53, 40.567, 14.18, 14.28], ['ISCHIA', 40.68, 40.78, 13.84, 13.975], ['PROCIDA', 40.73, 40.785, 13.975, 14.045],
    ['ELBA', 42.7, 42.88, 10.08, 10.46], ['GIGLIO', 42.3, 42.4, 10.85, 10.95], ['CAPRAIA', 43, 43.09, 9.77, 9.87],
    ['LIPARI', 38.43, 38.545, 14.88, 14.99], ['VULCANO', 38.35, 38.43, 14.91, 15.01], ['SALINA', 38.52, 38.6, 14.78, 14.88], ['STROMBOLI', 38.76, 38.83, 15.17, 15.26],
    ['FAVIGNANA', 37.89, 37.98, 12.24, 12.4], ['LAMPEDUSA', 35.48, 35.55, 12.5, 12.66], ['PANTELLERIA', 36.7, 36.86, 11.9, 12.07], ['USTICA', 38.68, 38.74, 13.13, 13.22],
    ['PANAREA', 38.62, 38.66, 15.04, 15.1], ['FILICUDI', 38.54, 38.61, 14.52, 14.61], ['ALICUDI', 38.52, 38.57, 14.32, 14.39], ['LEVANZO', 37.981, 38.03, 12.3, 12.37],
    ['MARETTIMO', 37.94, 38.01, 12.02, 12.1], ['LINOSA', 35.84, 35.89, 12.83, 12.9], ['PONZA', 40.86, 41, 12.91, 13], ['VENTOTENE', 40.77, 40.82, 13.39, 13.47], ['TREMITI', 42.09, 42.16, 15.46, 15.55],
  ],
  FR: [['BELLE-ILE', 47.27, 47.4, -3.28, -3.03], ['GROIX', 47.6, 47.67, -3.55, -3.4], ['PORQUEROLLES', 42.96, 43.015, 6.15, 6.27], ['PORT-CROS', 42.98, 43.02, 6.35, 6.425], ['LEVANT', 43, 43.07, 6.425, 6.53]],
  GB: [['SCILLY', 49.8, 50, -6.5, -6.1]],
  MT: [['GOZO', 36.005, 36.1, 14.15, 14.36]],
  ES: [['FORMENTERA', 38.6, 38.81, 1.35, 1.65]],
};
/** Alle Namen, für die Tests. */
export const INSELGEBIETE = [...new Set(Object.values(INSELN).flat().map(([name]) => name))];
const inselVon = (land, lat, lon) => INSELN[land]?.find(([, s, n, w, o]) => lat >= s && lat <= n && lon >= w && lon <= o)?.[0] ?? null;
const GRIECHISCH = new Set(['GR', ...INSELN.GR.map(([name]) => name)]);
/** Gehört das Gebiet zu Griechenland, Festland oder Insel? */
export const griechisch = (gebiet) => GRIECHISCH.has(gebiet);

/**
 * Gebiet, in dem man ohne Fähre reisen kann. Der Kontinent schliesst Grossbritannien (Tunnel),
 * Skandinavien (Öresund) und Sizilien (der Zug fährt auf die Fähre) ein. Auch Åland zählt dazu: Das Schiff ab Schweden kennt der Fahrplandienst.
 */
export function gebietVon({ land, lat, lon }) {
  const insel = inselVon(land, lat, lon);
  if (insel) return insel;
  switch (land) {
    case 'GR': case 'FI': case 'AL': case 'IE': case 'MT': case 'IS': case 'FO': case 'MA': case 'TN': case 'DZ': case 'CY': case 'JE': case 'GG': case 'IM': return land;
    case 'PT': return lon < -20 ? 'AZOREN' : lon < -12 ? 'MADEIRA' : 'KONTINENT';
    case 'NO': return lat > 73 ? 'SPITZBERGEN' : 'KONTINENT';
    case 'GB': return lon < -5.35 && lat > 54 && lat < 55.35 ? 'IE' : lat > 59.6 ? 'SHETLAND' : lat > 58.7 ? 'ORKNEY' : 'KONTINENT';
    case 'FR': return lon > 8.5 && lat < 43.1 ? 'KORSIKA' : 'KONTINENT';
    case 'ES': return lon > 1.1 && lat < 40.2 ? (lon < 1.8 ? 'IBIZA' : lon > 3.7 ? 'MENORCA' : 'MALLORCA') : lat > 30 && lat < 35.95 ? 'MA' /* Ceuta und Melilla */ : lat < 30 ? 'KANAREN' : 'KONTINENT';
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
