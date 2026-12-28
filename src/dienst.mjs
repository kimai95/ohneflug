// Zugsuche bei Cloudflare: zuerst die Anmeldung, dann Seite oder Schnittstelle.
import { DurableObject } from 'cloudflare:workers';
import { werIst } from './anmeldung.mjs';
import { antworte, json, SCHUTZ } from './anwendung.mjs';
import { alsBesuch, grenzeTag, nimmGrenzen, vergiss } from './bremse.mjs';
import { richteEin, speicherInDatenbank, merklisteInDatenbank, meldeablageInDatenbank, zaehlerInDatenbank, zugangInDatenbank } from './datenbank.mjs';
import { kontaktAus, mitKontakt } from './kontakt.mjs';
import { melderMit } from './melder.mjs';
import { merklisteMit } from './merkliste.mjs';
import { nimmSpeicher } from './speicher.mjs';
import { abfragen, nimmZaehler } from './zaehler.mjs';
import { antworteZugang, cookie, FRIST, markeAus, zugangMit } from './zugang.mjs';

/** Es gibt genau ein Exemplar. So laufen auch bei zwei Suchen gleichzeitig die Abfragen beim Fahrplandienst nacheinander. */
export class Zugsuche extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    richteEin(ctx.storage.sql);
    nimmSpeicher(speicherInDatenbank(ctx.storage.sql));
    nimmZaehler(zaehlerInDatenbank(ctx.storage.sql));
    nimmGrenzen({ tag: env.BESUCH_TAG, stunde: env.BESUCH_STUNDE });
    this.liste = (person) => merklisteMit(merklisteInDatenbank(ctx.storage.sql, person));
    this.zugang = zugangMit(zugangInDatenbank(ctx.storage.sql));
    this.melder = melderMit(meldeablageInDatenbank(ctx.storage.sql), { reisen: (person, heute) => this.liste(person).alle(heute), wecke: () => ctx.waitUntil(this.stelleWecker(Date.now() + 2000)) });
  }

  /** Es gibt nur einen Wecker. Steht er schon früher, bleibt er. */
  async stelleWecker(ms) {
    const steht = await this.ctx.storage.getAlarm();
    if (steht === null || steht > ms) await this.ctx.storage.setAlarm(ms);
  }

  /** Cloudflare weckt den Dienst, auch wenn niemand die Seite offen hat. */
  async alarm() {
    vergiss();
    let wieder = Date.now() + 15 * 60e3; // nach einem Fehler darf der Wecker nicht für immer schweigen
    try { wieder = await this.melder.laufe(); } catch (e) { console.error('Rundgang', e); }
    if (wieder) await this.stelleWecker(Math.max(wieder, Date.now() + 30e3));
  }

  /** Wer gehört zu dieser Marke aus dem Cookie? { rolle: 'gast' oder 'betreiber', person, name } oder null */
  wer(marke) { return this.zugang.wer(marke); }
  /** Öffnet eine Sitzung für den Betreiber, der sich bei Cloudflare Access ausgewiesen hat. */
  betreiber(person) { return this.zugang.betreiber(person); }

  fetch(request) {
    vergiss();
    const [person, rolle, name] = ['x-person', 'x-rolle', 'x-name'].map((k) => decodeURIComponent(request.headers.get(k) ?? '') || null);
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/anmelden/') || pathname.startsWith('/api/zugang')) return antworteZugang(request, { zugang: this.zugang, rolle, name, gasthaus: this.env.GASTHAUS, abfragen: () => ({ ...abfragen(), grenzeBesuch: istOeffentlich(this.env) ? grenzeTag() : null }) });
    if (rolle === 'besuch') return alsBesuch(netz(request), () => antworte(request, { besuch: netz(request) }));
    if (!person) return json({ fehler: 'Du bist nicht angemeldet. Lade die Seite neu.' }, 401);
    return antworte(request, { merkliste: this.liste(person), melder: this.melder, person });
  }
}

/** Das Netz, aus dem eine Anfrage kommt: Bei IPv6 gehört einer Person ein ganzer Block. Dient nur zum Bremsen und kommt nicht in die Datenbank. */
const netz = (request) => { const ip = request.headers.get('cf-connecting-ip') ?? 'unbekannt'; return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip; };

/** Öffentlich ist die Hauptadresse erst, wenn es ausdrücklich so eingestellt ist und Kontakt und Quellcode angegeben sind. */
const istOeffentlich = (env) => env.OEFFENTLICH === 'ja' && Boolean(kontaktAus(env));

const hinweis = (status, titel, satz) => new Response(`<!doctype html><html lang="de-CH"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Ohne Flug</title><h1>${titel}</h1><p>${satz}</p></html>`, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...SCHUTZ } });

/** Was auf der Adresse für Gäste ohne Anmeldung zu sehen ist: die Anmeldeseite und das Symbol, sonst nichts. */
const OFFEN = new Set(['/anmelden', '/anmelden.js', '/szene.js', '/stil.css', '/zeichen.svg', '/app.webmanifest', '/symbol-180.png', '/symbol-192.png', '/symbol-512.png']);
/** Wer das Tool betreibt und was es mit Daten macht, darf immer jede Person lesen. */
const PFLICHT = new Set(['/kontakt', '/datenschutz']);

/** Seiten, in die der Dienst Kontakt oder Quellcode einsetzt. */
const MIT_ANGABEN = new Set(['/', ...PFLICHT]);

/** Eine Datei der Seite. */
async function datei(request, env) {
  if (!['GET', 'HEAD'].includes(request.method)) return hinweis(405, 'Nicht möglich', 'Diese Adresse nimmt nichts entgegen.');
  const seite = MIT_ANGABEN.has(new URL(request.url).pathname);
  const r = await env.ASSETS.fetch(seite ? new Request(request.url) : request);
  const kopf = new Headers(r.headers);
  for (const [k, w] of Object.entries(SCHUTZ)) kopf.set(k, w);
  if (!seite) { kopf.set('cache-control', 'no-cache'); return new Response(r.body, { status: r.status, headers: kopf }); } // der Browser fragt jedes Mal, ob es Neues gibt
  for (const k of ['etag', 'content-length']) kopf.delete(k);
  return new Response(mitKontakt(await r.text(), kontaktAus(env)), { status: r.status, headers: kopf });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const schnittstelle = url.pathname.startsWith('/api/');
    // Die Daten bleiben in der EU. Am eigenen Rechner gibt es diese Wahl nicht.
    const raum = env.NUR_LOKAL === 'ja' ? env.ZUGSUCHE : env.ZUGSUCHE.jurisdiction('eu');
    const haus = raum.get(raum.idFromName('zugsuche'));
    const weiter = ({ person = '', rolle, name = '' }) => {
      const kopf = new Headers(request.headers);
      for (const [k, w] of [['x-person', person], ['x-rolle', rolle], ['x-name', name]]) kopf.set(k, encodeURIComponent(w)); // überschreibt, was von aussen kommt
      return haus.fetch(new Request(request, { headers: kopf }));
    };

    const zuViel = (satz) => json({ fehler: satz }, 429);
    const umleiten = (ziel, dazu = {}) => new Response(null, { status: 302, headers: { ...SCHUTZ, location: ziel, ...dazu } });
    // Aus einer Meldung aufs Handy: Die Reise soll nach der Anmeldung aufgehen
    const reise = /^\?(reise|gemerkt)=[0-9a-f]{16}$/.test(url.search) ? url.search : '';

    // Eingeladene Personen: eigene Adresse, eigene Anmeldung (zugang.mjs)
    if (env.GASTHAUS && url.host === new URL(env.GASTHAUS).host) {
      if (url.pathname.startsWith('/anmelden/')) {
        const { success } = await env.ANMELDEGRENZE.limit({ key: netz(request) });
        return success ? weiter({ rolle: 'offen' }) : zuViel('Das waren viele Versuche. Warte eine Minute.');
      }
      if (OFFEN.has(url.pathname) || PFLICHT.has(url.pathname)) return datei(request, env);
      const marke = markeAus(request);
      const gast = marke && await haus.wer(marke);
      if (gast?.rolle === 'gast') return schnittstelle ? weiter(gast) : datei(request, env);
      if (schnittstelle) return json({ fehler: 'Du bist nicht angemeldet. Lade die Seite neu.' }, 401);
      return umleiten(`/anmelden${reise}`);
    }

    // Ist die Hauptadresse öffentlich, schützt Cloudflare Access nur noch /betreiber, und wer sich dort ausweist, bekommt eine eigene Sitzung.
    if (istOeffentlich(env)) {
      if (url.pathname === '/anmelden') return umleiten(`${env.GASTHAUS}/anmelden${reise}`);
      const ausgewiesen = async () => { try { return await werIst(request, env); } catch (e) { console.warn('Anmeldung abgewiesen', e.status ?? 500, e.message); return null; } };
      if (url.pathname === '/betreiber') {
        const person = await ausgewiesen();
        return person ? umleiten(`/${reise}`, { 'set-cookie': cookie(await haus.betreiber(person), FRIST.betreiber / 1000) }) : hinweis(401, 'Bitte anmelden', 'Diese Seite ist nur für den Betreiber. <a href="/">Zur Suche</a>');
      }
      if (url.pathname === '/anmelden/abmelden') return weiter({ rolle: 'offen' });
      if (!schnittstelle) return datei(request, env);
      const marke = markeAus(request);
      const wer = marke && await haus.wer(marke);
      if (wer?.rolle === 'betreiber') return weiter(wer);
      // Solange Access noch vor der ganzen Adresse steht, weist sich der Betreiber bei jedem Aufruf aus
      if (request.headers.has('cf-access-jwt-assertion') || (env.NUR_LOKAL === 'ja' && request.headers.has('x-test-person'))) { const person = await ausgewiesen(); if (person) return weiter({ person, rolle: 'betreiber' }); }
      if (request.method === 'GET' && url.pathname === '/api/zugang') return json({ rolle: 'besuch', gasthaus: env.GASTHAUS });
      const sucht = request.method === 'POST' && /^\/api\/(suche|wohin|geraet\/unterwegs)$/.test(url.pathname);
      const grenzen = await Promise.all([env.BESUCHSGRENZE, sucht && env.SUCHGRENZE].filter(Boolean).map((g) => g.limit({ key: netz(request) })));
      if (grenzen.some((g) => !g.success)) return zuViel('Das waren viele Anfragen in kurzer Zeit. Warte eine Minute.');
      return weiter({ rolle: 'besuch' });
    }

    let person;
    try { person = await werIst(request, env); } catch (e) {
      const status = e.status ?? 500;
      console.warn('Anmeldung abgewiesen', status, e.message);
      if (schnittstelle) return json({ fehler: 'Du bist nicht angemeldet. Lade die Seite neu.' }, status);
      return status === 503 ? hinweis(503, 'Noch geschlossen', 'Die Anmeldung ist noch nicht eingerichtet.') : hinweis(status, 'Bitte anmelden', 'Lade die Seite neu und melde dich an.');
    }
    return schnittstelle ? weiter({ person, rolle: 'betreiber' }) : datei(request, env);
  },
};
