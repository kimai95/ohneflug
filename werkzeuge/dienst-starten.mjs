// Startet den Dienst wie bei Cloudflare, aber auf diesem Rechner, mit gespeicherten Fahrplanantworten und eigener leerer Datenbank.
// Benutzt von dienst-pruefen.mjs (geschlossen) und oeffentlich-pruefen.mjs. Die beiden laufen auf verschiedenen Anschlüssen auch gleichzeitig.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

export const HIER = fileURLToPath(new URL('..', import.meta.url));
const muster = JSON.parse(fs.readFileSync(path.join(HIER, 'test/muster-zuerich-barcelona.json')));
// So gross wie eine echte Antwort auf «Wohin?»: 125'000 Halte, rund 45 MB
function* halteText() {
  yield '{"one":{"name":"START"},"all":[';
  for (let n = 0; n < 125; n += 1) {
    yield Array.from({ length: 1000 }, (_, i) => JSON.stringify({ place: { name: `Halt ${n} ${i}`, stopId: `de-DELFI_de:0${n}:${i}`, importance: 0.0123, lat: 40 + ((n * 37 + i) % 200) / 10, lon: -5 + ((n * 7 + i * 3) % 250) / 10, level: 0, tz: 'Europe/Zurich', arrival: '2027-01-20T10:00:00Z', description: 'x'.repeat(60), vertexType: 'TRANSIT', modes: i % 2 ? ['REGIONAL_RAIL', 'SUBURBAN'] : ['BUS', 'TRAM'] }, duration: 1 + ((n * 13 + i) % 840), k: 1 + (i % 4) })).join(',') + (n < 124 ? ',' : '');
  }
  yield ']}';
}
export const mass = { abfragen: 0, hoechstens: 0, traegheit: 150 };
let offen = 0;
// Ein Zug, der in einer Stunde fährt und 20 Minuten Verspätung hat, und ein Meldedienst, der alles aufhebt
const inMin = (n) => new Date(Math.floor(Date.now() / 60e3 + n) * 60e3).toISOString();
const halt = (name, lat, lon) => ({ name, lat, lon, tz: 'Europe/Zurich' });
export const [zugAb, zugAn] = [inMin(60), inMin(120)];
export const [bern, basel] = [halt('Bern', 46.949, 7.437), halt('Basel SBB', 47.547, 7.59)];
export const zug = { mode: 'LONG_DISTANCE', displayName: 'IC 961', agencyName: 'Schweizerische Bundesbahnen SBB', from: { ...bern, scheduledTrack: '4' }, to: basel, startTime: zugAb, scheduledStartTime: zugAb, endTime: zugAn, scheduledEndTime: zugAn, headsign: 'Basel SBB', intermediateStops: [] };
const spaeter = (iso) => new Date(Date.parse(iso) + 20 * 60e3).toISOString();
export const post = [];
// Die Fährtabelle, wie sie nach einem Wochenlauf im Repository steht
const neueFaehren = JSON.parse(fs.readFileSync(path.join(HIER, 'daten/faehren.json'))); neueFaehren[0].gelesen = '2090-01-02';
export const fahrplan = http.createServer((req, res) => {
  if (req.url.startsWith('/push/')) { const teile = []; req.on('data', (d) => teile.push(d)).on('end', () => { post.push({ an: req.url, kopf: req.headers, paket: Buffer.concat(teile) }); res.writeHead(201).end(); }); return; }
  if (req.url.includes('/stoptimes')) { res.end(JSON.stringify({ stopTimes: [{ ...zug, tripId: 'x', realTime: true, place: { scheduledDeparture: zugAb } }] })); return; }
  if (req.url.includes('/v5/trip')) { res.end(JSON.stringify({ legs: [{ ...zug, realTime: true, from: { ...zug.from, scheduledDeparture: zugAb, departure: spaeter(zugAb) }, to: { ...basel, scheduledArrival: zugAn, arrival: spaeter(zugAn) } }] })); return; }
  if (req.url === '/faehren.json') { res.setHeader('etag', '"1"'); if (req.headers['if-none-match'] === '"1"') { res.writeHead(304).end(); return; } res.end(JSON.stringify(neueFaehren)); return; }
  if (req.url === '/kurse') { res.end("<Cube time='2026-12-24'><Cube currency='CHF' rate='0.9'/><Cube currency='GBP' rate='0.8'/></Cube>"); return; }
  if (req.url.includes('/one-to-all')) { Readable.from(halteText()).pipe(res); return; }
  mass.abfragen += 1; offen += 1; mass.hoechstens = Math.max(mass.hoechstens, offen);
  setTimeout(() => { offen -= 1; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ itineraries: muster })); }, mass.traegheit);
});
await new Promise((r) => { fahrplan.listen(0, '127.0.0.1', r); });

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'zugsuche-dienst-'));
export const PORT = Number(process.env.PORT || 4393);
export const basis = `http://127.0.0.1:${PORT}`;
export const haus = `http://localhost:${PORT}`; // die Adresse für eingeladene Personen
export const starte = async (...dazu) => {
  const p = spawn(process.env.WRANGLER || 'wrangler', ['dev', '-c', 'wrangler.lokal.json', '--port', String(PORT), '--inspector-port', String(PORT + 5000), '--ip', '127.0.0.1', '--persist-to', ordner, '--var', `HAUPTHAUS:${basis}`, '--var', `GASTHAUS:${haus}`, '--var', `ZUGSUCHE_API:http://127.0.0.1:${fahrplan.address().port}`, '--var', `ZUGSUCHE_MELDEDIENST:http://127.0.0.1:${fahrplan.address().port}`, '--var', `ZUGSUCHE_KURSE:http://127.0.0.1:${fahrplan.address().port}/kurse`, '--show-interactive-dev-session=false', ...dazu.flatMap((v) => ['--var', v])],
    { cwd: HIER, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', CI: '1' }, detached: true });
  let ausgabe = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { ausgabe += d; });
  let weg = false; p.on('exit', () => { weg = true; });
  for (let i = 0; i < 80 && !weg; i += 1) {
    if (await fetch(basis).then((r) => r.ok, () => false)) return p;
    await new Promise((r) => { setTimeout(r, 500); });
  }
  raeumeAuf();
  throw new Error(`wrangler startet nicht:\n${ausgabe}`);
};
export const beende = (p) => new Promise((r) => { p.on('exit', r); process.kill(-p.pid, 'SIGTERM'); });

export const ruf = async (methode, pfad, inhalt, kopf = {}) => {
  const r = await fetch(basis + pfad, { method: methode, headers: { ...(inhalt && { 'content-type': 'application/json' }), ...kopf }, body: inhalt && JSON.stringify(inhalt) });
  const text = await r.text();
  return { status: r.status, kopf: r.headers, text, daten: r.headers.get('content-type')?.includes('json') ? JSON.parse(text) : null };
};
/** Wie die Seite: Ist die Suche noch nicht fertig, fragt sie nach. */
export const suchen = async (pfad, inhalt, kopf) => {
  let r = await ruf('POST', pfad, inhalt, kopf);
  while (r.status === 202) r = await ruf('GET', `/api/auftrag/${r.daten.auftrag}`, null, kopf);
  return r;
};
/** Wie eine eingeladene Person auf ihrer Adresse, mit Cookie und ohne Umleitungen zu folgen. */
export const gast = async (methode, pfad, inhalt, kopf = {}) => {
  const r = await fetch(haus + pfad, { method: methode, redirect: 'manual', headers: { ...(inhalt && { 'content-type': 'application/json' }), ...kopf }, body: inhalt && JSON.stringify(inhalt) });
  const text = await r.text();
  return { status: r.status, weg: r.headers.get('location'), cookie: r.headers.get('set-cookie')?.split(';')[0], text, daten: r.headers.get('content-type')?.includes('json') ? JSON.parse(text) : null };
};
export const raeumeAuf = () => { fahrplan.close(); fs.rmSync(ordner, { recursive: true, force: true }); };
