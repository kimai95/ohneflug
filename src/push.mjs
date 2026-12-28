// Verschickt eine Meldung an ein Gerät (Web Push). Der Inhalt ist für das Gerät verschlüsselt (RFC 8291),
// der Meldedienst von Apple, Google oder Mozilla sieht nur, dass etwas kommt. Der Absender weist sich mit VAPID aus (RFC 8292).
const text = new TextEncoder();
export const zuText = (b) => Buffer.from(b).toString('base64url');
export const zuBytes = (s) => new Uint8Array(Buffer.from(s, 'base64url'));
const zusammen = (...teile) => new Uint8Array(Buffer.concat(teile.map((t) => Buffer.from(t))));

// Nur diese Dienste bekommen etwas. Sonst könnte jemand den Dienst an beliebige Adressen schicken lassen.
const DIENSTE = [/^web\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
const TESTDIENST = process.env.ZUGSUCHE_MELDEDIENST; // nur für werkzeuge/dienst-pruefen.mjs
const KONTAKT = 'mailto:noreply@example.com'; // Apple verlangt eine Angabe in dieser Form

export function erlaubteAdresse(adresse) {
  try {
    const url = new URL(adresse);
    return (url.protocol === 'https:' && DIENSTE.some((d) => d.test(url.hostname))) || Boolean(TESTDIENST && url.origin === TESTDIENST);
  } catch { return false; }
}

const KURVE = { name: 'ECDH', namedCurve: 'P-256' };
const UNTERSCHRIFT = { name: 'ECDSA', namedCurve: 'P-256' };

/** Schlüsselpaar des Absenders. Es bleibt immer das gleiche, sonst gelten die eingeschalteten Geräte nicht mehr. */
export async function neuesPaar() {
  const paar = await crypto.subtle.generateKey(UNTERSCHRIFT, true, ['sign', 'verify']);
  return { oeffentlich: zuText(await crypto.subtle.exportKey('raw', paar.publicKey)), privat: await crypto.subtle.exportKey('jwk', paar.privateKey) };
}

async function ableiten(salz, geheim, zweck, laenge) {
  const key = await crypto.subtle.importKey('raw', geheim, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salz, info: zweck }, key, laenge * 8));
}

/** einmal: Schlüsselpaar und Salz, sonst zufällig. Nur der Test gibt sie vor. */
export async function verschluessle(inhalt, abo, einmal = {}) {
  const { paar = await crypto.subtle.generateKey(KURVE, true, ['deriveBits']), salz = crypto.getRandomValues(new Uint8Array(16)) } = einmal;
  const [geraet, auth] = [zuBytes(abo.p256dh), zuBytes(abo.auth)];
  const absender = new Uint8Array(await crypto.subtle.exportKey('raw', paar.publicKey));
  const oeffentlich = await crypto.subtle.importKey('raw', geraet, KURVE, false, []);
  const gemeinsam = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: oeffentlich }, paar.privateKey, 256));
  const grund = await ableiten(auth, gemeinsam, zusammen(text.encode('WebPush: info\0'), geraet, absender), 32);
  const key = await crypto.subtle.importKey('raw', await ableiten(salz, grund, text.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await ableiten(salz, grund, text.encode('Content-Encoding: nonce\0'), 12);
  const geheim = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, zusammen(text.encode(inhalt), [2])); // 2: letzter Block
  return zusammen(salz, [0, 0, 16, 0], [absender.length], absender, new Uint8Array(geheim)); // Blockgrösse 4096
}

const ausweise = new Map(); // Apple will höchstens einen neuen Ausweis pro Stunde
async function ausweis(ziel, paar, jetzt) {
  const alt = ausweise.get(ziel + paar.oeffentlich);
  if (alt && alt.bis > jetzt) return alt.kopf;
  const teil = (o) => zuText(text.encode(JSON.stringify(o)));
  const inhalt = `${teil({ typ: 'JWT', alg: 'ES256' })}.${teil({ aud: ziel, exp: Math.floor(jetzt / 1000) + 12 * 3600, sub: KONTAKT })}`;
  const key = await crypto.subtle.importKey('jwk', paar.privat, UNTERSCHRIFT, false, ['sign']);
  const kopf = `vapid t=${inhalt}.${zuText(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text.encode(inhalt)))}, k=${paar.oeffentlich}`;
  ausweise.set(ziel + paar.oeffentlich, { kopf, bis: jetzt + 6 * 3600e3 });
  return kopf;
}

/**
 * meldung: { titel, text, marke, weg }. Ergebnis: 'gut', 'weg' (das Gerät nimmt nichts mehr an) oder 'spaeter' (nochmals versuchen).
 * Der Inhalt hat die Form von «Declarative Web Push»: Neuere iPhones zeigen ihn auch ohne den Helfer sw.js an.
 */
export async function schicke(abo, meldung, paar, { jetzt = Date.now(), hole = fetch } = {}) {
  if (!erlaubteAdresse(abo.endpoint)) return 'weg';
  const ziel = new URL(abo.endpoint).origin;
  const inhalt = JSON.stringify({ web_push: 8030, notification: { title: meldung.titel, body: meldung.text, lang: 'de-CH', dir: 'ltr', tag: meldung.marke, navigate: `${abo.seite}${meldung.weg}` } });
  try {
    const r = await hole(abo.endpoint, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(15000), body: await verschluessle(inhalt, abo),
      headers: { ttl: String(meldung.haltbar ?? 3600), urgency: 'high', 'content-type': 'application/octet-stream', 'content-encoding': 'aes128gcm', authorization: await ausweis(ziel, paar, jetzt) },
    });
    if (r.ok) return 'gut';
    console.warn('Meldung nicht angenommen', new URL(ziel).hostname, r.status, (await r.text()).slice(0, 120));
    return r.status === 404 || r.status === 410 ? 'weg' : 'spaeter';
  } catch (e) {
    console.warn('Meldedienst nicht erreichbar', new URL(ziel).hostname, e.name);
    return 'spaeter';
  }
}
