// Anmeldeseite für eingeladene Personen: Passkey einrichten (Einladung) oder benutzen. Das Gerät fragt nach Face ID,
// Fingerabdruck oder Code. Das Gesicht verlässt das Gerät nie, hierher kommt nur eine Unterschrift.
import { szene } from './szene.js';

const $ = (id) => document.getElementById(id);
$('held').innerHTML = szene(); // feste Zeichnung aus szene.js

const zuText = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const zuBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (z) => z.charCodeAt(0));

// Die Einladung steht hinter dem #. Diesen Teil schickt der Browser nie von selbst mit.
const einladung = /^#([\w-]{43})$/.exec(location.hash)?.[1] ?? null;
const kann = Boolean(window.PublicKeyCredential && navigator.credentials);
let bereit = null; // { aufgabe, gast, um }: im Voraus geholt, damit das Gerät gleich beim Tippen fragen darf

class Absage extends Error {}
async function schicke(weg, inhalt) {
  let antwort; let daten;
  try {
    antwort = await fetch(`/anmelden/${weg}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(inhalt) });
    daten = await antwort.json();
  } catch { throw new Absage('Keine Verbindung. Versuch es nochmals.'); }
  if (!antwort.ok) throw Object.assign(new Absage(daten.fehler), { status: antwort.status });
  return daten;
}
async function hole() {
  if (!bereit || Date.now() - bereit.um > 4 * 60e3) bereit = { ...await schicke('aufgabe', einladung ? { einladung } : {}), um: Date.now() };
  return bereit;
}

async function richteEin({ aufgabe, gast }) {
  const k = await navigator.credentials.create({ publicKey: {
    challenge: zuBytes(aufgabe), rp: { id: location.hostname, name: 'Ohne Flug' },
    user: { id: new TextEncoder().encode(gast.id), name: gast.name, displayName: gast.name },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, attestation: 'none',
  } });
  const a = k.response;
  if (!a.getPublicKey?.() || !a.getAuthenticatorData) throw new Absage('Dieser Browser kann das leider nicht. Geh ohne Face ID weiter.');
  await schicke('einrichten', { einladung, id: k.id, schluessel: zuText(a.getPublicKey()), art: a.getPublicKeyAlgorithm(), angaben: zuText(a.clientDataJSON), geraet: zuText(a.getAuthenticatorData()) });
}
async function meldeAn({ aufgabe }) {
  const k = await navigator.credentials.get({ publicKey: { challenge: zuBytes(aufgabe), rpId: location.hostname, userVerification: 'required' } });
  const a = k.response;
  await schicke('anmelden', { id: k.id, angaben: zuText(a.clientDataJSON), geraet: zuText(a.authenticatorData), unterschrift: zuText(a.signature) });
}
const hinein = () => location.replace(`/${/^\?reise=[0-9a-f]{16}$/.test(location.search) ? location.search : ''}`);

function warte(ja) { for (const id of ['los', 'ohne']) $(id).disabled = ja; }
async function mach(tun) {
  $('fehler').textContent = '';
  warte(true);
  try { await tun(); hinein(); return; } catch (e) {
    if (e.status === 410) { vorbei(e.message); return; }
    $('fehler').textContent = e instanceof Absage ? e.message
      : e.name === 'NotAllowedError' ? (einladung ? 'Das wurde abgebrochen. Versuch es nochmals.' : 'Das hat nicht geklappt. Auf einem neuen Gerät brauchst du eine neue Einladung.')
        : 'Dein Gerät macht hier nicht mit. Öffne die Seite in Safari, Chrome oder Firefox.';
  }
  warte(false);
  bereit = null;
  hole().catch(() => {});
}
$('los').addEventListener('click', () => mach(async () => { const b = await hole(); await (einladung ? richteEin(b) : meldeAn(b)); }));
$('ohne').addEventListener('click', () => mach(() => schicke('ohne', { einladung })));

function vorbei(satz) {
  $('gruss').textContent = 'Nicht mehr gültig';
  $('satz').textContent = satz;
  $('hilfe').textContent = 'Hast du deinen Zugang schon eingerichtet?';
  $('ohne').hidden = true;
  $('los').hidden = true;
  const a = Object.assign(document.createElement('a'), { className: 'nebenknopf', href: '/anmelden', textContent: 'Zur Anmeldung' });
  a.addEventListener('click', (e) => { e.preventDefault(); history.replaceState(null, '', '/anmelden'); location.reload(); });
  $('hilfe').append(a);
}

if (einladung) {
  $('satz').textContent = kann ? 'Richte einmal deinen Zugang ein. Danach genügt Face ID, Fingerabdruck oder der Code deines Geräts.' : 'Dieser Browser kennt Face ID nicht. Du kannst trotzdem hinein.';
  $('los').textContent = 'Zugang einrichten';
  $('los').hidden = !kann;
  $('ohne').hidden = false;
  if (!kann) { $('ohne').className = 'los'; $('ohne').textContent = 'Weiter'; }
  $('hilfe').textContent = `${kann ? 'Ohne Face ID' : 'Danach'} bist du nur in diesem Browser angemeldet.`;
} else if (!kann) {
  $('satz').textContent = 'Dieser Browser kann dich nicht anmelden. Öffne die Seite in Safari, Chrome oder Firefox.';
  $('los').hidden = true;
}
hole().then(({ gast }) => { if (gast) $('gruss').textContent = `Hallo ${gast.name}`; warte(false); }, (e) => {
  if (e.status === 410) { vorbei(e.message); return; }
  $('fehler').textContent = e.message;
  warte(false);
});
