// Fester Stand der Fährtabelle vom 29.12.2026, dazu die griechischen Inseln und Bonifacio–Santa Teresa. Die echte Tabelle ändert sich jede Woche, die Tests der Suche sollen das nicht merken.
import fs from 'node:fs';
import { nimmTabelle } from '../src/faehren.mjs';

nimmTabelle(JSON.parse(fs.readFileSync(new URL('muster-faehren.json', import.meta.url), 'utf8')));
