import test from 'node:test';
import assert from 'node:assert/strict';
import { werIst, Anmeldefehler } from '../src/anmeldung.mjs';

const env = { ACCESS_TEAM: 'team-test', ACCESS_AUD: 'a'.repeat(64) };
const aussteller = 'https://team-test.cloudflareaccess.com';
const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) };
const [echt, fremd] = await Promise.all([1, 2].map(() => crypto.subtle.generateKey(RSA, true, ['sign', 'verify'])));
const keys = [{ ...await crypto.subtle.exportKey('jwk', echt.publicKey), kid: 'k1' }];
const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
const jetzt = Math.floor(Date.now() / 1000);

async function marke(inhalt = {}, { key = echt, kopf = {} } = {}) {
  const text = `${b64({ alg: 'RS256', kid: 'k1', ...kopf })}.${b64({ aud: [env.ACCESS_AUD], iss: aussteller, exp: jetzt + 600, email: 'Person@Example.org', ...inhalt })}`;
  const u = await crypto.subtle.sign(RSA.name, key.privateKey, new TextEncoder().encode(text));
  return `${text}.${Buffer.from(u).toString('base64url')}`;
}
const anfrage = (m, url = 'https://zugsuche.example/') => new Request(url, { headers: m ? { 'cf-access-jwt-assertion': m } : {} });
const wer = async (m, e = env, hole = async () => ({ keys })) => werIst(anfrage(await m), e, hole);
const abgewiesen = (status) => (e) => e instanceof Anmeldefehler && e.status === status;

test('Anmeldung: gültige Marke gibt die Person zurück', async () => {
  assert.equal(await wer(marke()), 'person@example.org');
});

test('Anmeldung: alles andere kommt nicht hinein', async () => {
  await assert.rejects(wer(null), abgewiesen(401));
  await assert.rejects(wer('unsinn'), abgewiesen(401));
  await assert.rejects(wer(marke({}, { key: fremd })), abgewiesen(401)); // falsch unterschrieben
  await assert.rejects(wer(marke({}, { kopf: { alg: 'none' } })), abgewiesen(401));
  await assert.rejects(wer(marke({}, { kopf: { kid: 'k9' } })), abgewiesen(401));
  await assert.rejects(wer(marke({ aud: ['andere-anwendung'] })), abgewiesen(401)); // Marke der Ressourcenplanung gilt hier nicht
  await assert.rejects(wer(marke({ iss: 'https://fremd.cloudflareaccess.com' })), abgewiesen(401));
  await assert.rejects(wer(marke({ exp: jetzt - 1 })), abgewiesen(401));
  await assert.rejects(wer(marke({ email: undefined })), abgewiesen(401));
  const [k, , u] = (await marke()).split('.');
  await assert.rejects(wer(`${k}.${b64({ aud: [env.ACCESS_AUD], iss: aussteller, exp: jetzt + 600, email: 'boese@example.org' })}.${u}`), abgewiesen(401)); // Inhalt ausgetauscht
});

test('Anmeldung: ohne Einrichtung bleibt der Dienst zu, NUR_LOKAL wirkt nur am eigenen Rechner', async () => {
  await assert.rejects(wer(marke(), { ...env, ACCESS_AUD: '' }), abgewiesen(503));
  await assert.rejects(wer(marke(), {}), abgewiesen(503));
  await assert.rejects(werIst(anfrage(null, 'https://zugsuche.example/'), { ...env, NUR_LOKAL: 'ja' }), abgewiesen(401));
  assert.equal(await werIst(anfrage(null, 'http://localhost:4393/'), { NUR_LOKAL: 'ja' }), 'lokal@test');
});

test('Anmeldung: neue Schlüssel werden einmal nachgeladen', async () => {
  const rufe = [];
  assert.equal(await wer(marke(), env, async (_, neu) => { rufe.push(neu); return { keys: neu ? keys : [] }; }), 'person@example.org');
  assert.deepEqual(rufe, [false, true]);
});
