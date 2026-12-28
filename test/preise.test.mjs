import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { betragAus, betragText, guenstigste, schluessel, summe, summenText, waehrungFuer } from '../web/preise.js';
import { reisetext } from '../web/teilen.js';
import { kurseAus, spanneVon } from '../src/preise.mjs';
import { produktVon } from '../src/regeln.mjs';
import { merklisteMit } from '../src/merkliste.mjs';
import { suche } from '../src/suche.mjs';
import { staedteZu } from '../src/orte.mjs';

const muster = (n) => JSON.parse(fs.readFileSync(new URL(`./muster-${n}.json`, import.meta.url)));
const [von, nach] = ['Zürich', 'Stockholm'].map((n) => staedteZu(n)[0]);
const frage = { von, nach, datum: '2027-01-20', zeit: '07:00', reisende: { ohne: 2, halbtax: 0, ga: 0 } };
const reise = async () => (await suche(frage, { jetzt: new Date('2026-12-26T10:00:00Z'), hole: async () => muster('zuerich-stockholm'), teil: async () => [] })).verbindungen.find((v) => v.kaeufe.length > 1);

test('Betrag lesen: Punkt, Komma, Tausender, Währungszeichen', () => {
  const faelle = [['79.99', 79.99], ['79,99', 79.99], ["1'234.50", 1234.5], ['€ 1.234,50', 1234.5], ['1 234', 1234], ['99.–', 99], ['0', 0], ['79.', 79]];
  for (const [text, wert] of faelle) assert.equal(betragAus(text), wert, text);
  assert.equal(betragAus('  '), null);
  for (const text of ['abc', '1,2,3', '-5', '12.3456']) assert.ok(Number.isNaN(betragAus(text)), text);
});

test('Währung nach Shop, Beträge mit Tausenderzeichen', () => {
  assert.equal(waehrungFuer({ shop: { name: 'SBB' } }), 'CHF');
  assert.equal(waehrungFuer({ shop: { name: 'Deutsche Bahn' } }), 'EUR');
  assert.equal(waehrungFuer({ shop: null }), 'EUR');
  assert.equal(betragText(1234.5, 'EUR'), "EUR 1'234.50");
});

test('Summe: umrechnen, fehlende Tickets, fehlender Kurs, GA zählt nicht mit', () => {
  const v = { kaeufe: [{ nr: 1 }, { nr: 2 }, { nr: 3, frei: true }] };
  const kurse = { datum: '2026-12-24', jeEuro: { EUR: 1, CHF: 0.9, GBP: 0.8 } };
  const mit = (p) => (k) => p[k.nr] ?? null;
  const ganz = summe(v, mit({ 1: { betrag: 100, waehrung: 'EUR' }, 2: { betrag: 40, waehrung: 'GBP' } }), kurse);
  assert.ok(ganz.ganz && Math.abs(ganz.franken - 135) < 1e-9);
  assert.equal(summenText(ganz), 'rund CHF 135');
  const halb = summe(v, mit({ 2: { betrag: 40, waehrung: 'GBP' } }), kurse);
  assert.deepEqual([halb.ganz, halb.fehlen], [false, [1]]);
  const ohneKurs = summe(v, mit({ 1: { betrag: 100, waehrung: 'EUR' }, 2: { betrag: 40, waehrung: 'CHF' } }), null);
  assert.equal(ohneKurs.franken, null);
  assert.equal(summenText(ohneKurs), 'EUR 100 und CHF 40');
  assert.equal(summenText(summe(v, mit({ 1: { betrag: 10.2, waehrung: 'CHF' }, 2: { betrag: 20.1, waehrung: 'CHF' } }), null)), 'CHF 30.30');
});

test('Günstigste: nur unter ganz ausgefüllten und nur bei klarem Vorsprung', () => {
  const s = (franken, ganz = true) => ({ franken, ganz });
  assert.equal(guenstigste([s(200), s(150), s(20, false)]), 1);
  assert.equal(guenstigste([s(200)]), -1);
  assert.equal(guenstigste([s(150.1), s(150.3)]), -1);
  assert.equal(guenstigste([s(null), s(150)]), -1);
});

test('SNCF-Preisspanne: TGV, Ouigo, Intercités, sonst nichts', () => {
  const orte = { paris: { name: 'Paris Gare de Lyon', lat: 48.8443, lon: 2.3743, land: 'FR' }, nord: { name: 'Paris Nord', lat: 48.8802, lon: 2.3553, land: 'FR' }, lyon: { name: 'Lyon Part Dieu', lat: 45.7605, lon: 4.8597, land: 'FR' }, basel: { name: 'Basel SBB', lat: 47.5476, lon: 7.5897, land: 'CH' }, austerlitz: { name: 'Paris Austerlitz', lat: 48.8423, lon: 2.3655, land: 'FR' }, toulouse: { name: 'Toulouse Matabiau', lat: 43.6113, lon: 1.4537, land: 'FR' } };
  const zug = (name, a, b, modus = 'HIGHSPEED_RAIL', betreiber = 'SNCF VOYAGEURS') => ({ zug: name, von: orte[a], nach: orte[b], modus, betreiber, produkt: produktVon({ modus, betreiber, zug: name, vonLand: orte[a].land, nachLand: orte[b].land, dauerMin: 120 }) });
  const tgv = spanneVon(zug('TGV INOUI 6607', 'paris', 'lyon'));
  assert.ok(tgv.von >= 10 && tgv.bis > tgv.von && tgv.bis < 300);
  assert.deepEqual(spanneVon(zug('TGV INOUI 6608', 'lyon', 'paris')), { ...tgv, zug: 'TGV INOUI 6608' }); // in beide Richtungen gleich
  assert.ok(spanneVon(zug('OUIGO 7801', 'paris', 'lyon')).von < tgv.von);
  const nacht = spanneVon(zug('ICN 3751', 'austerlitz', 'toulouse', 'LONG_DISTANCE'));
  assert.ok(nacht.liege.bis > nacht.bis);
  assert.equal(spanneVon(zug('IC 3645', 'austerlitz', 'toulouse', 'LONG_DISTANCE')).liege, null);
  assert.equal(spanneVon(zug('TGV Lyria 9210', 'basel', 'paris')), null);
  assert.equal(spanneVon(zug('TER 17752', 'paris', 'lyon', 'REGIONAL_RAIL')), null);
  assert.equal(spanneVon(zug('ICE 9580', 'paris', 'lyon')), null);
});

test('Intercités heissen im Fahrplan oft nur «IC» und gelten nicht als TGV', () => {
  const art = (zug, modus = 'LONG_DISTANCE') => produktVon({ modus, betreiber: 'SNCF VOYAGEURS', zug, vonLand: 'FR', nachLand: 'FR', dauerMin: 120 }).art;
  assert.deepEqual([art('IC 3645'), art('ICN 3751'), art('Intercity 4655'), art('TGV INOUI 6607')], ['Intercités', 'Intercités', 'Intercités', 'TGV INOUI']);
});

test('Wechselkurse: aus der Antwort der EZB, Unbrauchbares gibt null', () => {
  assert.deepEqual(kurseAus(`<Cube time='2026-12-24'><Cube currency='CHF' rate='0.9249'/><Cube currency="GBP" rate="0.83718"/></Cube>`), { datum: '2026-12-24', jeEuro: { EUR: 1, CHF: 0.9249, GBP: 0.83718 } });
  assert.equal(kurseAus('<html>Wartung</html>'), null);
});

test('Merkliste: Preise bleiben bei der Reise, Unsinn fällt weg', async () => {
  let liste = [];
  const m = merklisteMit({ lies: () => liste, setze: (e) => { liste = [...liste.filter((x) => x.id !== e.id), e]; }, entferne: (id) => { liste = liste.filter((x) => x.id !== id); } });
  const v = await reise();
  const gut = { betrag: 79.9, waehrung: 'EUR', am: '2026-12-26' };
  const [g] = m.merke({ verbindung: v, frage, preise: { 1: gut, 2: { betrag: 'viel', waehrung: 'EUR', am: '2026-12-26' }, 99: gut } }, '2026-12-26');
  assert.deepEqual(g.preise, { 1: gut });
  assert.deepEqual(m.setzePreise(g.id, { 2: { ...gut, mehr: 'x' } }, '2026-12-27')[0].preise, { 2: gut });
  assert.equal(m.alle('2026-12-27')[0].gemerktAm, '2026-12-26');
  assert.throws(() => m.setzePreise('0'.repeat(16), {}, '2026-12-27'), /nicht mehr gemerkt/);
});

test('Gleiches Ticket in zwei Verbindungen hat denselben Schlüssel, andere Reisende nicht', async () => {
  const [k] = (await reise()).kaeufe;
  assert.equal(schluessel(k, { ohne: 1 }), schluessel({ ...k, nr: 3, hinweise: [] }, { ohne: 1, ga: 0 }));
  assert.notEqual(schluessel(k, { ohne: 1 }), schluessel(k, { halbtax: 1 }));
});

test('Reise teilen: Fahrt, Tickets, Preise und Warnungen im Text', async () => {
  const v = await reise();
  const text = reisetext(v, frage, { preisVon: (k) => (k.nr === 1 ? { betrag: 79.9, waehrung: 'EUR' } : null), gesamt: 'rund CHF 74 für 1 von 2 Tickets', stand: '2026-12-26' });
  assert.match(text, /^Zürich – Stockholm, 20\.1\.2027\n/);
  for (const z of v.zuege) assert.ok(text.includes(`${z.ab.zeit} ${z.ab.ort} – ${z.an.zeit}`) && text.includes(z.zug));
  for (const k of v.kaeufe) assert.ok(text.includes(`${k.nr}. ${k.shop?.name ?? 'Betreiber direkt'}: ${k.von} – ${k.nach}`));
  assert.match(text, /Gesehener Preis: EUR 79\.90 für 2 Personen/);
  assert.match(text, /Zusammen rund CHF 74/);
  assert.doesNotMatch(text.replace(/https:\S+/g, ''), /undefined|null|NaN|false/);
  const knapp = { ...v, umstiege: v.umstiege.map((u, i) => (i ? u : { ...u, stufe: 'kritisch', minuten: 7 })) };
  assert.match(reisetext(knapp, frage, { stand: '2026-12-26' }), /Achtung: Nur 7 Min\. zum Umsteigen in .+ zu knapp/);
});
