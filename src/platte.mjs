// Ablage auf der Platte, für den Betrieb auf dem eigenen Rechner.
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { HALTBAR_MS } from './speicher.mjs';
import { Eingabefehler } from './suche.mjs';

/** Zuerst daneben schreiben, dann umbenennen: So bleibt nie eine halbe Datei liegen. */
function ersetze(datei, inhalt, mode = 0o644) {
  fs.mkdirSync(path.dirname(datei), { recursive: true });
  const neu = `${datei}.${process.pid}.neu`;
  fs.writeFileSync(neu, inhalt, { mode });
  fs.renameSync(neu, datei);
}

export function speicherAufPlatte(ordner) {
  const datei = (schluessel) => path.join(ordner, `${schluessel}.json.gz`);
  return {
    lies(schluessel) {
      const f = datei(schluessel);
      return Date.now() - fs.statSync(f).mtimeMs < HALTBAR_MS ? JSON.parse(gunzipSync(fs.readFileSync(f))) : null;
    },
    schreibe(schluessel, daten) {
      ersetze(datei(schluessel), gzipSync(JSON.stringify(daten)));
      for (const n of fs.readdirSync(ordner)) { // Abgelaufenes wegräumen, nur eigene Dateien
        const f = path.join(ordner, n);
        if (/^[0-9a-f]{32}\.json\.gz/.test(n) && Date.now() - fs.statSync(f).mtimeMs >= HALTBAR_MS) fs.unlinkSync(f);
      }
    },
  };
}

export function merklisteAufPlatte(datei) {
  const lies = () => {
    let text;
    try { text = fs.readFileSync(datei, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
    try {
      const liste = JSON.parse(text);
      if (Array.isArray(liste)) return liste;
    } catch { /* unten gemeldet */ }
    throw new Eingabefehler('Die Merkliste ist beschädigt. Ich ändere sie nicht. Schau dir die Datei «daten/gemerkt.json» an.'); // nie überschreiben
  };
  const schreibe = (liste) => ersetze(datei, JSON.stringify(liste, null, 1));
  return {
    lies,
    setze: (eintrag) => schreibe([...lies().filter((e) => e.id !== eintrag.id), eintrag]),
    entferne: (id) => { const alle = lies(); const rest = alle.filter((e) => e.id !== id); if (rest.length < alle.length) schreibe(rest); },
  };
}

/** Geräte für Meldungen, das Schlüsselpaar des Absenders und was schon gemeldet ist, alles in einer Datei. Nur der eigene Benutzer darf sie lesen. */
export function meldeablageAufPlatte(datei) {
  const lies = () => { try { return JSON.parse(fs.readFileSync(datei, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return { paar: null, abos: [], gemeldet: {} }; throw e; } };
  const aendere = (wie) => { const d = lies(); wie(d); ersetze(datei, JSON.stringify(d, null, 1), 0o600); };
  return {
    paar: () => lies().paar,
    setzePaar: (paar) => aendere((d) => { d.paar = paar; }),
    abos: () => lies().abos,
    setzeAbo: (abo) => aendere((d) => { d.abos = [...d.abos.filter((a) => a.endpoint !== abo.endpoint), abo]; }),
    entferneAbo: (endpoint) => aendere((d) => { d.abos = d.abos.filter((a) => a.endpoint !== endpoint); }),
    stand: (person, id) => lies().gemeldet[`${person}|${id}`] ?? null,
    setzeStand: (person, id, stand) => aendere((d) => { d.gemeldet[`${person}|${id}`] = stand; }),
    raeume: (person, ids) => { const alt = Object.keys(lies().gemeldet).filter((s) => s.startsWith(`${person}|`) && !ids.includes(s.slice(person.length + 1))); if (alt.length) aendere((d) => { for (const s of alt) delete d.gemeldet[s]; }); },
  };
}
