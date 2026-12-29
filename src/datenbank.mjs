// Ablage in der Datenbank des Cloudflare-Dienstes (SQLite im Durable Object).
import { gzipSync, gunzipSync } from 'node:zlib';
import { HALTBAR_MS } from './speicher.mjs';

const HOECHSTENS_BYTES = 1.9e6; // eine Zeile fasst 2 MB

export function richteEin(sql) {
  sql.exec('CREATE TABLE IF NOT EXISTS antwort (schluessel TEXT PRIMARY KEY, bis INTEGER NOT NULL, daten BLOB NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS reise (person TEXT NOT NULL, id TEXT NOT NULL, eintrag TEXT NOT NULL, PRIMARY KEY (person, id))');
  sql.exec('CREATE TABLE IF NOT EXISTS geraet (endpoint TEXT PRIMARY KEY, person TEXT NOT NULL, abo TEXT NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS gemeldet (person TEXT NOT NULL, id TEXT NOT NULL, stand TEXT NOT NULL, PRIMARY KEY (person, id))');
  sql.exec('CREATE TABLE IF NOT EXISTS eigenes (name TEXT PRIMARY KEY, wert TEXT NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS gast (id TEXT PRIMARY KEY, name TEXT NOT NULL, seit INTEGER NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS konto (id TEXT PRIMARY KEY, seit INTEGER NOT NULL, zuletzt INTEGER NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS einladung (summe TEXT PRIMARY KEY, gast TEXT NOT NULL, bis INTEGER NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS passkey (id TEXT PRIMARY KEY, gast TEXT NOT NULL, schluessel TEXT NOT NULL, art INTEGER NOT NULL, zaehler INTEGER NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS sitzung (summe TEXT PRIMARY KEY, gast TEXT NOT NULL, bis INTEGER NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS verbraucht (zahl TEXT PRIMARY KEY, bis INTEGER NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS abfragen (tag TEXT PRIMARY KEY, verbindungen INTEGER NOT NULL, uebrige INTEGER NOT NULL, besuch INTEGER NOT NULL, besuch_uebrige INTEGER NOT NULL)');
}

export const speicherInDatenbank = (sql) => ({
  lies(schluessel) {
    const [zeile] = sql.exec('SELECT daten FROM antwort WHERE schluessel = ? AND bis > ?', schluessel, Date.now()).toArray();
    return zeile ? JSON.parse(gunzipSync(new Uint8Array(zeile.daten)).toString('utf8')) : null;
  },
  schreibe(schluessel, daten) {
    const b = gzipSync(JSON.stringify(daten));
    sql.exec('DELETE FROM antwort WHERE bis <= ?', Date.now());
    if (b.byteLength > HOECHSTENS_BYTES) return;
    sql.exec('INSERT OR REPLACE INTO antwort (schluessel, bis, daten) VALUES (?, ?, ?)', schluessel, Date.now() + HALTBAR_MS, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  },
});

/** Die zuletzt geholte Fährtabelle, siehe faehrtabelle.mjs. */
export const faehrablageInDatenbank = (sql) => ({
  lies: () => { const [z] = sql.exec("SELECT wert FROM eigenes WHERE name = 'faehren'").toArray(); return z ? JSON.parse(z.wert) : null; },
  schreibe: (z) => { sql.exec("INSERT OR REPLACE INTO eigenes (name, wert) VALUES ('faehren', ?)", JSON.stringify(z)); },
});

/** Zahlen je Tag, siehe zaehler.mjs. */
export const zaehlerInDatenbank = (sql) => ({
  zaehle(tag, w, behalteAb) {
    sql.exec(`INSERT INTO abfragen (tag, verbindungen, uebrige, besuch, besuch_uebrige) VALUES (?, ?, ?, ?, ?) ON CONFLICT (tag) DO UPDATE SET
      verbindungen = verbindungen + excluded.verbindungen, uebrige = uebrige + excluded.uebrige, besuch = besuch + excluded.besuch, besuch_uebrige = besuch_uebrige + excluded.besuch_uebrige`, tag, w.verbindungen, w.uebrige, w.besuch, w.besuchUebrige);
    sql.exec('DELETE FROM abfragen WHERE tag < ?', behalteAb);
  },
  tage: () => sql.exec('SELECT tag, verbindungen, uebrige, besuch, besuch_uebrige AS besuchUebrige FROM abfragen ORDER BY tag').toArray().map((z) => ({ ...z })),
});

/** Jede angemeldete Person hat ihre eigene Liste. */
export const merklisteInDatenbank = (sql, person) => ({
  lies: () => sql.exec('SELECT eintrag FROM reise WHERE person = ?', person).toArray().map((z) => JSON.parse(z.eintrag)),
  setze: (eintrag) => { sql.exec('INSERT OR REPLACE INTO reise (person, id, eintrag) VALUES (?, ?, ?)', person, eintrag.id, JSON.stringify(eintrag)); },
  entferne: (id) => { sql.exec('DELETE FROM reise WHERE person = ? AND id = ?', person, id); },
});

/** Geräte für Meldungen, und was zu welcher Reise schon gemeldet ist. */
export const meldeablageInDatenbank = (sql) => ({
  paar: () => { const [z] = sql.exec("SELECT wert FROM eigenes WHERE name = 'paar'").toArray(); return z ? JSON.parse(z.wert) : null; },
  setzePaar: (paar) => { sql.exec("INSERT OR REPLACE INTO eigenes (name, wert) VALUES ('paar', ?)", JSON.stringify(paar)); },
  abos: () => sql.exec('SELECT abo FROM geraet').toArray().map((z) => JSON.parse(z.abo)),
  setzeAbo: (abo) => { sql.exec('INSERT OR REPLACE INTO geraet (endpoint, person, abo) VALUES (?, ?, ?)', abo.endpoint, abo.person, JSON.stringify(abo)); },
  entferneAbo: (endpoint) => { sql.exec('DELETE FROM geraet WHERE endpoint = ?', endpoint); },
  stand: (person, id) => { const [z] = sql.exec('SELECT stand FROM gemeldet WHERE person = ? AND id = ?', person, id).toArray(); return z ? JSON.parse(z.stand) : null; },
  setzeStand: (person, id, stand) => { sql.exec('INSERT OR REPLACE INTO gemeldet (person, id, stand) VALUES (?, ?, ?)', person, id, JSON.stringify(stand)); },
  raeume: (person, ids) => { for (const { id } of sql.exec('SELECT id FROM gemeldet WHERE person = ?', person).toArray()) if (!ids.includes(id)) sql.exec('DELETE FROM gemeldet WHERE person = ? AND id = ?', person, id); },
});

/** Eingeladene Personen und selbst eingerichtete Konten, siehe zugang.mjs. Wer entfernt wird, verliert auch seine Reisen und Meldungen. */
export function zugangInDatenbank(sql) {
  const eine = (frage, ...werte) => sql.exec(frage, ...werte).toArray()[0] ?? null;
  return {
    siegel: () => eine("SELECT wert FROM eigenes WHERE name = 'siegel'")?.wert ?? null,
    setzeSiegel: (wert) => { sql.exec("INSERT OR IGNORE INTO eigenes (name, wert) VALUES ('siegel', ?)", wert); },
    verbrauche: (zahl, bis, jetzt) => { sql.exec('DELETE FROM verbraucht WHERE bis <= ?', jetzt); return Boolean(eine('INSERT OR IGNORE INTO verbraucht (zahl, bis) VALUES (?, ?) RETURNING zahl', zahl, bis)); },
    setzeGast: (id, name, seit) => { sql.exec('INSERT INTO gast (id, name, seit) VALUES (?, ?, ?)', id, name, seit); },
    personen: (jetzt) => sql.exec('SELECT id, name, (SELECT COUNT(*) FROM passkey WHERE gast = gast.id) AS geraete, (SELECT COUNT(*) FROM sitzung WHERE gast = gast.id AND bis > ?) AS offen, (SELECT MAX(bis) FROM einladung WHERE gast = gast.id AND bis > ?) AS eingeladen FROM gast ORDER BY seit', jetzt, jetzt).toArray().map((p) => ({ ...p })),
    entferne: (id) => {
      for (const tafel of ['einladung', 'passkey', 'sitzung']) sql.exec(`DELETE FROM ${tafel} WHERE gast = ?`, id);
      for (const tafel of ['reise', 'geraet', 'gemeldet']) sql.exec(`DELETE FROM ${tafel} WHERE person = ?`, id);
      for (const tafel of ['gast', 'konto']) sql.exec(`DELETE FROM ${tafel} WHERE id = ?`, id);
    },
    setzeKonto: (id, seit) => { sql.exec('INSERT INTO konto (id, seit, zuletzt) VALUES (?, ?, ?)', id, seit, seit); },
    benutzt: (id, jetzt) => { sql.exec('UPDATE konto SET zuletzt = ? WHERE id = ?', jetzt, id); },
    /** Zahl aller Konten und jener, die nach diesem Zeitpunkt entstanden sind. */
    konten: (nach) => ({ ...eine('SELECT COUNT(*) AS alle, COALESCE(SUM(seit > ?), 0) AS neu FROM konto', nach) }),
    ungenutzt: (vor) => sql.exec('SELECT id FROM konto WHERE zuletzt < ?', vor).toArray().map((z) => z.id),
    setzeEinladung: (summe, gast, bis) => { sql.exec('DELETE FROM einladung WHERE gast = ?', gast); sql.exec('INSERT INTO einladung (summe, gast, bis) VALUES (?, ?, ?)', summe, gast, bis); },
    einladung: (summe, jetzt) => { const z = eine('SELECT g.id, g.name FROM einladung e JOIN gast g ON g.id = e.gast WHERE e.summe = ? AND e.bis > ?', summe, jetzt); return z && { ...z }; },
    nimmEinladung: (summe, jetzt) => Boolean(eine('DELETE FROM einladung WHERE summe = ? AND bis > ? RETURNING gast', summe, jetzt)),
    passkey: (id) => eine('SELECT * FROM passkey WHERE id = ?', id),
    setzePasskey: (p) => { sql.exec('INSERT INTO passkey (id, gast, schluessel, art, zaehler) VALUES (?, ?, ?, ?, ?)', p.id, p.gast, p.schluessel, p.art, p.zaehler); },
    setzeZaehler: (id, zaehler) => Boolean(eine('UPDATE passkey SET zaehler = ? WHERE id = ? RETURNING id', zaehler, id)),
    setzeSitzung: (summe, gast, bis, jetzt) => { sql.exec('DELETE FROM sitzung WHERE bis <= ?', jetzt); sql.exec('INSERT INTO sitzung (summe, gast, bis) VALUES (?, ?, ?)', summe, gast, bis); },
    sitzung: (summe, jetzt) => eine('SELECT s.gast, s.bis, g.name, k.id AS konto FROM sitzung s LEFT JOIN gast g ON g.id = s.gast LEFT JOIN konto k ON k.id = s.gast WHERE s.summe = ? AND s.bis > ?', summe, jetzt),
    verlaengere: (summe, bis) => { sql.exec('UPDATE sitzung SET bis = ? WHERE summe = ?', bis, summe); },
    schliesse: (summe) => { sql.exec('DELETE FROM sitzung WHERE summe = ?', summe); },
  };
}
