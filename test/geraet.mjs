// Ein nachgestelltes Gerät: hat eigene Schlüssel und kann eine Meldung entschlüsseln, wie es der Browser tut (RFC 8291).
import { zuText, zuBytes } from '../src/push.mjs';

const t = new TextEncoder();
const zu = (...x) => new Uint8Array(Buffer.concat(x.map((y) => Buffer.from(y))));
export async function neuesGeraet(endpoint) {
  const paar = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const [eigen, auth] = [new Uint8Array(await crypto.subtle.exportKey('raw', paar.publicKey)), crypto.getRandomValues(new Uint8Array(16))];
  const ableiten = async (salt, geheim, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', geheim, 'HKDF', false, ['deriveBits']), n * 8));
  return {
    abo: { endpoint, keys: { p256dh: zuText(eigen), auth: zuText(auth) } },
    async lies(paket) {
      const b = new Uint8Array(paket);
      const [salz, absender, rest] = [b.slice(0, 16), b.slice(21, 21 + b[20]), b.slice(21 + b[20])];
      const andere = await crypto.subtle.importKey('raw', absender, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      const gemeinsam = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: andere }, paar.privateKey, 256));
      const grund = await ableiten(auth, gemeinsam, zu(t.encode('WebPush: info\0'), eigen, absender), 32);
      const key = await crypto.subtle.importKey('raw', await ableiten(salz, grund, t.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
      const klar = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await ableiten(salz, grund, t.encode('Content-Encoding: nonce\0'), 12) }, key, rest));
      return JSON.parse(Buffer.from(klar.slice(0, klar.lastIndexOf(2))).toString('utf8'));
    },
  };
}
/** Prüft den Ausweis des Absenders und gibt seine Angaben zurück. */
export async function liesAusweis(kopf) {
  const [, marke, k] = /^vapid t=([^,]+), k=(.+)$/.exec(kopf);
  const teile = marke.split('.');
  const key = await crypto.subtle.importKey('raw', zuBytes(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const echt = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, zuBytes(teile[2]), t.encode(`${teile[0]}.${teile[1]}`));
  return { echt, k, ...JSON.parse(Buffer.from(teile[1], 'base64url')) };
}
