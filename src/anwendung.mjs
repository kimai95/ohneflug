// Die Schnittstelle der Zugsuche, gleich für den eigenen Rechner (server.mjs) und für Cloudflare (dienst.mjs).
import { vorschlaege } from './orte.mjs';
import { suche, Eingabefehler } from './suche.mjs';
import { gebremst } from './bremse.mjs';
import { Fahrplanfehler, Pause } from './fahrplan.mjs';
import { kennung, merklisteAus } from './merkliste.mjs';
import { wohin } from './wohin.mjs';
import { reisetag, planB } from './unterwegs.mjs';
import { kurse } from './preise.mjs';
import { starte, auftragMit, warteAuf, verwirf, Andrang } from './auftrag.mjs';
import { ortszeit } from './zeit.mjs';

export const SCHUTZ = {
  'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
};
export const json = (daten, status = 200) => new Response(JSON.stringify(daten), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...SCHUTZ } });
const GRENZE = { alle: 6, eine: 2 }; // so viele Suchen dürfen gleichzeitig laufen, bevor jemand ohne Anmeldung warten muss
const heute = () => ortszeit(new Date().toISOString(), 'Europe/Zurich').datum;

/** Nur diese Seite selbst darf suchen, lesen und ändern, keine andere Website im gleichen Browser. */
export function eigeneSeite(request, url) {
  const von = request.headers.get('origin');
  return ['same-origin', 'none', null].includes(request.headers.get('sec-fetch-site')) && (request.method === 'GET' || von === null || von === url.origin);
}

export async function koerper(request, hoechstens) {
  const text = await request.text();
  if (text.length > hoechstens) throw new Eingabefehler('Die Anfrage ist zu gross.');
  let daten = null;
  try { daten = JSON.parse(text); } catch { /* wie leer */ }
  if (!daten || typeof daten !== 'object') throw new Eingabefehler('Die Anfrage ist nicht lesbar.');
  return daten;
}

/** Ist die Suche fertig, kommt das Ergebnis. Sonst kommt 202 mit der Nummer, unter der die Seite nachfragen kann. */
async function nachfrage(a) {
  const daten = await warteAuf(a);
  return daten ? [daten] : [{ auftrag: a.id, stand: a.stand }, 202];
}

const kalender = (eintrag) => new Response(eintrag.inhalt, { headers: { ...SCHUTZ, 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': `attachment; filename="verkaufsstart.ics"; filename*=UTF-8''${encodeURIComponent(eintrag.name)}` } });

/**
 * Beantwortet /api/…. merkliste: die Liste der Person, siehe merklisteMit. melder: siehe melderMit, fehlt bei einem selbst eingerichteten Konto.
 * besuch: ohne Einladung, dann steht hier das Netz, aus dem die Anfrage kommt, und es gelten die Grenzen für Besuche.
 * Ohne merkliste speichert der Dienst nichts zur Person: Die Reisen liegen im Browser und kommen mit der Anfrage.
 */
export async function antworte(request, { merkliste = null, melder = null, person, besuch = null }) {
  const grenze = besuch && { ...GRENZE, wer: besuch };
  const art = (was) => (besuch ? `${was} ${besuch}` : was); // eigene Aufträge je Anschluss: Wird einer gebremst, trifft es niemand anderen
  const url = new URL(request.url);
  const weg = `${request.method} ${url.pathname}`;
  try {
    if (!eigeneSeite(request, url)) return json({ fehler: 'Nicht erlaubt.' }, 403);
    if (['POST', 'PUT'].includes(request.method) && !(request.headers.get('content-type') ?? '').startsWith('application/json')) return json({ fehler: 'Nicht erlaubt.' }, 415);
    if (weg === 'GET /api/orte') return json(await vorschlaege((url.searchParams.get('q') ?? '').slice(0, 80)));
    if (weg === 'POST /api/suche') {
      const frage = await koerper(request, 10000);
      return json(...await nachfrage(starte(art('suche'), frage, async (schritt) => {
        const r = await suche(frage, { schritt });
        if (gebremst()) throw new Pause(gebremst()); // lieber keine Antwort als eine, der still etwas fehlt
        for (const v of r.verbindungen) v.kennung = kennung(v, r.reisende);
        return r;
      }, grenze)));
    }
    if (weg === 'POST /api/wohin') {
      const frage = await koerper(request, 5000);
      return json(...await nachfrage(starte(art('wohin'), frage, () => wohin(frage), grenze)));
    }
    const [, wie, auftrag] = /^(GET|DELETE) \/api\/auftrag\/([0-9a-f]{16})$/.exec(weg) ?? [];
    if (wie === 'DELETE') { verwirf(auftrag); return json({}); }
    if (wie) return auftragMit(auftrag) ? json(...await nachfrage(auftragMit(auftrag))) : json({ fehler: 'Diese Suche läuft nicht mehr.' }, 404);
    if (weg === 'GET /api/kurse') return json(await kurse());
    // Reisen, die nur auf dem Gerät liegen
    if (weg === 'POST /api/geraet/reisen') return json(merklisteAus(await koerper(request, 4e6), heute()).alle(heute()));
    if (weg === 'POST /api/geraet/kalender' || weg === 'POST /api/geraet/unterwegs') {
      const { eintrag, zug = null } = await koerper(request, 500000);
      const liste = merklisteAus({ eintraege: [], neu: eintrag ?? {} }, heute());
      const [e] = liste.alle(heute());
      if (weg.endsWith('kalender')) { const k = liste.kalendereintrag(e.id, heute()); return k ? kalender(k) : json({ fehler: 'Für diese Reise gibt es keinen Termin.' }, 404); }
      if (zug !== null && !e.verbindung.zuege[zug]) return json({ fehler: 'Diesen Zug gibt es in der Reise nicht.' }, 400);
      return json(zug === null ? await reisetag(e) : await planB(e, zug));
    }
    if (!merkliste) return json({ fehler: 'Dafür brauchst du einen Zugang.' }, 401);
    if (!melder && /^\/api\/(meldungen|gemerkt\/[0-9a-f]{16}\/meldungen$)/.test(url.pathname)) return json({ fehler: 'Meldungen aufs Handy gibt es nur mit einer Einladung.' }, 403);
    if (weg === 'GET /api/gemerkt') return json(merkliste.alle(heute()));
    if (weg === 'POST /api/gemerkt') { const liste = merkliste.merke(await koerper(request, 500000), heute()); melder?.wecke(); return json(liste); }
    const [, laut] = /^PUT \/api\/gemerkt\/([0-9a-f]{16})\/meldungen$/.exec(weg) ?? [];
    if (laut) { const liste = merkliste.setzeStumm(laut, (await koerper(request, 100)).an === false, heute()); melder.wecke(); return json(liste); }
    if (weg === 'GET /api/meldungen') return json({ schluessel: await melder.schluessel() });
    if (weg === 'POST /api/meldungen') { melder.schalteEin(person, await koerper(request, 5000), url.origin); return json({ an: true }); }
    if (weg === 'POST /api/meldungen/aus') { melder.schalteAus(person, (await koerper(request, 5000)).endpoint); return json({ an: false }); }
    if (weg === 'POST /api/meldungen/probe') { await melder.probe(person, (await koerper(request, 5000)).endpoint); return json({ an: true }); }
    const [, reise, , zug] = /^GET \/api\/unterwegs\/([0-9a-f]{16})(\/planb\/(\d))?$/.exec(weg) ?? [];
    if (reise) {
      const e = merkliste.alle(heute()).find((x) => x.id === reise);
      if (!e) return json({ fehler: 'Diese Reise ist nicht mehr gemerkt.' }, 404);
      return json(zug === undefined ? await reisetag(e) : await planB(e, Number(zug)));
    }
    const [, methode, id, ics] = /^(GET|PUT|DELETE) \/api\/gemerkt\/([0-9a-f]{16})(\.ics)?$/.exec(weg) ?? [];
    if (methode === 'DELETE' && !ics) return json(merkliste.vergiss(id, heute()));
    if (methode === 'PUT' && !ics) return json(merkliste.setzePreise(id, await koerper(request, 20000), heute()));
    const eintrag = methode === 'GET' && ics ? merkliste.kalendereintrag(id, heute()) : null;
    if (!eintrag) return json({ fehler: 'Nicht gefunden.' }, 404);
    return kalender(eintrag);
  } catch (e) {
    if (e instanceof Eingabefehler) return json({ fehler: e.message }, 400);
    if (e instanceof Andrang) return json({ fehler: e.message }, 503);
    if (e instanceof Pause) return json({ fehler: e.message }, 429);
    if (e instanceof Fahrplanfehler) return json({ fehler: e.message }, 502);
    console.error(e);
    return json({ fehler: 'Im Programm ist ein Fehler passiert. Versuch es nochmals.' }, 500);
  }
}
