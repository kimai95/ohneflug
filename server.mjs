// Zugsuche auf dem eigenen Rechner: nur von hier aus erreichbar, ohne Anmeldung.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { antworte, SCHUTZ } from './src/anwendung.mjs';
import { kontaktAus, mitKontakt } from './src/kontakt.mjs';
import { merklisteMit } from './src/merkliste.mjs';
import { melderMit } from './src/melder.mjs';
import { merklisteAufPlatte, meldeablageAufPlatte, speicherAufPlatte } from './src/platte.mjs';
import { nimmSpeicher } from './src/speicher.mjs';

const PORT = Number(process.env.PORT || 4391);
const HIER = path.dirname(fileURLToPath(import.meta.url));
const DATEIEN = { '/': 'index.html', '/ueber': 'ueber.html', '/anleitung': 'anleitung.html', '/zugang': 'zugang.html', '/kontakt': 'kontakt.html', '/datenschutz': 'datenschutz.html', ...Object.fromEntries(['app.js', 'anleitung.js', 'ablage.js', 'szene.js', 'karte.js', 'preise.js', 'rueckplan.js', 'teilen.js', 'unterwegs.js', 'wohin.js', 'zugang.js', 'stil.css', 'karte.json', 'zeichen.svg', 'meldungen.js', 'sw.js', 'app.webmanifest', 'symbol-180.png', 'symbol-192.png', 'symbol-512.png'].map((n) => [`/${n}`, n])) };
const TYP = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', webmanifest: 'application/manifest+json', png: 'image/png' };

nimmSpeicher(speicherAufPlatte(process.env.ZUGSUCHE_SPEICHER || path.join(HIER, 'daten/zwischenspeicher')));
const merkliste = merklisteMit(merklisteAufPlatte(process.env.ZUGSUCHE_MERKLISTE || path.join(HIER, 'daten/gemerkt.json')));
const melder = melderMit(meldeablageAufPlatte(process.env.ZUGSUCHE_MELDUNGEN || path.join(HIER, 'daten/meldungen.json')), { reisen: (_, heute) => merkliste.alle(heute), wecke: () => stelleWecker(Date.now() + 2000) });

// Der Wächter läuft hier nur, solange dieses Programm läuft
let wecker = null; let steht = Infinity;
function stelleWecker(ms) {
  if (steht <= ms) return;
  clearTimeout(wecker);
  steht = ms;
  wecker = setTimeout(async () => {
    steht = Infinity;
    let wieder = Date.now() + 15 * 60e3;
    try { wieder = await melder.laufe(); } catch (e) { console.error('Rundgang', e); }
    if (wieder) stelleWecker(Math.max(wieder, Date.now() + 30e3));
  }, Math.min(ms - Date.now(), 24 * 3600e3)).unref();
}

async function lesen(req) {
  const stuecke = [];
  let laenge = 0;
  for await (const s of req) {
    laenge += s.length;
    if (laenge > 4e6) return null;
    stuecke.push(s);
  }
  return Buffer.concat(stuecke).toString('utf8');
}

async function bearbeite(req) {
  const wort = (text, status) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...SCHUTZ } });
  // Eine fremde Adresse, die auf diesen Rechner zeigt, bekommt nichts
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')) return wort('Nicht erlaubt.', 403);
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname === '/api/zugang') return new Response('{"rolle":"lokal"}', { headers: { 'content-type': 'application/json', ...SCHUTZ } });
  if (url.pathname.startsWith('/api/')) {
    const headers = Object.fromEntries(['content-type', 'origin', 'sec-fetch-site'].filter((k) => req.headers[k]).map((k) => [k, req.headers[k]]));
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await lesen(req);
    return body === null ? wort('Die Anfrage ist zu gross.', 413) : antworte(new Request(url, { method: req.method, headers, body }), { merkliste, melder, person: 'lokal' });
  }
  const datei = req.method === 'GET' && DATEIEN[url.pathname];
  if (!datei) return wort('Nicht gefunden.', 404);
  const inhalt = await fs.readFile(path.join(HIER, 'web', datei));
  return new Response(datei.endsWith('.html') ? mitKontakt(inhalt.toString('utf8'), kontaktAus(process.env)) : inhalt, { headers: { 'content-type': `${TYP[datei.split('.').pop()]}; charset=utf-8`, ...SCHUTZ } });
}

export const server = http.createServer(async (req, res) => {
  try {
    const r = await bearbeite(req);
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    console.error(e);
    res.writeHead(500).end();
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, '127.0.0.1', () => { console.log(`Zugsuche läuft auf http://127.0.0.1:${PORT}`); melder.wecke(); });
}
