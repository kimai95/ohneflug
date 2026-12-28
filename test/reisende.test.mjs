import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { suche, Eingabefehler } from '../src/suche.mjs';
import { staedteZu } from '../src/orte.mjs';
import { pruefeReisende, Reisendenfehler } from '../src/reisende.mjs';
import { analysieren, kaufplan } from '../src/empfehlung.mjs';
import { shoplink } from '../src/shoplinks.mjs';
import { rueckplan } from '../web/rueckplan.js';

const muster = (n) => JSON.parse(fs.readFileSync(new URL(`./muster-${n}.json`, import.meta.url)));
const stadt = (n) => staedteZu(n)[0];
const sucheMit = (n, a, b, extra = {}) => suche({ von: stadt(a), nach: stadt(b), datum: '2027-01-20', ...extra }, { jetzt: new Date('2026-12-26T10:00:00Z'), hole: async () => muster(n), teil: async () => [] });
const mitZug = (r, zug) => r.verbindungen.find((v) => v.zuege.some((z) => z.zug === zug));

test('Reisende: Vorgabe, Grenzen und ungültige Werte', () => {
  assert.deepEqual(pruefeReisende(), { ohne: 1, halbtax: 0, ga: 0, anzahl: 1 });
  assert.equal(pruefeReisende({ ohne: 0, halbtax: 2, ga: 1 }).anzahl, 3);
  for (const falsch of [{ ohne: 0 }, { ohne: 10 }, { ohne: -1, ga: 2 }, { ohne: '1' }, { ohne: 1.5 }]) assert.throws(() => pruefeReisende(falsch), Reisendenfehler, JSON.stringify(falsch));
});

test('GA: Das Ticket nach Deutschland beginnt erst in Basel, auch wenn der Zug weiterfährt', async () => {
  const v = mitZug(await sucheMit('bern-berlin-nacht', 'Bern', 'Berlin', { reisende: { ohne: 0, ga: 1 } }), 'IC 60409');
  const k = v.kaeufe[0];
  assert.equal(k.von, 'Basel SBB');
  assert.deepEqual(k.zuege, ['IC 60409']);
  assert.match(k.link.url, /so=Basel%20SBB&zo=Berlin/);
  assert.match(k.abo[0], /GA gilt bis Basel SBB/);
  assert.doesNotMatch(k.abo.join(' '), /gleichen Zug/); // in Basel wird umgestiegen
  assert.ok(k.quellen.some((q) => /sbb\.ch/.test(q.url)));
});

test('GA gemischt: Ticket ab Bern für die anderen, eigener Link ab Basel für die Person mit GA', async () => {
  const v = mitZug(await sucheMit('bern-berlin-nacht', 'Bern', 'Berlin', { reisende: { ohne: 1, halbtax: 1, ga: 1 } }), 'IC 60409');
  const k = v.kaeufe[0];
  assert.equal(k.von, 'Bern');
  assert.equal(k.personen, 2);
  assert.match(k.link.url, /KLASSENLOS:2&/);
  assert.match(k.gaLink.text, /ab Basel SBB/);
  assert.match(k.gaLink.url, /so=Basel%20SBB.*KLASSENLOS:1&|KLASSENLOS:1&.*so=Basel/);
  assert.match(k.abo.join(' '), /Halbtax nicht/);
});

test('Ohne Abo ändert sich nichts an Strecke, Personen und Texten', async () => {
  const r = await sucheMit('bern-berlin-nacht', 'Bern', 'Berlin');
  for (const v of r.verbindungen) for (const k of v.kaeufe) { assert.deepEqual(k.abo, []); assert.equal(k.frei, false); assert.equal(k.personen, 1); assert.equal(k.gaLink, null); }
});

test('GA im Inland: kein Ticket nötig, der Kaufplan lässt es weg', async () => {
  const v = (await sucheMit('zuerich-barcelona', 'Zürich', 'Barcelona', { reisende: { ohne: 0, ga: 2 } })).verbindungen;
  const lyria = v.find((x) => x.zuege.some((z) => /Lyria/.test(z.zug)));
  assert.equal(lyria.kaeufe[0].von, 'Zürich HB'); // Pflichtreservierung: Ticket ab dem Einstieg
  assert.match(lyria.kaeufe[0].abo.join(' '), /20 % Rabatt/);
  assert.match(lyria.kaeufe[0].abo.join(' '), /von Zürich HB nach Paris/); // der Rabatt gilt nicht bis Barcelona
  const nurLyria = muster('zuerich-barcelona').map((i) => ({ ...i, legs: i.legs.filter((l) => /Lyria/.test(l.displayName)) })).find((i) => i.legs.length);
  const paris = analysieren(nurLyria, { heute: '2026-12-26', reisende: pruefeReisende({ ga: 1 }) });
  assert.equal(paris.kaeufe[0].vergleich[0].name, 'SBB'); // dort gibt es den Rabatt mit Abo
  const genf = v.find((x) => x.zuege[0].zug === 'IC1');
  assert.match(genf.kaeufe[0].von, /Gen/); // Zürich–Genf fährt man mit dem GA
  assert.ok(genf.kaeufe[0].abo.length);
  assert.ok(!genf.kaeufe[0].hinweise.some((h) => /ganze Strecke von Zürich/.test(h))); // gekauft wird nur der Rest
  const k = (nr, frei, preisart = 'dynamisch') => ({ nr, frei, preisart, verkauf: { stufe: 'offen', ab: null } });
  assert.match(kaufplan([k(1, true), k(2, false)]), /^Ticket 1 brauchst du mit dem GA nicht\. Kauf Ticket 2, sobald/);
  assert.match(kaufplan([k(1, true)]), /kein Ticket/);
});

test('Rückfahrt: Eurostar öffnet sich mit beiden Daten, falsche Reihenfolge wird gemeldet', async () => {
  const r = { von: { name: 'Paris Nord', lat: 48.8809, lon: 2.3553 }, nach: { name: 'St Pancras', lat: 51.5305, lon: -0.1260 }, datum: '2027-01-20', zeit: '09:00', personen: 2 };
  assert.match(shoplink('eurostar', { ...r, rueck: '2027-01-27' }).url, /adult=2&.*outbound=2027-01-20&inbound=2027-01-27$/);
  assert.doesNotMatch(shoplink('eurostar', r).url, /inbound/);
  await assert.rejects(sucheMit('basel-london', 'Basel', 'London', { rueckfahrt: { richtung: 'hin', datum: '2027-01-19' } }), Eingabefehler);
  await assert.rejects(sucheMit('basel-london', 'Basel', 'London', { rueckfahrt: { richtung: 'quer', datum: '2027-01-29' } }), Eingabefehler);
});

test('Rückfahrt: Der Hinweis zum Eurostar steht nur bei Reisen von und nach London', async () => {
  const text = (r) => r.verbindungen.flatMap((v) => v.kaeufe).flatMap((k) => k.hinweise).join(' ');
  const rueckfahrt = { richtung: 'hin', datum: '2027-01-27' };
  assert.match(text(await sucheMit('basel-london', 'Basel', 'London', { rueckfahrt })), /Eurostar.*hin und zurück zusammen/);
  assert.doesNotMatch(text(await sucheMit('basel-london', 'Basel', 'London')), /hin und zurück zusammen/);
  assert.doesNotMatch(text(await sucheMit('zuerich-barcelona', 'Zürich', 'Barcelona', { rueckfahrt })), /hin und zurück zusammen/);
});

test('Hin und zurück: Kaufreihenfolge nach Verkaufsbeginn', () => {
  const v = (...ab) => ({ kaeufe: ab.map((d) => ({ frei: false, verkauf: d ? { stufe: 'zu', ab: d } : { stufe: 'offen', ab: null } })) });
  assert.match(rueckplan(v(null), v(null)), /Beide Richtungen/);
  assert.match(rueckplan(v(null), v('2027-02-01', '2027-03-10')), /Rückfahrt ist erst ab etwa 10\.3\.2027/);
  assert.match(rueckplan(v('2027-02-01'), v('2027-03-10')), /Ab etwa 10\.3\.2027 bekommst du Hin- und Rückfahrt/);
  assert.match(rueckplan(v('2027-02-01'), v(null)), /Hinfahrt ist erst/);
});
