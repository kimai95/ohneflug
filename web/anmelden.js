// Anmeldeseite: Passkey benutzen oder einrichten, mit einer Einladung (Link) oder als neues Konto (/anmelden?neu).
// Das Gerät fragt nach Face ID, Fingerabdruck oder Code. Das Gesicht verlässt das Gerät nie, hierher kommt nur eine Unterschrift.
import { szene } from './szene.js';

const $ = (id) => document.getElementById(id);
$('held').innerHTML = szene(); // feste Zeichnung aus szene.js

const zuText = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const zuBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (z) => z.charCodeAt(0));

// Die Einladung steht hinter dem #. Diesen Teil schickt der Browser nie von selbst mit.
const einladung = /^#([\w-]{43})$/.exec(location.hash)?.[1] ?? null;
const neu = !einladung && new URLSearchParams(location.search).has('neu');
const kann = Boolean(window.PublicKeyCredential && navigator.credentials);
let bereit = null; // { aufgabe, gast, selbst, um }: im Voraus geholt, damit das Gerät gleich beim Tippen fragen darf

const ANDERER = 'Öffne die Seite in Safari, Chrome oder Firefox.';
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

/** Der Name steht nur in der Passwortliste des Geräts. Ein Konto hat keinen, darum hilft dort der Tag. */
const fuerKonto = () => ({ id: crypto.getRandomValues(new Uint8Array(16)), name: `Meine Reisen seit ${new Date().toLocaleDateString('de-CH', { day: 'numeric', month: 'numeric', year: 'numeric' })}` });
async function richteEin({ aufgabe, gast }) {
  const wer = gast ? { id: new TextEncoder().encode(gast.id), name: gast.name } : fuerKonto();
  const k = await navigator.credentials.create({ publicKey: {
    challenge: zuBytes(aufgabe), rp: { id: location.hostname, name: 'Ohne Flug' },
    user: { ...wer, displayName: wer.name },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, attestation: 'none',
  } });
  const a = k.response;
  if (!a.getPublicKey?.() || !a.getAuthenticatorData) throw new Absage(`Dieser Browser kann das leider nicht. ${gast ? 'Geh ohne Face ID weiter.' : ANDERER}`);
  await schicke(gast ? 'einrichten' : 'neu', { ...(gast && { einladung }), id: k.id, schluessel: zuText(a.getPublicKey()), art: a.getPublicKeyAlgorithm(), angaben: zuText(a.clientDataJSON), geraet: zuText(a.getAuthenticatorData()) });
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
      : e.name === 'NotAllowedError' ? (einladung || neu ? 'Das wurde abgebrochen. Versuch es nochmals.' : 'Das hat nicht geklappt. Hast du dich mit dem Handy eingerichtet? Dann wähl im Fenster deines Browsers das Handy und scan damit den Code.')
        : `Dein Gerät macht hier nicht mit. ${ANDERER}`;
  }
  warte(false);
  bereit = null;
  hole().catch(() => {});
}
$('los').addEventListener('click', () => mach(async () => { const b = await hole(); await (einladung || neu ? richteEin(b) : meldeAn(b)); }));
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
  $('satz').textContent = `Dieser Browser kann dich nicht anmelden. ${ANDERER}`;
  $('los').hidden = true;
}

/** Wo sich jede Person selbst ein Konto einrichten darf, führt ein Link zur jeweils anderen Seite. */
function zeigeKonto({ voll }) {
  $('wechsel').textContent = neu ? 'Ich habe schon ein Konto' : 'Neues Konto einrichten';
  $('wechsel').href = neu ? '/anmelden' : '/anmelden?neu';
  $('wechsel').hidden = false;
  $('hilfe').textContent = 'Zum Suchen brauchst du kein Konto.';
  if (!neu) return;
  $('gruss').textContent = 'Reisen auf allen Geräten';
  $('satz').textContent = voll ? 'Heute kamen schon sehr viele neue Konten dazu. Versuch es morgen wieder. Deine Reisen bleiben solange in diesem Browser.'
    : `Richte ein Konto ein, mit Face ID, Fingerabdruck oder dem Code deines Geräts. Du brauchst kein Passwort und keine E-Mail-Adresse.${kann ? '' : ` Dieser Browser kann das nicht. ${ANDERER}`}`;
  $('los').textContent = 'Konto einrichten';
  $('los').hidden = voll || !kann;
  const mehr = Object.assign(document.createElement('a'), { href: '/datenschutz', textContent: 'Datenschutz' });
  $('hilfe').replaceChildren('Im Konto liegen deine gemerkten Reisen und die Preise dazu. Du löschst es jederzeit selbst. Mehr unter ', mehr, '.');
}
hole().then(({ gast, selbst }) => { if (gast) $('gruss').textContent = `Hallo ${gast.name}`; else if (selbst) zeigeKonto(selbst); warte(false); }, (e) => {
  if (e.status === 410) { vorbei(e.message); return; }
  $('fehler').textContent = e.message;
  warte(false);
});
