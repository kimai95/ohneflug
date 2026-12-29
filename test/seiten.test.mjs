import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const web = new URL('../web/', import.meta.url);
const lies = (datei) => fs.readFileSync(new URL(datei, web), 'utf8');
const seiten = fs.readdirSync(web).filter((d) => d.endsWith('.html'));
// Diese Adressen beantwortet der Dienst selbst
const DIENST = new Set(['/', '/betreiber']);

test('Seiten: jeder eigene Link und jede Sprungmarke führt an ein Ziel', () => {
  for (const seite of seiten) {
    for (const [, ziel] of lies(seite).matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^(https?:|data:|mailto:)/.test(ziel)) continue;
      const [weg, marke] = ziel.split('#');
      const name = weg.replace(/^\//, '').replace(/\?.*/, '');
      const datei = !weg ? seite : DIENST.has(weg) ? null : fs.existsSync(new URL(name, web)) ? name : `${name}.html`;
      if (!datei) continue;
      assert.ok(fs.existsSync(new URL(datei, web)), `${seite}: ${ziel}`);
      if (marke) assert.match(lies(datei), new RegExp(`id="${marke}"`), `${seite}: ${ziel}`);
    }
  }
});

test('Seiten: der eigene Rechner liefert jede Seite und jedes Skript', () => {
  const server = fs.readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  for (const datei of fs.readdirSync(web)) {
    if (/^anmelden\./.test(datei) || datei === 'robots.txt') continue; // gibt es nur online
    assert.ok(server.includes(`'${datei}'`), datei);
  }
});
