// Nimmt die Lieferung des Wochenlaufs an. Läuft auf GitHub (.github/workflows/faehren.yml), immer mit dem Programm aus main.
// Eine Lieferung ist ein Zweig claude/fahrplan-… mit genau einer Datei: daten/faehren-aenderungen.json, siehe FAEHREN.md.
// Stimmt etwas nicht, bleibt main, wie es ist, der Zweig wandert nach gestoppt/…, und das Programm endet mit einem Fehler. Dann schickt GitHub eine Mail.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { stand } from '../src/faehrtabelle.mjs';
import { tageZwischen } from '../src/zeit.mjs';
import { lies, schreibe, trageNach } from './faehren-pruefung.mjs';

const DATEI = 'daten/faehren-aenderungen.json';
const HOECHSTENS = { linien: 40, auffaellig: 12, zeichen: 500000, tageOhne: 9 };
const VORNE = 'refs/remotes/origin/claude/fahrplan-';
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 2e7 }).trim();
const heute = process.env.HEUTE || new Date().toISOString().slice(0, 10);

/** Liest und prüft eine Lieferung. Wirft einen Fehler mit dem Grund, wenn sie nicht in Ordnung ist. */
export function pruefeLieferung(dateien, text, linien, tag) {
  if (dateien.join() !== DATEI) throw new Error(`Die Lieferung ändert andere Dateien: ${dateien.join(', ') || 'keine'}`);
  if (text.length > HOECHSTENS.zeichen) throw new Error('Die Lieferung ist zu gross');
  const aenderungen = JSON.parse(text);
  if (!Array.isArray(aenderungen) || !aenderungen.length || aenderungen.some((a) => typeof a?.id !== 'string')) throw new Error('Die Lieferung ist keine Liste von Linien');
  if (aenderungen.length > HOECHSTENS.linien) throw new Error(`${aenderungen.length} Linien, höchstens ${HOECHSTENS.linien} sind erlaubt`);
  if (new Set(aenderungen.map((a) => a.id)).size !== aenderungen.length) throw new Error('Eine Linie kommt doppelt vor');
  const { linien: neu, bericht } = trageNach(linien, aenderungen, tag);
  if (bericht.abgelehnt.length > aenderungen.length / 3) throw new Error(`${bericht.abgelehnt.length} von ${aenderungen.length} Linien bestehen die Prüfung nicht: ${bericht.abgelehnt.slice(0, 3).map((a) => `${a.id} (${a.gruende[0]})`).join(', ')}`);
  const auffaellig = bericht.neu.filter((n) => n.fragen.length);
  if (auffaellig.length > HOECHSTENS.auffaellig) throw new Error(`${auffaellig.length} auffällige Änderungen auf einmal`);
  return { neu, bericht };
}

export function alsText({ neu, gleich, unklar, abgelehnt }) {
  return [
    ...neu.map((n) => `neu: ${n.id} (${n.felder.join(', ') || 'nur das Datum'})${n.fragen.length ? `, auffällig: ${n.fragen.join('; ')}, begründet mit: ${n.bestaetigt}` : ''}`),
    ...abgelehnt.map((a) => `abgelehnt: ${a.id}: ${a.gruende.join('; ')}`),
    ...unklar.map((u) => `unklar: ${u.id}: ${u.grund}`),
    ...(gleich.length ? [`gleich: ${gleich.map((g) => g.id).join(', ')}`] : []),
  ].join('\n').replace(/[^\P{C}\n]/gu, ' ').replaceAll('@', '(at)'); // keine Steuerzeichen, und GitHub soll niemanden benachrichtigen
}

const melde = (text) => { console.log(text); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n`); };

function los() {
  const zweige = git('for-each-ref', '--sort=-committerdate', '--format=%(refname)', `${VORNE}*`).split('\n').filter(Boolean);
  if (!zweige.length) {
    const alter = tageZwischen(stand(lies()), heute);
    if (process.argv.includes('--wache') && alter > HOECHSTENS.tageOhne) throw new Error(`Seit ${alter} Tagen ist keine Fährlinie mehr gelesen worden. Läuft der Wochenlauf noch? https://claude.ai/code/routines`);
    return melde(`Keine Lieferung. Zuletzt gelesen vor ${alter} Tagen.`);
  }
  const [zweig, ...aeltere] = zweige;
  const kurz = (z) => z.replace('refs/remotes/origin/', '');
  const weg = (z) => git('push', 'origin', '--delete', kurz(z));
  for (const z of aeltere) weg(z);
  try {
    const { neu, bericht } = pruefeLieferung(git('diff', '--name-only', '--no-renames', `HEAD...${zweig}`).split('\n').filter(Boolean), git('show', `${zweig}:${DATEI}`), lies(), heute);
    schreibe(neu);
    execFileSync('npm', ['test'], { stdio: 'inherit' });
    const zahl = `${bericht.neu.length} neu, ${bericht.gleich.length} gleich, ${bericht.unklar.length} unklar, ${bericht.abgelehnt.length} abgelehnt`;
    git('add', 'daten/faehren.json');
    git('commit', '-m', `Fähren nachgeführt am ${heute.split('-').reverse().join('.')}: ${zahl}`, '-m', alsText(bericht));
    git('push', 'origin', 'HEAD:main');
    weg(zweig);
    melde(`Fährzeiten übernommen: ${zahl}\n\n${alsText(bericht)}`);
  } catch (e) {
    git('push', '--force', 'origin', `${zweig}:refs/heads/gestoppt/${heute}`);
    weg(zweig);
    throw e;
  }
}

if (import.meta.main ?? process.argv[1]?.endsWith('faehren-annehmen.mjs')) {
  try { los(); } catch (e) { melde(`**Nichts übernommen.** ${e.message}`); process.exitCode = 1; }
}
