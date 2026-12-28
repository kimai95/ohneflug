// Prüft die Anmeldemarke von Cloudflare Access. Ohne gültige Marke gibt der Dienst nichts heraus, auch die Seite nicht.
export class Anmeldefehler extends Error { constructor(status, text) { super(text); this.status = status; } }

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const lesbar = (s) => JSON.parse(new TextDecoder().decode(bytes(s)));

export async function pruefeMarke(marke, schluessel, { aud, aussteller, jetzt }) {
  const teile = String(marke).split('.');
  let kopf; let inhalt;
  try { [kopf, inhalt] = [lesbar(teile[0]), lesbar(teile[1])]; } catch { throw new Anmeldefehler(401, 'Anmeldung ungültig'); }
  if (teile.length !== 3 || kopf.alg !== 'RS256') throw new Anmeldefehler(401, 'Anmeldung ungültig');
  const jwk = (schluessel.keys ?? []).find((k) => k.kid === kopf.kid);
  if (!jwk) throw new Anmeldefehler(401, 'Schlüssel unbekannt');
  const art = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('jwk', jwk, art, false, ['verify']);
  if (!await crypto.subtle.verify(art.name, key, bytes(teile[2]), new TextEncoder().encode(`${teile[0]}.${teile[1]}`))) throw new Anmeldefehler(401, 'Anmeldung ungültig');
  if (![inhalt.aud].flat().includes(aud) || inhalt.iss !== aussteller) throw new Anmeldefehler(401, 'Anmeldung gilt nicht für diesen Dienst');
  if (!(inhalt.exp > jetzt) || (inhalt.nbf && inhalt.nbf > jetzt + 60)) throw new Anmeldefehler(401, 'Anmeldung abgelaufen');
  if (!inhalt.email) throw new Anmeldefehler(401, 'Anmeldung ohne Person');
  return inhalt.email.toLowerCase();
}

let gemerkt = null;
async function holeSchluessel(aussteller, neu) {
  if (!neu && gemerkt?.aussteller === aussteller && Date.now() - gemerkt.zeit < 3600e3) return gemerkt.schluessel;
  const r = await fetch(`${aussteller}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Anmeldefehler(503, 'Anmeldedienst nicht erreichbar');
  gemerkt = { aussteller, schluessel: await r.json(), zeit: Date.now() };
  return gemerkt.schluessel;
}

/** Gibt die E-Mail-Adresse der angemeldeten Person zurück. */
export async function werIst(request, env, hole = holeSchluessel) {
  // Nur am eigenen Rechner. Die Einstellung fehlt im veröffentlichten Dienst.
  if (env.NUR_LOKAL === 'ja' && ['localhost', '127.0.0.1'].includes(new URL(request.url).hostname) && !request.headers.has('cf-access-jwt-assertion')) return request.headers.get('x-test-person') ?? 'lokal@test';
  if (!/^[a-z0-9-]+$/.test(env.ACCESS_TEAM ?? '') || !env.ACCESS_AUD) throw new Anmeldefehler(503, 'Anmeldung nicht eingerichtet');
  const marke = request.headers.get('cf-access-jwt-assertion');
  if (!marke) throw new Anmeldefehler(401, 'Nicht angemeldet');
  const aussteller = `https://${env.ACCESS_TEAM}.cloudflareaccess.com`;
  const pruefe = async (neu) => pruefeMarke(marke, await hole(aussteller, neu), { aud: env.ACCESS_AUD, aussteller, jetzt: Date.now() / 1000 });
  try { return await pruefe(false); } catch (e) {
    if (e.message !== 'Schlüssel unbekannt') throw e;
    return pruefe(true); // Cloudflare wechselt die Schlüssel ab und zu
  }
}
