import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { verschluessle, schicke, neuesPaar, erlaubteAdresse, zuBytes, zuText } from '../src/push.mjs';
import { melderMit } from '../src/melder.mjs';
import { meldeablageAufPlatte } from '../src/platte.mjs';
import { neuesGeraet, liesAusweis } from './geraet.mjs';

const APPLE = 'https://web.push.apple.com/abc';
const MELDUNG = { titel: 'Zürich', text: 'Gleis 8 – später', marke: 'reise-1', weg: '/?reise=1' };

test('Verschlüsselung: gleiches Ergebnis wie das Beispiel in RFC 8291, Anhang A', async () => {
  const oeffentlich = zuBytes('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
  const jwk = { kty: 'EC', crv: 'P-256', x: zuText(oeffentlich.slice(1, 33)), y: zuText(oeffentlich.slice(33)), ext: true };
  const art = { name: 'ECDH', namedCurve: 'P-256' };
  const paar = { publicKey: await crypto.subtle.importKey('jwk', jwk, art, true, []), privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, art, true, ['deriveBits']) };
  const abo = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  const paket = await verschluessle('When I grow up, I want to be a watermelon', abo, { paar, salz: zuBytes('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.equal(zuText(paket), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('Versand: Das Gerät kann die Meldung lesen, der Absender ist belegt', async () => {
  const [g, paar] = [await neuesGeraet(APPLE), await neuesPaar()];
  let bekommen;
  const abo = { ...g.abo.keys, endpoint: APPLE, seite: 'https://zug.example' };
  assert.equal(await schicke(abo, MELDUNG, paar, { hole: async (url, r) => { bekommen = { url, ...r }; return new Response(null, { status: 201 }); } }), 'gut');
  const d = await g.lies(bekommen.body);
  assert.equal(d.web_push, 8030);
  assert.deepEqual([d.notification.title, d.notification.body, d.notification.navigate], ['Zürich', 'Gleis 8 – später', 'https://zug.example/?reise=1']);
  const a = await liesAusweis(bekommen.headers.authorization);
  assert.ok(a.echt && a.k === paar.oeffentlich);
  assert.equal(a.aud, 'https://web.push.apple.com');
  assert.ok(a.exp - Date.now() / 1000 < 24 * 3600);
  assert.ok(!bekommen.headers.authorization.includes('zug.example'));
});

test('Versand: abgemeldetes Gerät, überlasteter Dienst und Netzfehler', async () => {
  const [g, paar] = [await neuesGeraet(APPLE), await neuesPaar()];
  const abo = { ...g.abo.keys, endpoint: APPLE, seite: 'https://zug.example' };
  const mit = (status) => schicke(abo, MELDUNG, paar, { hole: async () => new Response('', { status }) });
  assert.deepEqual([await mit(410), await mit(404), await mit(429), await mit(503)], ['weg', 'weg', 'spaeter', 'spaeter']);
  assert.equal(await schicke(abo, MELDUNG, paar, { hole: async () => { throw new TypeError('kein Netz'); } }), 'spaeter');
});

test('Nur die Meldedienste der Browser bekommen etwas', () => {
  for (const gut of [APPLE, 'https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) assert.ok(erlaubteAdresse(gut), gut);
  for (const schlecht of ['http://web.push.apple.com/x', 'https://web.push.apple.com.boese.example/x', 'https://boese.example/', 'https://127.0.0.1/', 'web.push.apple.com', '']) assert.ok(!erlaubteAdresse(schlecht), schlecht);
});

test('Geräte: einschalten, ausschalten, nur eigene, kaputte Angaben', async () => {
  const datei = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zugsuche-melder-')), 'meldungen.json');
  const verschickt = []; let geweckt = 0; let antwort = 'gut';
  const ablage = meldeablageAufPlatte(datei);
  const m = melderMit(ablage, { reisen: () => [], wecke: () => { geweckt += 1; }, versand: async (abo, meldung) => { verschickt.push([abo.person, meldung.titel]); return antwort; } });
  const g = await neuesGeraet(APPLE);
  assert.equal(await m.schluessel(), await m.schluessel());
  assert.equal(await melderMit(ablage, { reisen: () => [] }).schluessel(), await m.schluessel()); // übersteht einen Neustart
  m.schalteEin('anna', g.abo, 'https://zug.example'); m.schalteEin('anna', g.abo, 'https://zug.example');
  assert.equal(ablage.abos().length, 1);
  assert.equal(geweckt, 2);
  assert.equal(fs.statSync(datei).mode & 0o777, 0o600);
  await m.probe('anna', APPLE);
  assert.deepEqual(verschickt, [['anna', 'Ohne Flug: Es klappt']]);
  await assert.rejects(m.probe('ben', APPLE), /nicht eingeschaltet/);
  m.schalteAus('ben', APPLE);
  assert.equal(ablage.abos().length, 1);
  antwort = 'spaeter'; await assert.rejects(m.probe('anna', APPLE), /in ein paar Minuten/);
  antwort = 'weg'; await assert.rejects(m.probe('anna', APPLE), /aus und wieder ein/);
  assert.equal(ablage.abos().length, 0); // das Gerät nimmt nichts mehr an
  for (const schlecht of [undefined, {}, { ...g.abo, endpoint: 'https://boese.example/' }, { endpoint: APPLE }, { endpoint: APPLE, keys: { p256dh: 'AAAA', auth: 'AAAA' } }]) assert.throws(() => m.schalteEin('anna', schlecht, ''), /keine brauchbare Adresse/);
  for (let i = 0; i < 12; i += 1) m.schalteEin('anna', { ...g.abo, endpoint: `${APPLE}${i}` }, '');
  assert.equal(ablage.abos().length, 10);
  fs.rmSync(path.dirname(datei), { recursive: true });
});
