// Ein nachgestelltes Gerät mit Passkey: unterschreibt, wie es iPhone (ES256) oder Windows (RS256) tun.
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';

const text = (b) => Buffer.from(b).toString('base64url');
const summe = (b) => createHash('sha256').update(b).digest();

export function neuerPasskey(origin, { art = -7, zaehler = 0 } = {}) {
  const { publicKey, privateKey } = art === -7 ? generateKeyPairSync('ec', { namedCurve: 'P-256' }) : generateKeyPairSync('rsa', { modulusLength: 2048 });
  const id = randomBytes(20);
  const angaben = (type, aufgabe, von) => Buffer.from(JSON.stringify({ type, challenge: aufgabe, origin: von, crossOrigin: false }));
  const daten = (haus, flaggen, mehr = []) => { const z = Buffer.alloc(4); z.writeUInt32BE(zaehler); return Buffer.concat([summe(haus), Buffer.from([flaggen]), z, ...mehr]); };
  const haus = new URL(origin).hostname;
  return {
    id: text(id),
    setzeZaehler(n) { zaehler = n; },
    einrichten(aufgabe, { von = origin, fuer = haus, flaggen = 0x45, type = 'webauthn.create' } = {}) {
      const laenge = Buffer.alloc(2); laenge.writeUInt16BE(id.length);
      return { id: text(id), art, schluessel: text(publicKey.export({ type: 'spki', format: 'der' })), angaben: text(angaben(type, aufgabe, von)), geraet: text(daten(fuer, flaggen, [Buffer.alloc(16), laenge, id, Buffer.from('cose')])) };
    },
    anmelden(aufgabe, { von = origin, fuer = haus, flaggen = 0x05, type = 'webauthn.get' } = {}) {
      const [a, d] = [angaben(type, aufgabe, von), daten(fuer, flaggen)];
      return { id: text(id), angaben: text(a), geraet: text(d), unterschrift: text(sign('sha256', Buffer.concat([d, summe(a)]), privateKey)) };
    },
  };
}
