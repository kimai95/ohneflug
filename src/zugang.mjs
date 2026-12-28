// Eigene Anmeldung für eingeladene Personen, ohne Passwort und ohne Anmeldeseite von Cloudflare.
// Der Betreiber erzeugt eine Einladung (einmal gültig). Damit richtet die Person einen Passkey ein (Face ID, Fingerabdruck
// oder Gerätecode, Norm WebAuthn). Danach hält eine Sitzung im Cookie. Gespeichert werden nur Prüfsummen von Einladung und Sitzung.
import { eigeneSeite, json, koerper } from './anwendung.mjs';
import { zuBytes, zuText } from './push.mjs';
import { Eingabefehler } from './suche.mjs';

const TAG = 86400e3;
export const FRIST = { einladung: 7 * TAG, sitzung: 90 * TAG, betreiber: 30 * TAG, aufgabe: 5 * 60e3 };
const BETREIBER = 'betreiber:'; // so beginnt in der Ablage die Sitzung des Betreibers, eine eingeladene Person beginnt mit «gast:»
const HOECHSTENS = 20; // Personen
export const COOKIE = '__Host-ohneflug';

export class Zugangsfehler extends Error { constructor(text, status = 401) { super(text); this.status = status; } }
const VORBEI = 'Diese Einladung gilt nicht mehr. Bitte um eine neue.';

const text = new TextEncoder();
const zufall = (n = 32) => zuText(crypto.getRandomValues(new Uint8Array(n)));
const summe = async (b) => new Uint8Array(await crypto.subtle.digest('SHA-256', b));
const summeVon = async (t) => zuText(await summe(text.encode(t)));
const gleich = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const zusammen = (a, b) => { const c = new Uint8Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; };

/** Welche Schlüssel angenommen werden: ES256 (iPhone, Android, Mac) und RS256 (Windows). */
const ARTEN = {
  '-7': { lade: { name: 'ECDSA', namedCurve: 'P-256' }, pruefe: { name: 'ECDSA', hash: 'SHA-256' }, unterschrift: ausDer },
  '-257': { lade: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, pruefe: { name: 'RSASSA-PKCS1-v1_5' }, unterschrift: (u) => u },
};
const ladeSchluessel = (spki, art) => crypto.subtle.importKey('spki', zuBytes(spki), ARTEN[art].lade, false, ['verify']);

/** Geräte unterschreiben im Format DER, die Prüfung braucht r und s zu je 32 Bytes. */
function ausDer(der) {
  let i = 2;
  const teil = () => {
    const n = der[i + 1];
    if (der[i] !== 2 || !(n > 0) || i + 2 + n > der.length) throw new Zugangsfehler('Die Anmeldung ist nicht lesbar.');
    const zahl = der.slice(i + 2, i + 2 + n);
    i += 2 + n;
    const ziel = new Uint8Array(32);
    const kurz = zahl.slice(Math.max(0, n - 32));
    ziel.set(kurz, 32 - kurz.length);
    return ziel;
  };
  const r = teil();
  return zusammen(r, teil());
}

/** ablage: siehe zugangInDatenbank. ort: { host, origin } der Seite, auf der sich die Person anmeldet. */
export function zugangMit(ablage, { jetzt = () => Date.now() } = {}) {
  let siegel = null;
  async function siegelschluessel() {
    let roh = ablage.siegel();
    if (!roh) { roh = zufall(); ablage.setzeSiegel(roh); }
    siegel ??= await crypto.subtle.importKey('raw', zuBytes(roh), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    return siegel;
  }

  /** Eine Zufallszahl, die das Gerät unterschreibt. Sie trägt ihr Siegel bei sich, darum muss sie nirgends gespeichert werden. */
  async function aufgabe() {
    const roh = `${jetzt()}.${zufall(16)}`;
    return zuText(text.encode(`${roh}.${zuText(new Uint8Array(await crypto.subtle.sign('HMAC', await siegelschluessel(), text.encode(roh))))}`));
  }
  async function pruefeAufgabe(a) {
    const [zeit, zahl, unterschrift] = new TextDecoder().decode(zuBytes(String(a))).split('.');
    const echt = unterschrift && await crypto.subtle.verify('HMAC', await siegelschluessel(), zuBytes(unterschrift), text.encode(`${zeit}.${zahl}`));
    if (!echt || !(jetzt() - Number(zeit) < FRIST.aufgabe) || Number(zeit) > jetzt() + 1000) throw new Zugangsfehler('Das hat zu lange gedauert. Versuch es nochmals.');
    if (!ablage.verbrauche(zahl, jetzt() + FRIST.aufgabe, jetzt())) throw new Zugangsfehler('Versuch es nochmals.');
  }

  /** Prüft, was bei Einrichten und Anmelden gleich ist: richtige Seite, frische Aufgabe, Person hat sich dem Gerät gezeigt. */
  async function pruefeGeraet({ angaben, geraet }, art, ort) {
    let c;
    try { c = JSON.parse(new TextDecoder().decode(zuBytes(angaben))); } catch { throw new Zugangsfehler('Die Anmeldung ist nicht lesbar.'); }
    if (c.type !== art || c.origin !== ort.origin || c.crossOrigin === true) throw new Zugangsfehler('Diese Anmeldung gehört zu einer anderen Seite.');
    const daten = zuBytes(geraet);
    if (daten.length < 37 || !gleich(daten.slice(0, 32), await summe(text.encode(ort.host)))) throw new Zugangsfehler('Diese Anmeldung gehört zu einer anderen Seite.');
    if ((daten[32] & 0b101) !== 0b101) throw new Zugangsfehler('Dein Gerät hat dich nicht erkannt. Versuch es nochmals.');
    await pruefeAufgabe(c.challenge);
    return { daten, zaehler: new DataView(daten.buffer, daten.byteOffset + 33, 4).getUint32(0) };
  }

  async function oeffne(gast) {
    const marke = zufall();
    ablage.setzeSitzung(await summeVon(marke), gast, jetzt() + FRIST.sitzung, jetzt());
    return marke;
  }
  async function gastZu(einladung) {
    const gast = /^[\w-]{43}$/.test(einladung ?? '') ? ablage.einladung(await summeVon(einladung), jetzt()) : null;
    if (!gast) throw new Zugangsfehler(VORBEI, 410);
    return gast;
  }
  /** Eine Einladung gilt einmal. Entscheidend ist, wer sie als Erstes aus der Ablage nimmt. */
  async function loeseEin(einladung) {
    if (!ablage.nimmEinladung(await summeVon(einladung), jetzt())) throw new Zugangsfehler(VORBEI, 410);
  }
  async function neueEinladung(gast) {
    const einladung = zufall();
    const bis = jetzt() + FRIST.einladung;
    ablage.setzeEinladung(await summeVon(einladung), gast, bis);
    return { einladung, bis };
  }

  return {
    aufgabe, gastZu,
    async richteEin({ einladung, id, schluessel, art, ...antwort }, ort) {
      const gast = await gastZu(einladung);
      if (!Object.hasOwn(ARTEN, String(art)) || !/^[\w-]{16,1400}$/.test(id ?? '')) throw new Zugangsfehler('Dieses Gerät kann das leider nicht.', 400);
      const { daten, zaehler } = await pruefeGeraet(antwort, 'webauthn.create', ort);
      const laenge = daten.length > 55 ? daten[53] * 256 + daten[54] : 0;
      if (!laenge || zuText(daten.slice(55, 55 + laenge)) !== id) throw new Zugangsfehler('Die Anmeldung ist nicht lesbar.', 400);
      try { await ladeSchluessel(schluessel, art); } catch { throw new Zugangsfehler('Dieses Gerät kann das leider nicht.', 400); }
      if (ablage.passkey(id)) throw new Zugangsfehler('Dieses Gerät ist schon eingerichtet. Melde dich an.', 409);
      await loeseEin(einladung);
      ablage.setzePasskey({ id, gast: gast.id, schluessel, art, zaehler });
      return oeffne(gast.id);
    },
    /** Für Geräte ohne Passkey: Die Einladung öffnet nur diesen Browser. */
    async ohnePasskey({ einladung }) {
      const gast = await gastZu(einladung);
      await loeseEin(einladung);
      return oeffne(gast.id);
    },
    async meldeAn({ id, unterschrift, ...antwort }, ort) {
      const p = ablage.passkey(String(id));
      if (!p) throw new Zugangsfehler('Dieser Zugang ist hier nicht bekannt. Bitte um eine neue Einladung.');
      const { daten, zaehler } = await pruefeGeraet(antwort, 'webauthn.get', ort);
      const a = ARTEN[p.art];
      const echt = await crypto.subtle.verify(a.pruefe, await ladeSchluessel(p.schluessel, p.art), a.unterschrift(zuBytes(unterschrift)), zusammen(daten, await summe(zuBytes(antwort.angaben))));
      if (!echt) throw new Zugangsfehler('Die Anmeldung hat nicht geklappt. Versuch es nochmals.');
      if (zaehler && zaehler <= p.zaehler) throw new Zugangsfehler('Die Anmeldung hat nicht geklappt. Bitte um eine neue Einladung.');
      if (!ablage.setzeZaehler(id, zaehler)) throw new Zugangsfehler('Dieser Zugang ist hier nicht bekannt. Bitte um eine neue Einladung.');
      return oeffne(p.gast);
    },
    /** Wer gehört zu dieser Marke? Eine benutzte Sitzung verlängert sich. */
    async wer(marke) {
      if (!/^[\w-]{43}$/.test(marke ?? '')) return null;
      const h = await summeVon(marke);
      const s = ablage.sitzung(h, jetzt());
      if (!s) return null;
      if (s.gast.startsWith(BETREIBER)) return { rolle: 'betreiber', person: s.gast.slice(BETREIBER.length), name: '' };
      if (!s.name) return null;
      if (s.bis - jetzt() < FRIST.sitzung - TAG) ablage.verlaengere(h, jetzt() + FRIST.sitzung);
      return { rolle: 'gast', person: s.gast, name: s.name };
    },
    /** Der Betreiber hat sich bei Cloudflare Access ausgewiesen (anmeldung.mjs). Seine Sitzung verlängert sich nicht von selbst. */
    async betreiber(person) {
      const marke = zufall();
      ablage.setzeSitzung(await summeVon(marke), BETREIBER + person, jetzt() + FRIST.betreiber, jetzt());
      return marke;
    },
    async meldeAb(marke) { if (marke) ablage.schliesse(await summeVon(marke)); },

    personen: () => ablage.personen(jetzt()),
    async ladeEin(name) {
      const n = String(name ?? '').replace(/\s+/g, ' ').trim();
      if (!n || n.length > 40) throw new Eingabefehler('Gib einen Namen mit höchstens 40 Zeichen ein.');
      if (ablage.personen(jetzt()).length >= HOECHSTENS) throw new Eingabefehler(`Mehr als ${HOECHSTENS} Personen gehen nicht.`);
      const gast = `gast:${zufall(12)}`;
      ablage.setzeGast(gast, n, jetzt());
      return neueEinladung(gast);
    },
    async ladeNochmalsEin(gast) {
      if (!ablage.personen(jetzt()).some((p) => p.id === gast)) throw new Eingabefehler('Diese Person gibt es nicht mehr.');
      return neueEinladung(gast);
    },
    entferne: (gast) => ablage.entferneGast(gast),
  };
}

export const cookie = (marke, sekunden) => `${COOKIE}=${marke}; Path=/; Max-Age=${sekunden}; HttpOnly; Secure; SameSite=Lax`;
export const markeAus = (request) => new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]{43})(?:;|$)`).exec(request.headers.get('cookie') ?? '')?.[1] ?? null;
const mitCookie = (daten, wert) => { const r = json(daten); r.headers.append('set-cookie', wert); return r; };

/** Beantwortet /anmelden/… auf der Adresse für Gäste (offen für alle) und /api/zugang… */
export async function antworteZugang(request, { zugang, rolle, name, gasthaus, abfragen }) {
  const url = new URL(request.url);
  const weg = `${request.method} ${url.pathname}`;
  const ort = { host: url.hostname, origin: url.origin };
  try {
    if (!eigeneSeite(request, url)) return json({ fehler: 'Nicht erlaubt.' }, 403);
    if (request.method === 'POST' && !(request.headers.get('content-type') ?? '').startsWith('application/json')) return json({ fehler: 'Nicht erlaubt.' }, 415);
    const offen = { '/anmelden/einrichten': 'richteEin', '/anmelden/ohne': 'ohnePasskey', '/anmelden/anmelden': 'meldeAn' }[url.pathname];
    if (weg === 'POST /anmelden/aufgabe') {
      const { einladung } = await koerper(request, 500);
      const gast = einladung ? await zugang.gastZu(einladung) : null;
      return json({ aufgabe: await zugang.aufgabe(), ...(gast && { gast }) });
    }
    if (request.method === 'POST' && offen) return mitCookie({ an: true }, cookie(await zugang[offen](await koerper(request, 10000), ort), 400 * 86400));
    if (weg === 'POST /anmelden/abmelden') { await zugang.meldeAb(markeAus(request)); return mitCookie({ an: false }, cookie('', 0)); }

    if (weg === 'GET /api/zugang') return json(rolle === 'betreiber' ? { rolle, personen: zugang.personen(), abfragen: abfragen() } : { rolle, name });
    if (url.pathname.startsWith('/api/zugang') && rolle !== 'betreiber') return json({ fehler: 'Das kann nur, wer dich eingeladen hat.' }, 403);
    const mitLink = ({ einladung, bis }) => json({ link: `${gasthaus}/anmelden#${einladung}`, bis, personen: zugang.personen() });
    if (weg === 'POST /api/zugang') return mitLink(await zugang.ladeEin((await koerper(request, 1000)).name));
    const [, methode, gast, nochmals] = /^(POST|DELETE) \/api\/zugang\/(gast:[\w-]{16})(\/einladung)?$/.exec(weg) ?? [];
    if (methode === 'POST' && nochmals) return mitLink(await zugang.ladeNochmalsEin(gast));
    if (methode === 'DELETE' && !nochmals) { zugang.entferne(gast); return json({ rolle, personen: zugang.personen() }); }
    return json({ fehler: 'Nicht gefunden.' }, 404);
  } catch (e) {
    if (e instanceof Zugangsfehler) { console.warn('Zugang abgewiesen', url.pathname, e.status); return json({ fehler: e.message }, e.status); }
    if (e instanceof Eingabefehler) return json({ fehler: e.message }, 400);
    console.error(e);
    return json({ fehler: 'Im Programm ist ein Fehler passiert. Versuch es nochmals.' }, 500);
  }
}
