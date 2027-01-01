// Prüft den Dienst mit «OEFFENTLICH»: Suche ohne Anmeldung, Kontakt, Betreiber unter /betreiber, Konten, Bremse.
// Aufruf: PORT=4394 WRANGLER=<Pfad zu wrangler> node werkzeuge/oeffentlich-pruefen.mjs
// Mit «--luecke» prüft es nur, dass ohne vollständige Angaben nichts öffentlich wird, mit «--notbremse» nur die Grenze pro Tag für Besuche.
import assert from 'node:assert/strict';
import { basis, beende, fahrplan, gast, haus, mass, raeumeAuf, ruf, starte, suchen } from './dienst-starten.mjs';
import { staedteZu } from '../src/orte.mjs';
import { neuerPasskey } from '../test/passkey.mjs';

const angaben = ['KONTAKT_NAME:Mara Muster', 'KONTAKT_ADRESSE:Beispielweg 1|3000 Bern', 'KONTAKT_MAIL:mara@example.org', 'QUELLCODE:https://code.example.org/x'];
const anna = { 'x-test-person': 'anna@example.org' };
const [von, nach] = ['Zürich', 'Barcelona'].map((n) => staedteZu(n)[0]);
const frage = (zeit) => ({ von, nach, datum: '2027-01-20', zeit, reisende: { ohne: 2 } });
const [luecke, notbremse] = ['--luecke', '--notbremse'].map((w) => process.argv.includes(w));

const dienst = await starte('OEFFENTLICH:ja', ...(luecke ? angaben.slice(1) : angaben), ...(notbremse ? ['BESUCH_TAG:6'] : ['KONTEN_TAG:2', `FAEHREN_QUELLE:http://127.0.0.1:${fahrplan.address().port}/faehren.json`]));
try {
  if (luecke) {
    const { rolle, abfragen } = (await ruf('GET', '/api/zugang')).daten;
    assert.equal(rolle, 'betreiber', 'Ohne Namen darf die Seite nicht öffentlich werden');
    assert.equal(abfragen.grenzeBesuch, null); // ohne Besuche keine Grenze, die man zeigen müsste
  } else if (notbremse) await pruefeNotbremse();
  else { await pruefeFaehren(); await pruefe(); }
  console.log(luecke ? 'Ohne vollständige Angaben bleibt der Dienst geschlossen: gut.' : notbremse ? 'Notbremse geprüft: alles gut.' : 'Öffentlicher Dienst geprüft: alles gut.');
} finally {
  await beende(dienst);
  raeumeAuf();
}

// Höchstens 6 Abfragen am Tag, davon 5 für Suchen und die letzte nur für Plan B
async function pruefeNotbremse() {
  const gut = []; let zu = null;
  for (let h = 6; h < 12 && !zu; h += 1) {
    const r = await suchen('/api/suche', frage(`0${h}:00`.slice(-5)));
    if (r.status === 200) gut.push(h); else zu = r;
  }
  assert.ok(gut.length > 0, 'Schon die erste Suche ist gebremst');
  assert.equal(zu?.status, 429, 'Die Notbremse greift nicht');
  assert.match(zu.daten.fehler, /erst morgen weiter/);
  for (let i = 0; i < 30 && mass.abfragen < 5; i += 1) await new Promise((r) => { setTimeout(r, 100); }); // was vor der Bremse noch erlaubt war, steht vielleicht noch in der Schlange
  await new Promise((r) => { setTimeout(r, 800); });
  assert.equal(mass.abfragen, 5, 'Es gingen mehr Abfragen hinaus als erlaubt'); // was gebremst ist, kommt beim Fahrplandienst nicht an
  assert.equal((await suchen('/api/suche', frage(`0${gut[0]}:00`.slice(-5)))).status, 200, 'Gespeichertes muss weiterhin kommen');
  assert.equal(mass.abfragen, 5);
  // Wer angemeldet ist, sucht weiter, auch genau das, was beim Besuch gebremst wurde
  const naechste = frage(`0${gut.at(-1) + 1}:00`.slice(-5));
  assert.equal((await suchen('/api/suche', { ...naechste, zeit: '15:00' }, (await neuesKonto()).kopf)).status, 429, 'Ein Konto darf die Notbremse nicht umgehen');
  assert.equal(mass.abfragen, 5);
  assert.equal((await suchen('/api/suche', naechste, anna)).status, 200);
  assert.ok(mass.abfragen > 5);
  const { abfragen } = (await ruf('GET', '/api/zugang', null, anna)).daten;
  assert.deepEqual([abfragen.grenzeBesuch, abfragen.tage.at(-1).besuch, abfragen.tage.at(-1).verbindungen], [6, 5, mass.abfragen]);
}

/** Der Dienst holt die Fährzeiten, sobald jemand die Seite benutzt. Fremde sehen nur, von wann sie sind. */
async function pruefeFaehren() {
  let lage; let n = 0;
  do { await new Promise((r) => { setTimeout(r, 200); }); lage = (await ruf('GET', '/api/faehren')).daten; n += 1; } while (!lage.geholt && n < 40);
  assert.deepEqual([lage.stand, lage.fehler, Object.keys(lage)], ['2090-01-02', null, ['stand', 'geholt', 'fehler']]);
}

/** Jemand richtet selbst ein Konto ein. */
async function neuesKonto() {
  const geraet = neuerPasskey(basis);
  const aufgabe = async () => (await ruf('POST', '/anmelden/aufgabe', {})).daten.aufgabe;
  const r = await ruf('POST', '/anmelden/neu', geraet.einrichten(await aufgabe()));
  return { status: r.status, text: r.text, geraet, aufgabe, kopf: { cookie: r.kopf.get('set-cookie')?.split(';')[0] ?? '' } };
}

async function pruefeKonten(reise) {
  assert.deepEqual((await ruf('POST', '/anmelden/aufgabe', {})).daten.selbst, { voll: false });
  assert.match((await ruf('GET', '/anmelden')).text, /id="wechsel"/);
  const k = await neuesKonto();
  assert.equal(k.status, 200, k.text);
  assert.deepEqual((await ruf('GET', '/api/zugang', null, k.kopf)).daten, { rolle: 'konto' });
  assert.deepEqual((await ruf('GET', '/api/gemerkt', null, k.kopf)).daten, []); // sieht nichts von Anna
  assert.equal((await ruf('POST', '/api/gemerkt', reise, k.kopf)).daten.length, 1);
  assert.equal((await ruf('GET', '/api/meldungen', null, k.kopf)).status, 403);
  assert.equal((await ruf('POST', '/api/zugang', { name: 'Boese' }, k.kopf)).status, 403);
  assert.equal((await ruf('GET', '/api/zugang', null, anna)).daten.konten.alle, 1);
  // Auf einem zweiten Gerät mit dem gleichen Schlüssel sind die Reisen da
  const wieder = await ruf('POST', '/anmelden/anmelden', k.geraet.anmelden(await k.aufgabe()));
  const zweites = { cookie: wieder.kopf.get('set-cookie').split(';')[0] };
  assert.equal((await ruf('GET', '/api/gemerkt', null, zweites)).daten.length, 1);
  // Löschen wirkt sofort überall
  const weg = await ruf('DELETE', '/api/zugang', null, zweites);
  assert.match(weg.kopf.get('set-cookie'), /^__Host-ohneflug=; .*Max-Age=0/);
  for (const kopf of [k.kopf, zweites]) assert.equal((await ruf('GET', '/api/gemerkt', null, kopf)).status, 401);
  assert.equal((await ruf('POST', '/anmelden/anmelden', k.geraet.anmelden(await k.aufgabe()))).status, 401);
  assert.equal((await ruf('GET', '/api/gemerkt', null, anna)).daten.length, 1); // Annas Reisen bleiben
  assert.equal((await ruf('DELETE', '/api/zugang', null, anna)).status, 404); // der Betreiber löscht sich nicht aus Versehen
  // Mehr als zwei am Tag gibt es in dieser Prüfung nicht
  assert.equal((await neuesKonto()).status, 200);
  assert.equal((await neuesKonto()).status, 200);
  assert.deepEqual((await ruf('POST', '/anmelden/aufgabe', {})).daten.selbst, { voll: true });
  assert.equal((await neuesKonto()).status, 429);
}

async function pruefe() {
  // Suchen geht ohne Anmeldung, alles Persönliche bleibt zu
  assert.deepEqual((await ruf('GET', '/api/zugang')).daten, { rolle: 'besuch' });
  const start2 = await ruf('GET', '/');
  assert.doesNotMatch(start2.text, /code\.example\.org/); // der Quellcode steht unter «Kontakt»
  assert.equal(start2.kopf.get('set-cookie'), null);
  const kontaktseite = (await ruf('GET', '/kontakt')).text;
  assert.match(kontaktseite, /Mara Muster<br>Beispielweg 1<br>3000 Bern/);
  assert.match(kontaktseite, /href="https:\/\/code\.example\.org\/x"/);
  assert.match((await ruf('GET', '/datenschutz')).text, /mara@example\.org/);
  const js = await ruf('GET', '/app.js');
  assert.equal((await fetch(`${basis}/app.js`, { headers: { 'if-none-match': js.kopf.get('etag') } })).status, 304);
  const offenGesucht = await suchen('/api/suche', frage('07:00'));
  assert.equal(offenGesucht.status, 200, offenGesucht.text);
  const boese = { 'x-person': 'anna@example.org', 'x-rolle': 'betreiber', 'cf-access-jwt-assertion': 'a.b.c', cookie: `__Host-ohneflug=${'A'.repeat(43)}` };
  for (const kopf of [{}, boese]) {
    for (const [m, w, i] of [['GET', '/api/gemerkt'], ['POST', '/api/gemerkt', {}], ['GET', '/api/meldungen'], ['POST', '/api/meldungen', {}], ['GET', '/api/unterwegs/0123456789abcdef']]) assert.equal((await ruf(m, w, i, kopf)).status, 401, `${m} ${w}`);
    if (!kopf['cf-access-jwt-assertion']) continue;
    assert.equal((await ruf('GET', '/api/zugang', null, { ...kopf, 'cf-access-jwt-assertion': '' })).daten.rolle, 'besuch');
  }
  const reise = { verbindung: offenGesucht.daten.verbindungen[0], frage: frage('07:00') };
  const eigene = await ruf('POST', '/api/geraet/reisen', { eintraege: [], neu: reise });
  assert.equal(eigene.daten.length, 1, eigene.text);
  assert.equal((await ruf('POST', '/api/geraet/unterwegs', { eintrag: eigene.daten[0] })).status, 200);
  assert.equal((await ruf('POST', '/api/gemerkt', reise, anna)).status, 200);
  // Der Betreiber weist sich einmal aus und hat danach eine Sitzung im Cookie
  const tuer = async (kopf, weg = '/betreiber') => { const r = await fetch(basis + weg, { redirect: 'manual', headers: kopf }); return { status: r.status, weg: r.headers.get('location'), cookie: r.headers.get('set-cookie') }; };
  const herein = await tuer(anna, '/betreiber?reise=0123456789abcdef');
  assert.equal(herein.weg, '/?reise=0123456789abcdef');
  assert.match(herein.cookie, /^__Host-ohneflug=[\w-]{43}; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax$/);
  assert.equal((await tuer({}, '/anmelden')).status, 200);
  const alsAnna = { cookie: herein.cookie.split(';')[0] };
  assert.equal((await ruf('GET', '/api/gemerkt', null, alsAnna)).daten.length, 1); // seine Reisen hängen an der Person, nicht an der Sitzung
  assert.equal((await ruf('GET', '/api/zugang', null, alsAnna)).daten.rolle, 'betreiber');
  // Der Zähler zeigt dem Betreiber genau so viele Abfragen, wie beim Fahrplandienst angekommen sind
  const { abfragen } = (await ruf('GET', '/api/zugang', null, alsAnna)).daten;
  assert.equal(abfragen.tage.reduce((n, t) => n + t.verbindungen, 0), mass.abfragen);
  assert.ok(mass.abfragen > 0 && abfragen.richtwert === 720);
  assert.equal((await ruf('POST', '/anmelden/abmelden', {}, alsAnna)).status, 200);
  assert.equal((await ruf('GET', '/api/gemerkt', null, alsAnna)).status, 401);
  // Eingeladene melden sich jetzt auch auf der Hauptadresse an, die alte Adresse führt dorthin
  const [vorn, nochEine] = (await ruf('POST', '/api/zugang', { name: 'Mara' }, anna)).daten.link.split('#');
  assert.equal(vorn, `${basis}/anmelden`);
  assert.equal((await gast('GET', '/anmelden?reise=0123456789abcdef')).weg, `${basis}/anmelden?reise=0123456789abcdef`);
  assert.equal((await gast('GET', '//boese.example/x')).weg, `${basis}//boese.example/x`);
  for (const [m, w] of [['GET', '/api/gemerkt'], ['POST', '/anmelden/ohne']]) assert.equal((await gast(m, w, m === 'POST' ? { einladung: nochEine } : null)).status, 410);
  const marke = { cookie: (await ruf('POST', '/anmelden/ohne', { einladung: nochEine })).kopf.get('set-cookie').split(';')[0] };
  assert.deepEqual((await ruf('GET', '/api/zugang', null, marke)).daten, { rolle: 'gast', name: 'Mara' }); // keine Zahlen für Gäste
  assert.equal((await ruf('GET', '/api/meldungen', null, marke)).status, 200);
  assert.deepEqual((await ruf('GET', '/api/gemerkt', null, marke)).daten, []);
  await pruefeKonten(reise);
  // Bremse: viele Suchen in kurzer Zeit warten, die angemeldete Person nicht
  let zuViel = 0; for (let i = 0; i < 20; i += 1) zuViel += (await ruf('POST', '/api/suche', frage('07:00'))).status === 429;
  assert.ok(zuViel > 0, 'Viele Suchen werden nicht gebremst');
  assert.equal((await suchen('/api/suche', frage('07:00'), anna)).status, 200);
}
