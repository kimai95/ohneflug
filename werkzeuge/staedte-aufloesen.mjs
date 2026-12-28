// Löst die Städteliste einmalig in Koordinaten auf und schreibt daten/staedte.json.
import fs from 'node:fs';
import { sucheOrte } from '../src/fahrplan.mjs';

// Name | Land | Bahnhof für die Suche | weitere Schreibweisen
const LISTE = `
Zürich|CH|Zürich HB|Zurich
Basel|CH|Basel SBB|Bâle
Bern|CH|Bern|Berne
Genf|CH|Genève|Genève,Geneva
Lausanne|CH|Lausanne|
Luzern|CH|Luzern|Lucerne
Lugano|CH|Lugano|
St. Gallen|CH|St. Gallen|Sankt Gallen
Chur|CH|Chur|
Winterthur|CH|Winterthur|
Olten|CH|Olten|
Biel|CH|Biel/Bienne|Bienne
Freiburg (Schweiz)|CH|Fribourg/Freiburg|Fribourg
Brig|CH|Brig|
Berlin|DE|Berlin Hauptbahnhof|
Hamburg|DE|Hamburg Hbf|
München|DE|München Hbf|Munich
Köln|DE|Köln Hbf|Cologne
Frankfurt|DE|Frankfurt (Main) Hauptbahnhof|
Stuttgart|DE|Stuttgart Hbf|
Freiburg im Breisgau|DE|Freiburg (Breisgau) Hbf|
Dresden|DE|Dresden Hbf|
Leipzig|DE|Leipzig Hbf|
Hannover|DE|Hannover Hbf|
Nürnberg|DE|Nürnberg Hbf|Nuremberg
Düsseldorf|DE|Düsseldorf Hbf|
Bremen|DE|Bremen Hbf|
Wien|AT|Wien Hbf|Vienna
Salzburg|AT|Salzburg Hbf|
Innsbruck|AT|Innsbruck Hbf|
Graz|AT|Graz Hbf|
Linz|AT|Linz/Donau Hbf|
Paris|FR|*48.8618,2.3470,Europe/Paris,alle Bahnhöfe|
Lyon|FR|Lyon Part Dieu|
Marseille|FR|Marseille Saint-Charles|
Strassburg|FR|Strasbourg|Strasbourg
Nizza|FR|Nice Ville|Nice
Bordeaux|FR|Bordeaux Saint-Jean|
Montpellier|FR|Montpellier Saint-Roch|
Toulouse|FR|Toulouse Matabiau|
Lille|FR|Lille Europe|
Avignon|FR|Avignon TGV|
Nantes|FR|Nantes|
Rennes|FR|Rennes|
Mailand|IT|Milano Centrale|Milano,Milan
Rom|IT|Roma Termini|Roma,Rome
Venedig|IT|Venezia Santa Lucia|Venezia,Venice
Florenz|IT|Firenze Santa Maria Novella|Firenze,Florence
Neapel|IT|Napoli Centrale|Napoli,Naples
Turin|IT|Torino Porta Nuova|Torino
Bologna|IT|Bologna Centrale|
Genua|IT|Genova Piazza Principe|Genova,Genoa
Verona|IT|Verona Porta Nuova|
Bari|IT|Bari Centrale|
Triest|IT|Trieste Centrale|Trieste
Barcelona|ES|Barcelona-Sants|
Madrid|ES|Madrid-Puerta de Atocha|
Valencia|ES|Valencia Joaquín Sorolla|València
Sevilla|ES|Sevilla-Santa Justa|Seville
Málaga|ES|Málaga María Zambrano|Malaga
Lissabon|PT|Lisboa Oriente|Lisboa,Lisbon
Porto|PT|Porto Campanhã|
London|GB|London St Pancras International|
Edinburgh|GB|*55.9521,-3.1897,Europe/London,Edinburgh Waverley|
Amsterdam|NL|Amsterdam Centraal|
Rotterdam|NL|Rotterdam Centraal|
Utrecht|NL|Utrecht Centraal|
Brüssel|BE|Bruxelles-Midi|Bruxelles,Brussels,Brussel
Antwerpen|BE|Antwerpen-Centraal|Antwerp
Brügge|BE|Brugge|Brugge,Bruges
Luxemburg|LU|Luxembourg, Gare Centrale|Luxembourg
Kopenhagen|DK|København H|København,Copenhagen
Aarhus|DK|Aarhus H|
Stockholm|SE|Stockholm Central|
Göteborg|SE|Göteborg Central|Gothenburg
Malmö|SE|Malmö Central|
Oslo|NO|Oslo S|
Bergen|NO|Bergen stasjon|
Helsinki|FI|Helsinki|
Prag|CZ|Praha hl.n.|Praha,Prague
Brünn|CZ|Brno hl.n.|Brno
Bratislava|SK|Bratislava hl.st.|Pressburg
Budapest|HU|Budapest-Keleti|
Warschau|PL|Warszawa Centralna|Warszawa,Warsaw
Krakau|PL|Kraków Główny|Kraków,Krakow
Danzig|PL|Gdańsk Główny|Gdańsk,Gdansk
Breslau|PL|Wrocław Główny|Wrocław,Wroclaw
Laibach|SI|Ljubljana|Ljubljana
Zagreb|HR|Zagreb Glavni kolodvor|Agram
Split|HR|Split|
Bukarest|RO|București Nord|București,Bucharest
Sofia|BG|Sofia|
Belgrad|RS|Beograd Centar|Beograd,Belgrade
Athen|GR|*37.9925,23.7209,Europe/Athens,Hauptbahnhof|Athina,Athens
`.trim().split('\n').map((z) => z.split('|'));

const BAHN = /HIGHSPEED_RAIL|LONG_DISTANCE|NIGHT_RAIL|REGIONAL_RAIL/;
const glatt = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/gi, 'l').replace(/ø/gi, 'o').toLowerCase();
const GLEICHZEITIG = 6;

async function loese([name, land, suche, syn]) {
  const synonyme = syn ? syn.split(',') : [];
  if (suche.startsWith('*')) {
    const [lat, lon, tz, bahnhof] = suche.slice(1).split(',');
    return { name, land, synonyme, bahnhof, lat: Number(lat), lon: Number(lon), tz };
  }
  // Der Dienst sortiert nach Passung. Der Ortsname muss vorkommen, sonst lieber keine Antwort als eine falsche.
  const wort = glatt(suche).split(/[\s\-/(,]+/)[0];
  const passend = (await sucheOrte(suche)).filter((t) => t.country === land && glatt(t.name).includes(wort));
  const t = passend.find((x) => (x.modes ?? []).some((m) => /HIGHSPEED|LONG_DIST|NIGHT/.test(m))) ?? passend.find((x) => (x.modes ?? []).some((m) => BAHN.test(m)));
  return t ? { name, land, synonyme, bahnhof: t.name, lat: +t.lat.toFixed(5), lon: +t.lon.toFixed(5), tz: t.tz ?? null } : { name, fehlt: suche };
}

const ergebnis = [];
for (let i = 0; i < LISTE.length; i += GLEICHZEITIG) {
  ergebnis.push(...await Promise.all(LISTE.slice(i, i + GLEICHZEITIG).map(loese)));
}
const aus = ergebnis.filter((e) => !e.fehlt);
for (const e of ergebnis) console.log(e.fehlt ? `FEHLT ${e.name} (${e.fehlt})` : `${e.name} = ${e.bahnhof} ${e.lat},${e.lon}`);
fs.writeFileSync(new URL('../daten/staedte.json', import.meta.url), JSON.stringify(aus, null, 1));
console.log(aus.length, 'von', LISTE.length, 'Städten');
