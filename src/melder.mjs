// Verbindet Geräte, Merkliste und Wächter. Wo die Geräte gespeichert sind, bestimmt die Umgebung: platte.mjs oder datenbank.mjs.
import { Eingabefehler } from './suche.mjs';
import { neuesPaar, erlaubteAdresse, schicke, zuBytes } from './push.mjs';
import { rundgang } from './waechter.mjs';
import { ortszeit } from './zeit.mjs';

const HOECHSTENS_GERAETE = 10;

/**
 * ablage: { paar, setzePaar, abos, setzeAbo, entferneAbo, stand, setzeStand, raeume }
 * reisen(person, heute) → gemerkte Reisen. wecke(): bald einen Rundgang machen.
 */
export function melderMit(ablage, { reisen, wecke = () => {}, versand = schicke }) {
  let paar = null;
  const holePaar = () => {
    paar ??= (async () => {
      const alt = ablage.paar();
      if (alt) return alt;
      const neu = await neuesPaar();
      ablage.setzePaar(neu);
      return neu;
    })();
    return paar;
  };
  const sendeAn = async (abo, meldung, jetzt) => {
    const wie = await versand(abo, meldung, await holePaar(), { jetzt });
    if (wie === 'weg') ablage.entferneAbo(abo.endpoint);
    return wie;
  };
  const eigenes = (person, endpoint) => ablage.abos().find((a) => a.person === person && a.endpoint === endpoint);

  return {
    wecke,
    schluessel: async () => (await holePaar()).oeffentlich,
    /** Angaben des Browsers: Adresse beim Meldedienst und die Schlüssel des Geräts. */
    schalteEin(person, { endpoint, keys } = {}, seite) {
      let laengen = [];
      try { laengen = [zuBytes(keys.p256dh).length, zuBytes(keys.auth).length]; } catch { /* unten gemeldet */ }
      if (typeof endpoint !== 'string' || endpoint.length > 1000 || !erlaubteAdresse(endpoint) || laengen[0] !== 65 || laengen[1] !== 16) throw new Eingabefehler('Dieser Browser liefert keine brauchbare Adresse für Meldungen.');
      const andere = ablage.abos().filter((a) => a.person === person && a.endpoint !== endpoint).sort((a, b) => a.seit - b.seit);
      for (const a of andere.slice(0, Math.max(0, andere.length - HOECHSTENS_GERAETE + 1))) ablage.entferneAbo(a.endpoint);
      ablage.setzeAbo({ person, endpoint, p256dh: keys.p256dh, auth: keys.auth, seite, seit: eigenes(person, endpoint)?.seit ?? Date.now() });
      wecke();
    },
    schalteAus(person, endpoint) { if (eigenes(person, endpoint)) ablage.entferneAbo(endpoint); },
    async probe(person, endpoint) {
      const abo = eigenes(person, endpoint);
      if (!abo) throw new Eingabefehler('Auf diesem Gerät sind die Meldungen nicht eingeschaltet.');
      const wie = await sendeAn(abo, { titel: 'Ohne Flug: Es klappt', text: 'So meldet sich das Tool, wenn sich bei einer gemerkten Reise etwas ändert.', marke: 'probe', weg: '/', haltbar: 300 }, Date.now());
      if (wie !== 'gut') throw new Eingabefehler(wie === 'weg' ? 'Dieses Gerät nimmt keine Meldungen mehr an. Schalte sie aus und wieder ein.' : 'Der Meldedienst nimmt die Meldung gerade nicht an. Versuch es in ein paar Minuten nochmals.');
    },
    /** Ein Rundgang für alle Personen mit einem Gerät. Gibt den Zeitpunkt des nächsten zurück oder null. */
    async laufe({ jetzt = Date.now(), dienst } = {}) {
      const heute = ortszeit(new Date(jetzt).toISOString(), 'Europe/Zurich').datum;
      let wieder = Infinity;
      for (const person of new Set(ablage.abos().map((a) => a.person))) {
        const liste = reisen(person, heute);
        ablage.raeume(person, liste.map((e) => e.id));
        const naechster = await rundgang(liste, {
          jetzt, dienst, stand: (id) => ablage.stand(person, id), setzeStand: (id, s) => ablage.setzeStand(person, id, s),
          sende: async (meldung) => {
            const ergebnisse = await Promise.all(ablage.abos().filter((a) => a.person === person).map((a) => sendeAn(a, meldung, jetzt)));
            return ergebnisse.includes('gut') || !ergebnisse.includes('spaeter');
          },
        });
        wieder = Math.min(wieder, naechster);
      }
      return wieder === Infinity ? null : wieder;
    },
  };
}
