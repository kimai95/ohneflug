import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lies } from '../werkzeuge/faehren-pruefung.mjs';
import { alsText, pruefeLieferung } from '../werkzeuge/faehren-annehmen.mjs';

const DATEI = 'daten/faehren-aenderungen.json';
const TAG = '2099-01-05';
const linien = lies();
const pruefe = (aenderungen, dateien = [DATEI]) => pruefeLieferung(dateien, typeof aenderungen === 'string' ? aenderungen : JSON.stringify(aenderungen), linien, TAG);

test('Lieferung: Nur eine kleine, saubere Liste kommt durch', () => {
  const { neu, bericht } = pruefe([{ id: linien[0].id, stand: 'gleich' }, { id: linien[1].id, stand: 'unklar', grund: 'nur @Preise\u0007' }]);
  assert.deepEqual([neu[0].gelesen, neu[1].versucht, neu[2]], [TAG, TAG, linien[2]]);
  assert.equal(alsText(bericht), `unklar: ${linien[1].id}: nur (at)Preise \ngleich: ${linien[0].id}`);
  const spaet = pruefe([{ reederei: linien[0].reederei, stand: 'sommer-offen', grund: 'nur Maske' }, { id: linien[0].id, stand: 'gleich' }]);
  assert.match(alsText(spaet.bericht), /^Sommerfahrplan noch nicht gefunden: .*: nur Maske\ngleich: /);
  assert.throws(() => pruefe([{ stand: 'sommer-offen' }]), /keine Liste/);
  const gleich = (n) => linien.slice(0, n).map((l) => ({ id: l.id, stand: 'gleich' }));
  for (const [a, grund, dateien] of [
    [gleich(1), /andere Dateien/, [DATEI, 'src/dienst.mjs']], [gleich(1), /andere Dateien: keine/, []], [gleich(51), /51 Linien/], ['{', /JSON|property/], [[], /keine Liste/], [{}, /keine Liste/], [[null], /keine Liste/],
    [[...gleich(1), ...gleich(1)], /doppelt/], [[...gleich(1), { id: 'gibt-es-nicht', stand: 'gleich' }], /1 von 2 Linien/], [' '.repeat(500001), /zu gross/],
    [linien.filter((l) => l.abfahrten.length).slice(0, 13).map((l) => ({ id: l.id, stand: 'neu', abfahrten: [], bestaetigt: 'eingestellt' })), /13 auffällige/],
  ]) assert.throws(() => pruefe(a, dateien), grund);
});

test('Ablauf mit echten Zweigen: übernehmen, zurückweisen, Alarm bei Stille', { skip: process.env.OHNE_ABLAUF === 'ja' }, () => {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'faehren-')); const [fern, hier, lauf] = ['fern', 'hier', 'lauf'].map((n) => path.join(ordner, n));
  const env = { ...process.env, HEUTE: '2027-01-04', OHNE_ABLAUF: 'ja', GITHUB_STEP_SUMMARY: '', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.org', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.org' };
  for (const k of Object.keys(env)) if (k.startsWith('NODE_TEST')) delete env[k];
  const git = (wo, ...a) => execFileSync('git', a, { cwd: wo, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    fs.cpSync(fileURLToPath(new URL('..', import.meta.url)), hier, { recursive: true, filter: (q) => !/\/(\.git|\.wrangler|node_modules)(\/|$)/.test(q) });
    fs.copyFileSync(path.join(hier, 'test/muster-faehren.json'), path.join(hier, 'daten/faehren.json')); // fester Stand vom Dezember 2026, die echte Tabelle wird jede Woche jünger
    // Ein kleiner Prüfsatz genügt hier, alle Tests laufen schon rundherum
    fs.writeFileSync(path.join(hier, 'package.json'), JSON.stringify({ type: 'module', scripts: { test: 'node -e "if(require(\'fs\').existsSync(\'rot\'))process.exit(1)"' } }));
    git(ordner, 'init', '-q', '--bare', '-b', 'main', fern); git(hier, 'init', '-q', '-b', 'main'); git(hier, 'add', '-A'); git(hier, 'commit', '-qm', 'Anfang'); git(hier, 'remote', 'add', 'origin', fern); git(hier, 'push', '-q', 'origin', 'main');
    let uhr = Date.parse('2027-01-04T08:00:00Z') / 1000; // jede Lieferung eine Minute jünger, auch wenn der Rechner schnell ist
    const liefere = (zweig, dateien) => { uhr += 60; env.GIT_COMMITTER_DATE = `${uhr} +0000`; git(hier, 'fetch', '-q'); git(hier, 'checkout', '-qB', zweig, 'origin/main'); for (const [d, t] of Object.entries(dateien)) fs.writeFileSync(path.join(hier, d), t); git(hier, 'add', '-A'); git(hier, 'commit', '-qm', 'Lieferung'); git(hier, 'push', '-qf', 'origin', zweig); };
    const nimmAn = (tag, ...dazu) => { fs.rmSync(lauf, { recursive: true, force: true }); git(ordner, 'clone', '-q', fern, lauf); const r = spawnSync(process.execPath, ['werkzeuge/faehren-annehmen.mjs', ...dazu], { cwd: lauf, env: { ...env, HEUTE: tag }, encoding: 'utf8' }); return [r.status, r.stdout]; };
    const zweige = () => git(fern, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n');
    const gut = JSON.stringify([{ id: linien[0].id, stand: 'gleich' }]);

    liefere('claude/fahrplan-alt', { [DATEI]: '[]' }); liefere('claude/fahrplan-woche', { [DATEI]: gut });
    let [ende, text] = nimmAn('2027-01-04');
    assert.equal(ende, 0, text); assert.match(text, /0 neu, 1 gleich/); assert.deepEqual(zweige(), ['main']);
    assert.match(git(fern, 'log', '-1', '--format=%s', 'main'), /^Fähren nachgeführt am 04\.01\.2027/);
    assert.equal(git(fern, 'diff', '--name-only', 'main~1', 'main'), 'daten/faehren.json');
    const stand = git(fern, 'rev-parse', 'main');

    liefere('claude/fahrplan-woche', { [DATEI]: gut, 'src/dienst.mjs': '// ausgetauscht' });
    [ende, text] = nimmAn('2027-01-11');
    assert.equal(ende, 1); assert.match(text, /Nichts übernommen.*andere Dateien/); assert.deepEqual(zweige(), ['gestoppt/2027-01-11', 'main']); assert.equal(git(fern, 'rev-parse', 'main'), stand);

    assert.deepEqual(nimmAn('2027-01-12', '--wache')[0], 0);
    [ende, text] = nimmAn('2027-01-19', '--wache'); assert.equal(ende, 1); assert.match(text, /Seit 15 Tagen/);
    assert.equal(nimmAn('2027-01-19')[0], 0);

    // Fällt ein Test durch, bleibt main stehen
    git(hier, 'checkout', '-q', 'main'); git(hier, 'reset', '-q', '--hard', 'origin/main'); fs.writeFileSync(path.join(hier, 'rot'), ''); git(hier, 'add', '-A'); git(hier, 'commit', '-qm', 'rot'); git(hier, 'push', '-q', 'origin', 'main');
    const rot = git(fern, 'rev-parse', 'main'); liefere('claude/fahrplan-woche', { [DATEI]: gut });
    assert.equal(nimmAn('2027-01-25')[0], 1); assert.equal(git(fern, 'rev-parse', 'main'), rot); assert.ok(zweige().includes('gestoppt/2027-01-25'));
  } finally { fs.rmSync(ordner, { recursive: true, force: true }); }
});
