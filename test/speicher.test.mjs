import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'zugsuche-'));
let anfragen = 0;
let status = 200;
const dienst = http.createServer((_, res) => { anfragen += 1; res.statusCode = status; res.end(JSON.stringify({ itineraries: [{ nr: anfragen }] })); });
await new Promise((r) => { dienst.listen(0, '127.0.0.1', r); });
process.env.ZUGSUCHE_API = `http://127.0.0.1:${dienst.address().port}`;
const { plan, Fahrplanfehler } = await import('../src/fahrplan.mjs');
const { lies, schreibe, nimmSpeicher, HALTBAR_MS } = await import('../src/speicher.mjs');
const { speicherAufPlatte } = await import('../src/platte.mjs');
nimmSpeicher(speicherAufPlatte(ordner));
test.after(() => { dienst.close(); fs.rmSync(ordner, { recursive: true }); });

test('Speicher: gleiche Abfrage geht nur einmal zum Dienst, auch nach einem Neustart', async () => {
  assert.deepEqual(await plan({ time: 'a' }), [{ nr: 1 }]);
  assert.deepEqual(await plan({ time: 'a' }), [{ nr: 1 }]);
  assert.deepEqual(await (await import('../src/fahrplan.mjs?neustart')).plan({ time: 'a' }), [{ nr: 1 }]); // leerer Arbeitsspeicher
  assert.equal(anfragen, 1);
  assert.deepEqual(await plan({ time: 'b' }), [{ nr: 2 }]);
});

test('Speicher: Fehler werden nicht gespeichert, Abgelaufenes und Beschädigtes nicht gezeigt', async () => {
  status = 500;
  await assert.rejects(plan({ time: 'c' }), Fahrplanfehler);
  status = 200;
  assert.equal((await plan({ time: 'c' })).length, 1);

  schreibe('alt', { a: 1 });
  assert.deepEqual(lies('alt'), { a: 1 });
  const alle = () => fs.readdirSync(ordner);
  const f = path.join(ordner, alle().map((n) => ({ n, t: fs.statSync(path.join(ordner, n)).mtimeMs })).sort((x, y) => y.t - x.t)[0].n);
  const frueher = new Date(Date.now() - HALTBAR_MS - 1000);
  for (const n of alle()) fs.utimesSync(path.join(ordner, n), frueher, frueher);
  assert.equal(lies('alt'), null);
  schreibe('neu', { b: 2 });
  assert.equal(alle().length, 1); // Abgelaufenes ist weg
  assert.equal(fs.existsSync(f), false);
  fs.writeFileSync(path.join(ordner, alle()[0]), 'kaputt');
  assert.equal(lies('neu'), null);
});
