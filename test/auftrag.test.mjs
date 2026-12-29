import test from 'node:test';
import assert from 'node:assert/strict';
import { starte, auftragMit, warteAuf, verwirf } from '../src/auftrag.mjs';
import { suche } from '../src/suche.mjs';
import { sucheMitFaehre } from '../src/faehren.mjs';
import './faehren-muster.mjs';
import { staedteZu } from '../src/orte.mjs';

const stadt = (n) => staedteZu(n)[0];
const jetzt = new Date('2026-12-27T10:00:00Z');
const riegel = () => { let auf; const zu = new Promise((r) => { auf = r; }); return { zu, auf }; };

test('Auftrag: Eine lange Suche läuft weiter, die Nachfrage kommt sofort zurück', async () => {
  const { zu, auf } = riegel();
  let laeufe = 0;
  const arbeit = async (schritt) => { laeufe += 1; schritt('Ich prüfe Madrid.'); await zu; return { gut: true }; };
  const a = starte('suche', { n: 1 }, arbeit);
  assert.equal(await warteAuf(a, 5), null);
  assert.equal(a.stand, 'Ich prüfe Madrid.');
  assert.equal(starte('suche', { n: 1 }, arbeit).id, a.id); // die gleiche Suche hängt sich an
  auf();
  assert.deepEqual(await warteAuf(auftragMit(a.id)), { gut: true });
  assert.deepEqual(await warteAuf(starte('suche', { n: 1 }, arbeit)), { gut: true });
  assert.equal(laeufe, 1);
});

test('Auftrag: Ein Fehler kommt an und lässt sich wiederholen', async () => {
  let n = 0;
  const arbeit = async () => { n += 1; if (n === 1) throw new Error('ausgelastet'); return { n }; };
  const a = starte('suche', { n: 2 }, arbeit);
  await assert.rejects(warteAuf(a), /ausgelastet/);
  await assert.rejects(warteAuf(auftragMit(a.id)), /ausgelastet/); // auch wer erst jetzt nachfragt, erfährt es
  assert.deepEqual(await warteAuf(starte('suche', { n: 2 }, arbeit)), { n: 2 });
});

test('Auftrag: Wartet niemand mehr, hört die Suche auf', async () => {
  const { zu, auf } = riegel();
  let weiter = 0;
  const arbeit = async (schritt) => { await zu; schritt(); weiter += 1; return {}; };
  const a = starte('suche', { n: 3 }, arbeit); starte('suche', { n: 3 }, arbeit);
  verwirf(a.id);
  assert.ok(auftragMit(a.id)); // eine zweite Seite wartet noch
  verwirf(a.id);
  assert.equal(auftragMit(a.id), null);
  auf(); await a.ende;
  assert.equal(weiter, 0);
});

// Kleiner Fahrplan: Fahrten je Paar, Zeiten in Weltzeit
const punkt = (o) => ({ name: o.name, lat: o.lat, lon: o.lon, tz: o.tz });
const fahrt = (von, nach, ab, an, mode = 'LONG_DISTANCE') => ({ legs: [{ mode, from: punkt(von), to: punkt(nach), scheduledStartTime: ab, scheduledEndTime: an, startTime: ab, endTime: an, displayName: 'X 1', agencyName: 'Bahn' }] });

test('Übernachtung: Was näher beim Ziel nicht geht, fragt das Tool weiter weg nicht nochmals', async () => {
  const abfragen = []; const schritte = [];
  const hole = async ({ von, nach, zeit, bus, grob }) => {
    if (!grob) return [];
    abfragen.push(`${von.name}>${nach.name}${bus ? ' mit Bus' : ''}`);
    const tag = zeit.toISOString().slice(0, 10);
    if (von.name === 'Bern') return [fahrt(von, nach, `${tag}T07:00:00Z`, `${tag}T18:00:00Z`)];
    return bus ? [fahrt(von, nach, `${tag}T08:00:00Z`, `${tag}T19:00:00Z`, 'COACH')] : [];
  };
  const r = await suche({ von: stadt('Bern'), nach: stadt('Lissabon'), datum: '2027-01-17', zwischenhalt: 'auto' }, { jetzt, hole, teil: async () => [], schritt: (s) => s && schritte.push(s) });
  assert.ok(r.verbindungen.length);
  const nurBahn = abfragen.filter((a) => a.endsWith('>Lissabon'));
  assert.ok(nurBahn.length <= 2, nurBahn.join()); // Barcelona und Madrid, danach gleich mit Bus
  assert.match(schritte[0], /^Ich prüfe eine Nacht in .+, Stadt 1 von \d\.$/);
});

test('Übernachtung unmöglich: Statt nichts kommt die Reise ohne Hotel', async () => {
  const [bern, istanbul] = [stadt('Bern'), stadt('Istanbul')];
  let grobe = 0;
  const hole = async ({ von, nach, grob, bus }) => {
    if (grob) { grobe += 1; return von.name === 'Bern' ? [fahrt(von, nach, '2027-01-17T07:00:00Z', '2027-01-17T19:00:00Z')] : []; }
    return bus ? [fahrt(bern, istanbul, '2027-01-17T09:27:00Z', '2027-01-19T04:13:00Z', 'COACH')] : [];
  };
  const r = await suche({ von: bern, nach: istanbul, datum: '2027-01-17', zwischenhalt: 'auto' }, { jetzt, hole, teil: async () => [], land: () => async () => [] });
  assert.equal(r.ohneHotel, true);
  assert.equal(r.verbindungen.length, 1);
  assert.equal(r.zwischenhalt, undefined);
  assert.ok(grobe <= 10, `${grobe} Abfragen`);
});

test('Fähre: Ein Schiff, das auf halbem Weg endet, ist kein Vorschlag', async () => {
  const [bern, istanbul] = [stadt('Bern'), stadt('Istanbul')];
  const nurZumHafen = async ({ von, nach, zeit }) => (von.name === 'Bern' ? [fahrt(von, nach, zeit.toISOString(), new Date(+zeit + 7 * 3600e3).toISOString())] : []);
  assert.deepEqual(await sucheMitFaehre({ von: bern, nach: istanbul, zeit: new Date('2027-01-17T06:00:00Z'), ankunft: false, fahrt: nurZumHafen }), []);
});

test('Istanbul liegt beim Fernbusbahnhof, nicht beim alten Bahnhof ohne Fernzüge', () => {
  const alle = staedteZu('Istanbul');
  assert.equal(alle.length, 1);
  assert.ok(Math.abs(alle[0].lat - 41.04) < 0.01 && Math.abs(alle[0].lon - 28.895) < 0.01);
});
