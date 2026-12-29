// Über einen Ort reisen und dort auf Wunsch einen Unterbruch machen
import test from 'node:test';
import assert from 'node:assert/strict';
import { suche, Eingabefehler } from '../src/suche.mjs';
import { staedteZu } from '../src/orte.mjs';
import { ortszeit, ortszeitNachUtc } from '../src/zeit.mjs';
import { distanzKm } from '../src/land.mjs';
import { reisetag } from '../src/unterwegs.mjs';
import { ankunftstag } from '../src/via.mjs';

const stadt = (n) => staedteZu(n)[0];
const [ZH, FI, RO] = ['Zürich', 'Florenz', 'Rom'].map(stadt);
const JETZT = new Date('2026-12-26T10:00:00Z');
const CET = 'Europe/Rome';
const utc = (tag, zeit) => ortszeitNachUtc(tag, zeit, CET);
/** Ein Muster-Fahrplan: zwischen zwei Orten fährt alle zwei Stunden von 7 bis 19 Uhr ein Zug, 100 km in der Stunde. */
const fahrplan = ({ durch = false, fragen = [] } = {}) => async ({ von, nach, zeit, ankunft }) => {
  const heute = ortszeit(zeit.toISOString(), CET).datum;
  fragen.push(`${von.name ?? '?'}>${nach.name ?? '?'} ${heute} ${ortszeit(zeit.toISOString(), CET).zeit}${ankunft ? ' an' : ''}`);
  const ort = (o) => ({ name: `${o.name} Centrale`, lat: o.lat, lon: o.lon, tz: o.tz ?? CET });
  const dauer = Math.round(distanzKm(von, nach) * 0.6) * 60e3;
  const alle = [7, 9, 11, 13, 15, 17, 19].map((h) => {
    // durch: Der Zug nach Rom kommt aus Zürich und hält in Florenz nur kurz
    const ab = durch && von.name === FI.name ? +utc(heute, `${String(h).padStart(2, '0')}:00`) + Math.round(distanzKm(ZH, FI) * 0.6) * 60e3 + 3 * 60e3 : +utc(heute, `${String(h).padStart(2, '0')}:00`);
    return { legs: [{ mode: 'HIGHSPEED_RAIL', displayName: `FR ${9000 + h}`, tripId: durch ? `t${h}` : `${von.name}${h}`, agencyName: 'TRENITALIA', from: ort(von), to: ort(nach), startTime: new Date(ab).toISOString(), endTime: new Date(ab + dauer).toISOString() }] };
  });
  return alle.filter((i) => (ankunft ? Date.parse(i.legs[0].endTime) <= +zeit : Date.parse(i.legs[0].startTime) >= +zeit));
};
const mit = (via, frage = {}, plan = fahrplan()) => suche({ von: ZH, nach: RO, datum: '2027-01-13', via: { ort: FI, ...via }, ...frage }, { jetzt: JETZT, hole: plan, teil: async () => [] });

test('Via ohne Unterbruch: umsteigen am Via-Ort, ein Ticket mit Hinweis', async () => {
  const r = await mit({});
  assert.ok(r.verbindungen.length);
  assert.deepEqual([r.via.name, r.via.stunden, r.via.naechte, r.via.fehlt], ['Florenz', 0, 0, undefined]);
  for (const v of r.verbindungen) {
    assert.equal(v.zuege.length, 2);
    assert.match(v.zuege[0].an.ort, /Florenz/);
    assert.equal(v.uebernachtung, undefined);
    assert.equal(v.umstiege[0].stufe === 'halt' || v.umstiege[0].stufe === 'hotel', false);
  }
  const eins = r.verbindungen.find((v) => v.kaeufe.length === 1);
  assert.match(eins.kaeufe[0].hinweise[0], /«über Florenz»/);
});

test('Via im gleichen Zug: sitzen bleiben ist kein Umstieg', async () => {
  const r = await mit({}, {}, fahrplan({ durch: true }));
  const direkt = r.verbindungen.find((v) => v.zuege.length === 1);
  assert.ok(direkt, r.verbindungen.map((v) => v.schluessel).join());
  assert.match(direkt.zuege[0].ab.ort, /Zürich/);
  assert.match(direkt.zuege[0].an.ort, /Rom/);
  assert.equal(direkt.zuege[0].weg.length, 3); // Florenz liegt auf der Karte am Weg
});

test('Unterbruch von vier Stunden: genug Zeit, eigenes Ticket danach', async () => {
  const r = await mit({ stunden: 4 });
  for (const v of r.verbindungen) {
    const [u] = v.umstiege;
    assert.equal(u.stufe, 'halt');
    assert.ok(u.minuten >= 240 && u.minuten < 480, `${u.minuten} Minuten`);
    assert.match(u.text, /^Ankunft um \d\d:\d\d, weiter um \d\d:\d\d\.$/);
    assert.equal(v.kaeufe.length, 2);
    assert.equal(v.unterbruch.stadt, 'Florenz');
    assert.equal(v.warnung, false);
  }
  assert.ok(r.verbindungen[0].etiketten.includes('Empfohlen'));
  assert.ok(r.verbindungen.every((v) => !v.etiketten.includes('Schnellste'))); // alle fahren gleich lang
});

test('Zwei Nächte: weiter am übernächsten Tag ab der gewünschten Zeit', async () => {
  const fragen = [];
  const r = await mit({ naechte: 2, ab: '10:30' }, {}, fahrplan({ fragen }));
  assert.deepEqual(fragen.map((f) => f.split(' ').slice(1).join(' ')), ['2027-01-13 07:00', '2027-01-15 10:30']);
  assert.ok(r.verbindungen.length > 1 && r.verbindungen.length <= 4);
  assert.deepEqual([r.verbindungen[0].zuege[0].ab.zeit, r.verbindungen[0].zuege[1].ab.zeit], ['07:00', '11:00']); // die Zeit in Florenz kostet nichts, darum zuerst, was zum Wunsch passt
  assert.ok(new Set(r.verbindungen.map((v) => v.zuege[0].ab.zeit)).size > 1 && new Set(r.verbindungen.map((v) => v.zuege[1].ab.zeit)).size > 1);
  for (const v of r.verbindungen) {
    assert.deepEqual([v.ab.datum, v.an.datum, v.umstiege[0].stufe], ['2027-01-13', '2027-01-15', 'hotel']);
    assert.ok(v.zuege[1].ab.zeit >= '10:30');
    assert.deepEqual([v.uebernachtung.stadt, v.uebernachtung.naechte, v.uebernachtung.tage.length], ['Florenz', 2, 2]);
    assert.match(v.umstiege[0].text, /weiter am 15\.1\.2027 um/);
    assert.deepEqual(v.kaeufe.map((k) => k.datum), ['2027-01-13', '2027-01-15']);
  }
});

test('Ankunft bis: vom Ziel her gerechnet, die Nächte liegen davor', async () => {
  const r = await mit({ naechte: 3 }, { datum: '2027-01-20', zeit: '18:00', ankunft: true });
  for (const v of r.verbindungen) assert.deepEqual([v.ab.datum, v.an.datum, v.an.zeit <= '18:00'], ['2027-01-17', '2027-01-20', true]);
  const kurz = await mit({ stunden: 3 }, { datum: '2027-01-20', zeit: '20:00', ankunft: true });
  for (const v of kurz.verbindungen) assert.ok(v.umstiege[0].minuten >= 180 && v.an.zeit <= '20:00');
  assert.ok(kurz.verbindungen.length);
  await assert.rejects(mit({ naechte: 3 }, { datum: '2026-12-28', zeit: '18:00', ankunft: true }), /reicht es nicht für 3 Nächte in Florenz/);
});

test('Am Abend fährt nichts mehr: weiter am nächsten Morgen', async () => {
  const r = await mit({ stunden: 6 }, { zeit: '15:00' });
  assert.ok(r.verbindungen.length);
  for (const v of r.verbindungen) assert.match(v.umstiege[0].text, /Dazwischen liegt eine Nacht/);
});

test('Filter zählen die ganze Reise, der Unterbruch ist kein Umstieg', async () => {
  assert.ok((await mit({ stunden: 2 }, { filter: { umstiege: 0 } })).verbindungen.length);
  assert.equal((await mit({}, { filter: { umstiege: 0 } })).verbindungen.length, 0);
});

test('Weit voraus: beide Teile stammen vom gleichen Wochentag, die Daten stimmen', async () => {
  const r = await mit({ naechte: 1 }, { datum: '2027-08-10' });
  assert.ok(r.verbindungen.length);
  assert.deepEqual([r.verbindungen[0].ab.datum, r.verbindungen[0].an.datum], ['2027-08-10', '2027-08-11']);
  assert.equal(r.verbindungen[0].ab.zeit, '07:00'); // auch im Sommer die gleiche Ortszeit
  assert.equal(new Date(r.geschaetzt).getUTCDay(), new Date('2027-08-10').getUTCDay());
  assert.equal(r.schaetzung.fern, true);
});

test('Geht ein Teil nicht, sagt das Tool welcher', async () => {
  const nur = (a) => async (f) => (f.von.name === a ? fahrplan()(f) : []);
  const plan = (a) => suche({ von: ZH, nach: RO, datum: '2027-01-13', via: { ort: FI } }, { jetzt: JETZT, hole: nur(a), teil: async () => [], land: () => async () => [] });
  assert.deepEqual((await plan('Zürich')).via.strecke, ['Florenz', 'Rom']);
  const r = await plan('Florenz');
  assert.deepEqual([r.via.fehlt, r.via.strecke, r.verbindungen], ['hin', ['Zürich', 'Florenz'], []]);
});

test('Falsche Angaben werden abgelehnt', async () => {
  for (const via of [{ naechte: 15 }, { stunden: 13 }, { stunden: 2, naechte: 1 }, { naechte: 1.5 }, { naechte: 1, ab: '25:00' }, { ort: ZH }, { ort: null }]) await assert.rejects(mit(via), Eingabefehler, JSON.stringify(via));
});

test('Reisetag: der Unterbruch zählt als Pause, nicht als knapper Umstieg', async () => {
  const r = await mit({ naechte: 1 });
  const [v] = r.verbindungen;
  assert.equal(ankunftstag({ an: { datum: '2027-01-14', zeit: '01:20' } }), '2027-01-13');
  const tag = await reisetag({ id: 'x', gemerktAm: '2026-12-26', frage: { von: ZH, nach: RO, datum: '2027-01-13', reisende: { ohne: 1 } }, verbindung: v }, { jetzt: new Date('2027-01-10T08:00:00Z') }).catch((e) => e);
  assert.ok(!(tag instanceof TypeError), String(tag?.stack));
});

test('Fährt nur am Morgen etwas: lieber früher weiter, sonst die wirkliche Zahl der Nächte', async () => {
  const nurUm = (stunde, tage) => async (f) => {
    if (f.von.name !== 'Florenz') return fahrplan()(f);
    const tag = ortszeit(f.zeit.toISOString(), CET).datum;
    return ['2027-01-14', '2027-01-15', '2027-01-16', '2027-01-17'].filter((d) => d >= tag && tage.includes(d)).map((d) => ({ legs: [{ mode: 'HIGHSPEED_RAIL', displayName: 'FR 1', agencyName: 'TRENITALIA', from: { ...FI, name: 'Firenze' }, to: { ...RO, name: 'Roma' }, startTime: utc(d, stunde).toISOString(), endTime: new Date(+utc(d, stunde) + 5400e3).toISOString() }] }))
      .filter((i) => Date.parse(i.legs[0].startTime) >= +f.zeit);
  };
  const [frueh] = (await mit({ naechte: 2 }, {}, nurUm('07:25', ['2027-01-14', '2027-01-15', '2027-01-16', '2027-01-17']))).verbindungen;
  assert.deepEqual([frueh.an.datum, frueh.uebernachtung.naechte], ['2027-01-15', 2]);
  assert.match(frueh.umstiege[0].text, /weiter am 15\.1\.2027 um 07:25\. Später fährt an diesem Tag nichts mehr\./);
  const [lang] = (await mit({ naechte: 2 }, {}, nurUm('07:25', ['2027-01-17']))).verbindungen;
  assert.deepEqual([lang.an.datum, lang.uebernachtung.naechte], ['2027-01-17', 4]);
  assert.match(lang.umstiege[0].text, /Vorher fährt nichts, darum 2 Nächte länger als gewünscht\./);
});

test('Fehlt das letzte Stück bis zum Via-Ort, zählt es bei den Nächten mit', () => {
  const v = (minuten) => ({ an: { datum: '2027-01-14', zeit: '22:00' }, offen: { wo: 'Ziel', minuten } });
  assert.equal(ankunftstag(v(60), 'Europe/Athens'), '2027-01-14');
  assert.equal(ankunftstag(v(15 * 60), 'Europe/Athens'), '2027-01-15');
});
