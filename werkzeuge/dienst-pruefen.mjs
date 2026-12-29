// Prüft den Dienst, wie er ohne «OEFFENTLICH» läuft: alles hinter der Anmeldung. Öffentlich prüft ihn oeffentlich-pruefen.mjs.
// Aufruf: WRANGLER=<Pfad zu wrangler> node werkzeuge/dienst-pruefen.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { HIER, basel, basis, beende, bern, fahrplan, gast, haus, mass, post, raeumeAuf, ruf, starte, suchen, zug, zugAb } from './dienst-starten.mjs';
import { staedteZu } from '../src/orte.mjs';
import { analysieren } from '../src/empfehlung.mjs';
import { neuesGeraet, liesAusweis } from '../test/geraet.mjs';
import { neuerPasskey } from '../test/passkey.mjs';

const anna = { 'x-test-person': 'anna@example.org' };
const ben = { 'x-test-person': 'ben@example.org', 'x-person': 'anna@example.org' }; // darf sich nicht als Anna ausgeben

let dienst = await starte();
try {
  const seite = await ruf('GET', '/');
  assert.match(seite.text, /<h1>Ohne Flug</);
  assert.match(seite.kopf.get('content-security-policy'), /default-src 'self'/);
  assert.equal((await ruf('GET', '/src/dienst.mjs')).status, 404);
  for (const datei of ['/app.js', '/ablage.js', '/anleitung', '/anleitung.js', '/kontakt', '/datenschutz', '/karte.js', '/karte.json', '/preise.js', '/rueckplan.js', '/stil.css', '/szene.js', '/teilen.js', '/ueber', '/unterwegs.js', '/wohin.js', '/zeichen.svg', '/zugang', '/zugang.js']) assert.equal((await ruf('GET', datei)).status, 200, datei);
  assert.equal((await ruf('GET', '/api/orte?q=Barcel')).daten[0].name, 'Barcelona');

  const [von, nach] = ['Zürich', 'Barcelona'].map((n) => staedteZu(n)[0]);
  const datum = '2027-01-20';
  const frage = (zeit) => ({ von, nach, datum, zeit, reisende: { ohne: 2 } });
  const [r, zweite] = await Promise.all([suchen('/api/suche', frage('07:00')), suchen('/api/suche', frage('09:00'))]);
  assert.equal(r.status, 200, r.text);
  assert.equal(zweite.status, 200, zweite.text);
  assert.ok(r.daten.verbindungen.length);
  assert.equal(mass.hoechstens, 1); // auch zwei Suchen gleichzeitig fragen nacheinander
  // Lange Suche: Keine Anfrage dauert lange, und sie läuft weiter, wenn das Handy mitten darin die Verbindung verliert
  mass.traegheit = 2500;
  const vorLang = mass.abfragen;
  const abbruch = new AbortController(); setTimeout(() => abbruch.abort(), 1000);
  await assert.rejects(fetch(`${basis}/api/suche`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(frage('11:00')), signal: abbruch.signal }));
  await new Promise((r2) => { setTimeout(r2, 500); });
  let lang = await ruf('POST', '/api/suche', frage('11:00')); let laengste = 0; let nachfragen = 0;
  while (lang.status === 202) { const t = Date.now(); lang = await ruf('GET', `/api/auftrag/${lang.daten.auftrag}`); laengste = Math.max(laengste, Date.now() - t); nachfragen += 1; }
  assert.equal(lang.status, 200, lang.text);
  assert.ok(lang.daten.verbindungen.length);
  assert.ok(nachfragen >= 1 && laengste < 4000, `${nachfragen} Nachfragen, längste ${laengste} ms`);
  assert.equal(mass.abfragen - vorLang, 2); // nach dem Abbruch hat nichts neu begonnen
  // Wer etwas anderes sucht, muss nicht auf die alte Suche warten
  const alt = await ruf('POST', '/api/suche', frage('13:00'));
  assert.equal(alt.status, 202, alt.text);
  assert.equal((await ruf('DELETE', `/api/auftrag/${alt.daten.auftrag}`)).status, 200);
  assert.equal((await ruf('GET', `/api/auftrag/${alt.daten.auftrag}`)).status, 404);
  await new Promise((r2) => { setTimeout(r2, 6000); });
  mass.traegheit = 150;

  const vorher = mass.abfragen;
  await suchen('/api/suche', frage('07:00'));
  assert.equal(mass.abfragen, vorher);

  const reise = { verbindung: r.daten.verbindungen[0], frage: frage('07:00') };
  const gemerkt = await ruf('POST', '/api/gemerkt', reise, anna);
  assert.equal(gemerkt.daten.length, 1, gemerkt.text);
  const { id } = gemerkt.daten[0];
  assert.deepEqual((await ruf('GET', '/api/kurse')).daten.jeEuro, { EUR: 1, CHF: 0.9, GBP: 0.8 });
  const preis = { 1: { betrag: 152, waehrung: 'EUR', am: '2026-12-26' } };
  assert.deepEqual((await ruf('PUT', `/api/gemerkt/${id}`, preis, anna)).daten[0].preise, preis);
  assert.equal((await ruf('PUT', `/api/gemerkt/${id}`, preis, ben)).status, 400); // nur bei der eigenen Reise
  assert.deepEqual((await ruf('GET', '/api/gemerkt', null, ben)).daten, []); // jede Person sieht nur ihre Liste
  assert.deepEqual((await ruf('DELETE', `/api/gemerkt/${id}`, null, ben)).daten, []);
  assert.equal((await ruf('POST', '/api/gemerkt', reise, { origin: 'https://boese.example' })).status, 403);

  await beende(dienst);
  dienst = await starte();
  const danach = (await ruf('GET', '/api/gemerkt', null, anna)).daten[0]; // übersteht einen Neustart
  assert.equal(danach.id, id);
  assert.deepEqual(danach.preise, preis);
  await suchen('/api/suche', frage('07:00'));
  assert.equal(mass.abfragen, vorher);

  const start = Date.now();
  const wohin = await suchen('/api/wohin', { von, datum, zeit: '07:00' });
  assert.equal(wohin.status, 200, wohin.text.slice(0, 300));
  assert.ok(wohin.daten.punkte.length > 3000 && wohin.daten.ziele.length > 5);
  const [zuerst, mb] = [Date.now() - start, (wohin.text.length / 1e6).toFixed(2)];
  const nochmals = Date.now();
  assert.deepEqual((await suchen('/api/wohin', { von, datum, zeit: '07:00' })).daten, wohin.daten); // aus der Datenbank
  assert.ok(Date.now() - nochmals < zuerst);
  assert.equal((await ruf('POST', '/api/wohin', { datum })).status, 400);

  const tag = await ruf('GET', `/api/unterwegs/${id}`, null, anna);
  assert.equal(tag.status, 200, tag.text);
  assert.equal(tag.daten.zuege.length, danach.verbindung.zuege.length);
  assert.equal((await ruf('GET', `/api/unterwegs/${id}`, null, ben)).status, 404); // auch der Reisetag gehört nur einer Person
  const planB = await ruf('GET', `/api/unterwegs/${id}/planb/0`, null, anna);
  assert.equal(planB.status, 200, planB.text);
  assert.ok(planB.daten.regel.titel);
  assert.deepEqual((await ruf('DELETE', `/api/gemerkt/${id}`, null, anna)).daten, []);

  // Meldungen: Gerät einschalten, Reise merken, und der Wecker schickt von selbst eine Meldung zur Verspätung
  const adresse = `http://127.0.0.1:${fahrplan.address().port}/push/anna`;
  const geraet = await neuesGeraet(adresse);
  const { schluessel } = (await ruf('GET', '/api/meldungen', null, anna)).daten;
  assert.equal((await ruf('POST', '/api/meldungen', { ...geraet.abo, endpoint: 'https://boese.example/' }, anna)).status, 400);
  assert.equal((await ruf('POST', '/api/meldungen', geraet.abo, anna)).status, 200);
  assert.equal((await ruf('POST', '/api/meldungen/probe', { endpoint: adresse }, ben)).status, 400); // nur an eigene Geräte
  assert.equal((await ruf('POST', '/api/meldungen/probe', { endpoint: adresse }, anna)).status, 200);
  assert.equal((await geraet.lies(post[0].paket)).notification.title, 'Ohne Flug: Es klappt');
  const ausweis = await liesAusweis(post[0].kopf.authorization);
  assert.ok(ausweis.echt && ausweis.k === schluessel);
  const verbindung = analysieren({ legs: [zug] }, { heute: zugAb.slice(0, 10), versatzTage: 0, vonStadt: true, nachStadt: true });
  const ortVon = (p) => ({ ...p, art: 'stadt', land: 'CH' });
  const unterwegs = await ruf('POST', '/api/gemerkt', { verbindung, frage: { von: ortVon(bern), nach: ortVon(basel), datum: verbindung.ab.datum, zeit: '07:00', reisende: { ohne: 1, halbtax: 0, ga: 0 } } }, anna);
  assert.equal(unterwegs.status, 200, unterwegs.text);
  const gemerktUm = Date.now();
  while (post.length < 2 && Date.now() - gemerktUm < 20000) await new Promise((r) => { setTimeout(r, 200); });
  assert.equal(post.length, 2, 'Der Wecker hat nichts geschickt');
  const { notification: meldung } = await geraet.lies(post[1].paket);
  assert.equal(meldung.title, 'IC 961 hat 20 Minuten Verspätung');
  assert.equal(meldung.navigate, `${basis}/?reise=${unterwegs.daten[0].id}`);
  const wecker = Date.now() - gemerktUm;
  const still = await ruf('PUT', `/api/gemerkt/${unterwegs.daten[0].id}/meldungen`, { an: false }, anna);
  assert.equal(still.daten[0].stumm, true);
  await new Promise((r) => { setTimeout(r, 3500); });
  assert.equal(post.length, 2); // die gleiche Verspätung meldet er nicht nochmals
  assert.equal((await ruf('POST', '/api/meldungen/aus', { endpoint: adresse }, anna)).status, 200);
  assert.equal((await ruf('POST', '/api/meldungen/probe', { endpoint: adresse }, anna)).status, 400);
  for (const [datei, typ] of [['app.webmanifest', 'manifest+json'], ['sw.js', 'javascript'], ['symbol-180.png', 'image/png']]) {
    const r = await fetch(`${basis}/${datei}`);
    assert.ok(r.ok && r.headers.get('content-type').includes(typ), `${datei}: ${r.status} ${r.headers.get('content-type')}`);
  }

  // Eingeladene Personen: eigene Adresse. Ohne Anmeldung ist dort nur die Anmeldeseite zu sehen
  const offen = ['anmelden.html', 'anmelden.js', 'szene.js', 'stil.css', 'zeichen.svg', 'app.webmanifest', 'symbol-180.png', 'symbol-192.png', 'symbol-512.png'];
  const falsch = { 'x-person': 'anna@example.org', 'x-rolle': 'betreiber', 'x-test-person': 'anna@example.org', 'cf-access-jwt-assertion': 'a.b.c', cookie: `__Host-ohneflug=${'A'.repeat(43)}` };
  for (const datei of ['', 'zugang', 'ueber', 'anleitung', ...fs.readdirSync(path.join(HIER, 'web')).filter((d) => !offen.includes(d) && !['kontakt.html', 'datenschutz.html'].includes(d))]) {
    for (const kopf of [{}, falsch]) { const r = await gast('GET', `/${datei}`, null, kopf); assert.ok(r.status === 302 && r.weg === '/anmelden', `${datei}: ${r.status} ${r.weg}`); }
  }
  for (const datei of [...offen, 'kontakt', 'datenschutz']) assert.equal((await gast('GET', `/${datei.replace('.html', '')}`)).status, 200, datei);
  for (const pfad of ['/api/gemerkt', '/api/zugang', '/api/kurse', '/api/meldungen', '/api/orte?q=Bern', '/%61pi/gemerkt', '//api/gemerkt', '/anmelden/../api/gemerkt']) for (const kopf of [{}, falsch]) assert.ok([401, 302].includes((await gast('GET', pfad, null, kopf)).status), pfad);
  assert.equal((await gast('POST', '/api/zugang', { name: 'Boese' }, falsch)).status, 401);
  assert.equal((await gast('GET', '/?reise=0123456789abcdef')).weg, '/anmelden?reise=0123456789abcdef');
  assert.equal((await gast('GET', '/?reise=//boese.example')).weg, '/anmelden');
  // Einladen, einrichten, benutzen, abmelden, wieder anmelden, entfernen
  const { link } = (await ruf('POST', '/api/zugang', { name: 'Mara Ü' }, anna)).daten;
  const einladung = link.split('#')[1];
  const handy = neuerPasskey(haus);
  const aufgabe = async () => (await gast('POST', '/anmelden/aufgabe', {})).daten.aufgabe;
  const drin = await gast('POST', '/anmelden/einrichten', { einladung, ...handy.einrichten(await aufgabe()) });
  assert.equal(drin.status, 200, drin.text);
  const mara = { cookie: drin.cookie, 'x-person': 'anna@example.org', 'x-rolle': 'betreiber' };
  assert.deepEqual((await gast('GET', '/api/zugang', null, mara)).daten, { rolle: 'gast', name: 'Mara Ü' });
  assert.equal((await gast('POST', '/api/zugang', { name: 'Boese' }, mara)).status, 403);
  assert.match((await gast('GET', '/', null, mara)).text, /<h1>Ohne Flug</);
  assert.ok((await ruf('GET', '/api/gemerkt', null, anna)).daten.length);
  assert.deepEqual((await gast('GET', '/api/gemerkt', null, mara)).daten, []); // sieht die Reisen der anderen nicht
  assert.equal((await gast('POST', '/api/gemerkt', reise, mara)).daten.length, 1);
  assert.equal((await gast('POST', '/anmelden/abmelden', {}, mara)).status, 200);
  assert.equal((await gast('GET', '/api/gemerkt', null, mara)).status, 401);
  const wieder = { cookie: (await gast('POST', '/anmelden/anmelden', handy.anmelden(await aufgabe()))).cookie };
  assert.equal((await gast('GET', '/api/gemerkt', null, wieder)).daten.length, 1);
  assert.equal((await fetch(`${basis}/api/zugang`, { headers: { cookie: wieder.cookie } }).then((r) => r.json())).rolle, 'betreiber'); // auf der Hauptadresse gilt das Cookie nichts
  const [{ id: gastId }] = (await ruf('GET', '/api/zugang', null, anna)).daten.personen;
  assert.deepEqual((await ruf('DELETE', `/api/zugang/${gastId}`, null, anna)).daten.personen, []);
  assert.equal((await gast('GET', '/api/gemerkt', null, wieder)).status, 401);
  let gebremst = 0; for (let i = 0; i < 40; i += 1) gebremst += (await gast('POST', '/anmelden/aufgabe', {})).status === 429;
  assert.ok(gebremst > 0, 'Viele Versuche werden nicht gebremst');
  console.log(`Meldung zur Verspätung kam ${wecker} ms nach dem Merken an.`);
  console.log(`Wohin-Karte: ${zuerst} ms für 45 MB, ${mb} MB an die Seite.`);
  console.log(`Dienst geprüft: alles gut (${mass.abfragen} Fahrplanabfragen, höchstens ${mass.hoechstens} gleichzeitig).`);
} finally {
  await beende(dienst);
  raeumeAuf();
}
