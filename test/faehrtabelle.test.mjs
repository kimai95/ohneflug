import test from 'node:test';
import assert from 'node:assert/strict';
import { abfahrtenAm, GRUNDTABELLE, LINIEN, linieMit, nimmTabelle } from '../src/faehren.mjs';
import { maengel, nachfuehrung, stand, verbinde } from '../src/faehrtabelle.mjs';
import { gebietVon } from '../src/land.mjs';
import { datumPlus } from '../src/zeit.mjs';
import { SHOPS } from '../src/regeln.mjs';
import { abstand, auffaellig, buendle, faellig, lies, sommerOffen, sommerSuche, trageNach, zuletzt, NUR_MIT_WERKZEUG } from '../werkzeuge/faehren-pruefung.mjs';
import { ausSeite, fahrplanAus, fehlende } from '../werkzeuge/faehren-corsica.mjs';

const HEUTE = '2027-02-01';
const hafen = (ort, land, lat, lon, tz) => ({ ort, land, lat, lon, tz });
const abfahrt = (mehr = {}) => ({ tage: [1, 3, 5], ab: '22:00', an: '08:00', anTag: 1, von: '2027-01-01', bis: '2027-03-31', ...mehr });
const linie = (id, mehr = {}) => ({ id, reederei: 'Beispiel', buchung: 'https://example.org/', von: hafen('Bari', 'IT', 41.14, 16.86, 'Europe/Rome'), nach: hafen('Durrës', 'AL', 41.31, 19.45, 'Europe/Tirane'),
  abfahrten: [abfahrt()], fusspassagiere: true, quellen: [{ titel: 'Beispiel', url: 'https://example.org/plan' }], bemerkung: '', ...mehr });
const trage = (alt, neu) => trageNach([alt], [{ id: alt.id, ...neu }], HEUTE);

test('Fährtabelle: jede Linie ist vollständig, belegt und plausibel', () => {
  const alle = lies();
  assert.equal(new Set(alle.map((l) => l.id)).size, alle.length);
  assert.ok(LINIEN.length >= 200 && LINIEN.every((l) => l.fusspassagiere !== false), `${LINIEN.length} Linien`);
  for (const l of alle) {
    assert.deepEqual(maengel(l), [], l.id);
    assert.ok(SHOPS[`faehre:${l.reederei}`]?.url.startsWith('https://'), `${l.id} ohne Shop`);
    for (const h of [l.von, l.nach]) assert.ok(gebietVon(h), l.id);
    assert.ok(!/ß/.test(JSON.stringify(l)), `${l.id}: ss statt ß`);
  }
});

test('Auswahl: Auslaufende Fahrpläne zuerst, Hin- und Rückweg zusammen, nie zu viele', () => {
  const zurueck = { von: linie('a').nach, nach: linie('a').von };
  const bald = [abfahrt({ bis: '2027-02-05' })];
  assert.deepEqual([linie('a', { abfahrten: bald }), linie('a'), linie('a', { abfahrten: [] }), linie('a', { fusspassagiere: false }), linie('a', { abfahrten: bald, saisonBis: '2027-01-31' })].map((l) => abstand(l, HEUTE)), [28, 84, 168, 180, 84]);
  const linien = [linie('lang', { reederei: 'Lang', gelesen: '2026-12-27' }), linie('hin', { gelesen: '2027-01-18' }), linie('her', { ...zurueck, abfahrten: bald, gelesen: '2027-01-18' }), linie('frisch', { reederei: 'Frisch', gelesen: '2027-01-28' }), linie('versucht', { reederei: 'Versucht', abfahrten: bald, versucht: '2027-01-30' })];
  assert.deepEqual(faellig(linien, HEUTE).map((l) => l.id), ['hin', 'her', 'lang']);
  assert.deepEqual(faellig(linien, HEUTE, 2).map((l) => l.id), ['hin', 'her']); // die dringendsten zwei
  assert.deepEqual(faellig(linien, HEUTE, 1).map((l) => l.id), ['lang']); // ein Paar wird nie getrennt
});

test('Auswahl: In acht Wochen kommt jede auslaufende Linie dran, in 34 Wochen jede mit Fahrplan, auch wenn sich nie etwas ändert', () => {
  let linien = lies().map(({ gelesen, versucht, ...l }) => l); const dran = new Set();
  const offen = (welche) => welche.filter((l) => l.abfahrten.length && l.fusspassagiere !== false && !dran.has(l.id) && !NUR_MIT_WERKZEUG.has(l.reederei)).map((l) => l.id);
  const bald = linien.filter((l) => abstand(l, '2027-01-04') === 28);
  for (let w = 0; w < 34; w += 1) {
    if (w === 8) assert.deepEqual(offen(bald), []);
    const tag = new Date(Date.UTC(2027, 0, 4 + 7 * w)).toISOString().slice(0, 10); const f = faellig(linien, tag);
    assert.ok(f.length <= 50); for (const l of f) dran.add(l.id);
    linien = trageNach(linien, f.map((l) => ({ id: l.id, stand: 'gleich' })), tag).linien;
  }
  assert.deepEqual(offen(linien), []);
  assert.ok(![...dran].some((id) => /corsicaferries|ichnusa/.test(id))); // die liest das eigene Werkzeug
});

test('Eintragen: gleich, unklar und neu', () => {
  const alt = linie('a', { versucht: '2027-01-20', ausfall: ['2027-01-10', '2027-02-10'] });
  assert.deepEqual(trage(alt, { stand: 'gleich' }).linien[0], { ...linie('a', { ausfall: alt.ausfall }), gelesen: HEUTE });
  const unklar = trage(alt, { stand: 'unklar', grund: 'nur Preise' });
  assert.deepEqual([unklar.linien[0].gelesen, unklar.linien[0].versucht, zuletzt(unklar.linien[0]), unklar.bericht.unklar], [undefined, HEUTE, HEUTE, [{ id: 'a', grund: 'nur Preise' }]]);
  const { linien: [neu], bericht } = trage(alt, { stand: 'neu', abfahrten: [abfahrt({ ab: '23:00', bis: '2027-05-31' })], bemerkung: 'Strasse, nicht Straße', grund: 'Sommerfahrplan' });
  assert.deepEqual([neu.abfahrten[0].ab, neu.gelesen, neu.versucht, neu.ausfall, neu.bemerkung, neu.grund], ['23:00', HEUTE, undefined, ['2027-02-10'], 'Strasse, nicht Strasse', undefined]);
  assert.deepEqual(bericht.neu[0].felder, ['abfahrten', 'ausfall', 'bemerkung']);
  assert.equal('ausfall' in trage(alt, { stand: 'neu', ausfall: [] }).linien[0], false);
});

test('Eintragen: Falsches bleibt draussen, Auffälliges braucht eine Begründung', () => {
  const alt = linie('a');
  const abgelehnt = (neu) => { const r = trage(alt, { stand: 'neu', ...neu }); assert.deepEqual(r.linien, [alt]); return r.bericht.abgelehnt[0].gruende.join(); };
  assert.match(abgelehnt({ abfahrten: [abfahrt({ ab: '7:00' })] }), /unlesbar/);
  assert.match(abgelehnt({ abfahrten: [abfahrt({ anTag: 0 })] }), /dauert -/);
  assert.match(abgelehnt({ quellen: [] }), /Quelle fehlt/);
  assert.match(abgelehnt({ quellen: [{ titel: 'Fremd', url: 'https://fremd.example.com/' }] }), /unbekannte Quelle fremd/);
  assert.match(abgelehnt({ reederei: 'Andere' }), /reederei/);
  assert.match(abgelehnt({ buchung: 'https://fremd.example.com/' }), /buchung/);
  assert.match(abgelehnt({ stand: 'vielleicht' }), /gibt es nicht/);
  assert.match(trageNach([alt], [{ id: 'b', stand: 'gleich' }], HEUTE).bericht.abgelehnt[0].gruende[0], /unbekannt/);
  for (const [neu, grund] of [[{ abfahrten: [] }, /kein Fahrplan mehr/], [{ abfahrten: [abfahrt({ tage: [1] })] }, /1 statt 3 Abfahrten/], [{ abfahrten: [abfahrt({ an: '14:00' })] }, /Minuten/], [{ abfahrten: [abfahrt({ bis: '2027-02-10' })] }, /nur noch bis/], [{ fusspassagiere: false }, /Fusspassagiere/]]) {
    assert.match(abgelehnt(neu), grund);
    assert.equal(trage(alt, { stand: 'neu', ...neu, bestaetigt: 'zwei Quellen' }).bericht.neu.length, 1);
  }
  assert.deepEqual(auffaellig(alt, linie('a', { abfahrten: [abfahrt({ bis: '2027-06-30' })] })), []);
});

// ---------- Im Betrieb nachgeführt ----------

test('Neue Tabelle: Nur Fahrzeiten kommen herein, alles andere bleibt aus dem Programm', () => {
  const grund = [linie('a'), linie('b', { ausfall: ['2027-02-10'] })];
  const neu = structuredClone(grund);
  Object.assign(neu[0], { gelesen: HEUTE, reederei: 'Fremd', buchung: 'https://fremd.example.com/', von: { ...neu[0].von, ort: 'Anderswo' }, skript: 'x' }); neu[0].abfahrten[0].ab = '23:00';
  delete neu[1].ausfall;
  const [a, b] = verbinde(grund, neu.reverse());
  assert.deepEqual([a.abfahrten[0].ab, a.gelesen, a.reederei, a.buchung, a.von.ort, a.skript, b.ausfall], ['23:00', HEUTE, 'Beispiel', 'https://example.org/', 'Bari', undefined, undefined]);
  assert.equal(stand([a, b]), HEUTE);
  const mit = (aendere) => { const n = structuredClone(grund); aendere(n); return () => verbinde(grund, n); };
  assert.throws(mit((n) => { n.pop(); }), /andere Zahl/);
  assert.throws(mit((n) => { n[1].id = 'c'; }), /b fehlt/);
  assert.throws(mit((n) => { n[1].abfahrten[0].an = '99:00'; }), /b: Abfahrt unlesbar/);
  assert.throws(mit((n) => { n[0].quellen[0].url = 'https://fremd.example.com/'; }), /unbekannte Quelle/);
  assert.throws(mit((n) => { n[0].quellen[0].url = 'javascript:alert(1)'; }), /Quelle fehlt/);
  assert.throws(mit((n) => { n[0].bemerkung = 'x'.repeat(800); }), /zu lang/);
  assert.throws(mit((n) => { n[0].gelesen = 'heute'; }), /Lesedatum/);
  for (const nichts of [null, {}, 'x']) assert.throws(() => verbinde(grund, nichts), /andere Zahl/);
});

test('Nachführen: holt alle sechs Stunden, merkt sich den Stand und bleibt bei Fehlern beim alten', async () => {
  const grund = [linie('a', { gelesen: '2027-01-04' })];
  const fassung = (tag, ab) => JSON.stringify([linie('a', { gelesen: tag, abfahrten: [abfahrt({ ab })] })]);
  let zeit = Date.parse('2027-01-11T08:00:00Z'); let antwort = () => new Response(fassung('2027-01-11', '23:00'), { headers: { etag: '"1"' } });
  let gespeichert = null; const genommen = []; const gefragt = [];
  const neu = () => nachfuehrung({ grund, quelle: 'https://example.org/faehren.json', ablage: { lies: () => gespeichert, schreibe: (z) => { gespeichert = z; } }, nimm: (t) => genommen.push(t[0].abfahrten[0].ab), hole: async (url, { headers }) => { gefragt.push(headers['if-none-match']); return antwort(); }, jetzt: () => zeit });
  const n = neu();
  await n.pflege();
  assert.deepEqual([genommen, n.lage(), n.pflege()], [['23:00'], { stand: '2027-01-11', geholt: zeit, fehler: null }, null]);
  // Nach einer Pause startet der Dienst neu und rechnet gleich mit dem gespeicherten Stand
  const m = neu(); assert.deepEqual([genommen.length, m.lage().stand, m.pflege()], [2, '2027-01-11', null]);
  zeit += 6 * 3600e3; antwort = () => new Response(null, { status: 304 });
  await m.pflege(); assert.deepEqual([gefragt, genommen.length, m.lage().geholt], [[undefined, '"1"'], 2, zeit]);
  // Kaputtes, Fremdes und Älteres bleibt draussen, der nächste Versuch folgt nach einer Stunde
  const leise = console.error; console.error = () => {};
  for (const [a, satz] of [[() => new Response('{'), /JSON|property/i], [() => new Response('x', { status: 500 }), /500/], [() => { throw new Error('kein Netz'); }, /kein Netz/], [() => new Response('[]'), /andere Zahl/]]) {
    zeit += 6 * 3600e3; antwort = a; await m.pflege();
    assert.match(m.lage().fehler, satz); assert.equal(m.pflege(), null); assert.equal(genommen.length, 2);
  }
  console.error = leise;
  zeit += 3600e3; antwort = () => new Response(fassung('2026-12-28', '21:00')); await m.pflege();
  assert.deepEqual([genommen.length, m.lage().stand, m.lage().fehler], [2, '2027-01-11', null]);
  assert.equal(nachfuehrung({ grund, quelle: undefined }).pflege(), null); // ohne Quelle fragt niemand
});

test('Neue Tabelle einsetzen wirkt sofort in der Suche', () => {
  const neu = GRUNDTABELLE.map((l) => (l.id === 'bari-durres-adria' ? { ...l, bemerkung: 'neu' } : l.id === 'durres-bari-adria' ? { ...l, fusspassagiere: false } : l));
  nimmTabelle(neu);
  assert.deepEqual([linieMit('bari-durres-adria').bemerkung, linieMit('durres-bari-adria')], ['neu', undefined]);
  nimmTabelle(GRUNDTABELLE);
  assert.ok(linieMit('durres-bari-adria'));
});

const sommerzeit = (mehr = {}) => abfahrt({ tage: [1, 2, 3, 4, 5, 6, 7], von: '2027-06-01', bis: '2027-09-30', ...mehr });
const Q = [{ titel: 'Beispiel, Sommer 2027', url: 'https://example.org/sommer' }];

test('Sommer: Linien ohne belegten Juli kommen auf die Suchliste, die grossen Reedereien zuerst', () => {
  const alle = [linie('a'), linie('b', { reederei: 'Gross' }), linie('c', { reederei: 'Gross', abfahrten: [] }), linie('d', { reederei: 'Fertig', spaeter: [sommerzeit()] }), linie('e', { reederei: 'Ganzjahr', abfahrten: [abfahrt({ bis: '2027-12-31' })] }),
    linie('f', { reederei: 'Auto', fusspassagiere: false }), linie('g', { reederei: 'Gefragt', sommerGesucht: '2027-01-20' }), linie('h', { reederei: 'Lange her', sommerGesucht: '2026-12-20' })];
  assert.deepEqual(sommerSuche(alle, HEUTE).map((x) => [x.reederei, x.linien.length]), [['Gross', 2], ['Beispiel', 1], ['Lange her', 1]]);
  assert.equal(sommerSuche(alle, HEUTE, 1).length, 1);
  const ohneSchiff = linie('i', { abfahrten: [abfahrt({ bis: '2027-06-30' }), abfahrt({ von: '2027-08-01', bis: '2027-08-31' })] });
  assert.equal(sommerOffen(ohneSchiff, HEUTE), false); // belegt, aber Mitte Juli fährt keines
  assert.deepEqual([sommerOffen(alle[4], '2027-07-31'), sommerOffen(alle[4], '2027-08-01')], [false, true]); // ab August zählt der nächste Sommer
});

test('Sommer: Eintragen lässt den heutigen Fahrplan stehen und prüft wie immer', () => {
  const alt = linie('a', { gelesen: '2027-01-11' });
  const { linien: [neu], bericht } = trage(alt, { stand: 'sommer', spaeter: [sommerzeit()], quellen: Q });
  assert.deepEqual([neu.abfahrten, neu.gelesen, neu.sommerGesucht, neu.quellen.length, bericht.sommer[0].id], [alt.abfahrten, '2027-01-11', HEUTE, 2, 'a']);
  assert.deepEqual(maengel(neu), []);
  assert.equal(abstand(neu, HEUTE), abstand(alt, HEUTE)); // der Winter läuft trotzdem ab und ist wieder zu lesen
  for (const [mehr, grund] of [[{ spaeter: [sommerzeit()] }, /Quelle für den Sommerfahrplan/], [{ quellen: Q }, /ohne Abfahrten/], [{ spaeter: 'täglich', quellen: Q }, /ohne Abfahrten/], [{ spaeter: [sommerzeit({ von: '2026-06-01', bis: '2026-09-30' })], quellen: Q }, /ohne Abfahrten/], [{ spaeter: [sommerzeit({ bis: null })], quellen: Q }, /Anfang und Ende/],
    [{ spaeter: [sommerzeit({ an: '16:00' })], quellen: Q }, /später Überfahrt 1080 statt 600/], [{ spaeter: [sommerzeit({ tage: [1] })], quellen: Q }, /später 1 statt 3/],
    [{ spaeter: [sommerzeit()], quellen: Q, abfahrten: [] }, /Feld abfahrten/], [{ spaeter: [sommerzeit()], quellen: [{ titel: 'x', url: 'https://fremd.example/' }] }, /unbekannte Quelle/]]) {
    const r = trage(alt, { stand: 'sommer', ...mehr }); assert.match(r.bericht.abgelehnt[0]?.gruende.join() ?? '', grund); assert.deepEqual(r.linien[0], alt);
  }
  assert.match(trage(linie('a', { abfahrten: [] }), { stand: 'sommer', spaeter: [sommerzeit()], quellen: Q }).bericht.abgelehnt[0].gruende[0], /heutigen Fahrplan/);
  assert.equal('spaeter' in trageNach([neu], [{ id: 'a', stand: 'gleich' }], '2027-10-01').linien[0], false); // vorbei
  assert.deepEqual(trage(neu, { stand: 'neu', abfahrten: [abfahrt({ bis: '2027-04-30' })] }).linien[0].spaeter, neu.spaeter);
});

test('Sommer: nichts gefunden gilt für alle offenen Linien der Reederei', () => {
  const alle = [linie('a'), linie('b', { spaeter: [sommerzeit()] }), linie('c', { reederei: 'Andere' })];
  const { linien, bericht } = trageNach(alle, [{ reederei: 'Beispiel', stand: 'sommer-offen', grund: 'nur Buchungsmaske' }, { reederei: 'Unbekannt', stand: 'sommer-offen' }], HEUTE);
  assert.deepEqual(linien.map((l) => l.sommerGesucht), [HEUTE, undefined, undefined]);
  assert.deepEqual([bericht.sommerOffen.length, bericht.abgelehnt[0].gruende[0]], [1, 'unbekannte Reederei']);
  assert.deepEqual(sommerSuche(linien, HEUTE).map((x) => x.reederei), ['Andere']);
});

test('Betrieb: Der Dienst übernimmt den Sommerfahrplan', () => {
  const grund = [linie('a'), linie('b')];
  assert.deepEqual(verbinde(grund, [{ ...grund[0], spaeter: [sommerzeit()], sommerGesucht: HEUTE }, grund[1]])[0], { ...grund[0], spaeter: [sommerzeit()] });
  assert.throws(() => verbinde(grund, [{ ...grund[0], spaeter: [sommerzeit({ von: null })] }, grund[1]]), /Anfang und Ende/);
});

test('Einzelne Abfahrten: gebündelt ergeben sie an jedem Tag genau die gleiche Liste', () => {
  const fahrten = [];
  for (let n = 0; n < 200; n += 1) { // unregelmässig, aber immer gleich: täglich abends, manche Tage zusätzlich oder anders
    const tag = datumPlus('2027-03-01', n);
    if (n % 17) fahrten.push({ tag, ab: n > 90 && n % 7 === 4 ? '21:30' : '20:00', an: '07:00', anTag: 1 });
    if (n % 3 === 0) fahrten.push({ tag, ab: '08:00', an: '14:00', anTag: 0 });
  }
  const zeilen = buendle(fahrten);
  for (let n = -7; n < 210; n += 1) {
    const tag = datumPlus('2027-03-01', n);
    const soll = fahrten.filter((f) => f.tag === tag).map((f) => f.ab).sort();
    assert.deepEqual(abfahrtenAm({ abfahrten: [...zeilen, { tage: [], ab: '00:00', an: '00:00', anTag: 0, von: '2027-01-01', bis: '2027-12-31' }] }, tag).map((a) => a.ab).sort(), soll, tag);
  }
  assert.deepEqual(buendle(['2027-07-12', '2027-07-13', '2027-07-19', '2027-07-20', '2027-07-21'].map((tag) => ({ tag, ab: '09:00', an: '10:00', anTag: 0 }))),
    [{ tage: [1, 2], ab: '09:00', an: '10:00', anTag: 0, von: '2027-07-12', bis: '2027-07-20' }, { tage: [3], ab: '09:00', an: '10:00', anTag: 0, von: '2027-07-21', bis: '2027-07-21' }]);
});

test('Corsica Ferries: Die Liste der Reederei wird ohne Abschreiben übernommen', () => {
  const zeile = (tag, von, nach, firma = 'CORSICA FERRIES') => `<tr>\n<td><time datetime="${tag}T20:00">x</time></td>\n<td>${von}</td>\n<td><time datetime="${datumPlus(tag, 1)}T07:00">x</time></td>\n<td>${nach}</td>\n<td><em>${firma}</em></td>\n<td></td></tr>`;
  const html = Array.from({ length: 300 }, (_, n) => zeile(datumPlus('2027-01-01', n), 'Nice', 'Bastia') + zeile(datumPlus('2027-01-01', n), 'Toulon', 'Alcudia') + zeile(datumPlus('2027-01-01', n), 'Bastia', 'Nice', 'ICHNUSA LINES')).join('');
  const ort = (l, von, nach) => ({ ...l, reederei: 'Corsica Ferries', von: { ...l.von, ort: von }, nach: { ...l.nach, ort: nach } });
  const [hin, zurueck, ...rest] = ausSeite(html, [ort(linie('a'), 'Nizza', 'Bastia'), ort(linie('b'), 'Bastia', 'Nizza'), linie('c')], '2027-01-10');
  assert.deepEqual([hin.stand, hin.abfahrten.length, hin.abfahrten[0].von, hin.abfahrten[0].bis, hin.abfahrten[0].tage.length], ['neu', 1, '2027-01-10', '2027-10-27', 7]);
  assert.deepEqual([zurueck.stand, rest.length], ['unklar', 0]);
  assert.throws(() => ausSeite('<p>Umgebaut</p>', [], '2027-01-10'), /von Hand lesen/);
  assert.deepEqual(fehlende(html, [ort(linie('a'), 'Nizza', 'Bastia')], '2027-01-10').map((f) => [f.strecke, f.zahl]), [['CORSICA FERRIES|Toulon|Alcudia', 291], ['ICHNUSA LINES|Bastia|Nice', 291]]);
  // Hört das Schiff vor dem Ende des Fahrplans auf, ist die Saison vorbei. Fährt es bis zum Schluss, gilt danach das Muster
  const fahrten = Array.from({ length: 200 }, (_, n) => ({ tag: datumPlus('2027-03-01', n), ab: '09:00', an: '14:00', anTag: 0 }));
  assert.deepEqual([fahrplanAus(fahrten, '2027-11-08').saisonBis, fahrplanAus(fahrten, '2027-09-18').saisonBis, fahrplanAus(fahrten.slice(-2), '2027-09-18').saisonBis], ['2027-09-16', null, '2027-09-16']);
});
