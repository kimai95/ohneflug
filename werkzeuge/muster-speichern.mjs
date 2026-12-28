// Speichert echte Antworten des Fahrplandienstes als Testmuster (ohne Unnötiges).
import fs from 'node:fs';
import { staedteZu } from '../src/orte.mjs';
import { sucheVerbindungen } from '../src/fahrplan.mjs';
import { ortszeitNachUtc } from '../src/zeit.mjs';

const behalten = (p) => ({ name: p.name, lat: p.lat, lon: p.lon, tz: p.tz });
for (const [datei, a, b] of [['zuerich-barcelona', 'Zürich', 'Barcelona'], ['basel-london', 'Basel', 'London'], ['zuerich-stockholm', 'Zürich', 'Stockholm']]) {
  const [von, nach] = [staedteZu(a)[0], staedteZu(b)[0]];
  const roh = await sucheVerbindungen({ von, nach, zeit: ortszeitNachUtc('2027-01-20', '07:00', 'Europe/Zurich') });
  const klein = roh.map((i) => ({ legs: i.legs.map((l) => ({ mode: l.mode, displayName: l.displayName, agencyName: l.agencyName, agencyUrl: l.agencyUrl, headsign: l.headsign, startTime: l.startTime, endTime: l.endTime, loopedCalendarSince: l.loopedCalendarSince, from: behalten(l.from), to: behalten(l.to) })) }));
  fs.writeFileSync(new URL(`../test/muster-${datei}.json`, import.meta.url), JSON.stringify(klein));
  console.log(datei, klein.length);
}
