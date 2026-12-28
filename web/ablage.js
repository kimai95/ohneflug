// Wo die gemerkten Reisen liegen: beim Dienst (mit Zugang) oder nur in diesem Browser (ohne). Beide können dasselbe.
// Meldet sich jemand an, ziehen die Reisen aus dem Browser um.
const PLATZ = 'zugsuche-reisen';
const HOECHSTENS = 30;

async function ruf(methode, weg, inhalt) {
  const antwort = await fetch(weg, { method: methode, ...(inhalt && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(inhalt) }) });
  const r = await antwort.json().catch(() => { throw new TypeError('Keine lesbare Antwort'); });
  if (!antwort.ok) throw new Error(r.fehler);
  return r;
}
/** Wer benutzt die Seite? rolle: betreiber, gast, konto (selbst eingerichtet), besuch (ohne Zugang) oder lokal (eigener Rechner) */
export const werBinIch = () => ruf('GET', '/api/zugang');

/** Reisen beim Dienst. Jeder Schritt gibt die ganze Liste zurück. */
export const beimDienst = {
  nurHier: false,
  alle: () => ruf('GET', '/api/gemerkt'),
  merke: (angaben) => ruf('POST', '/api/gemerkt', angaben),
  vergiss: (id) => ruf('DELETE', `/api/gemerkt/${id}`),
  setzePreise: (id, preise) => ruf('PUT', `/api/gemerkt/${id}`, preise),
  setzeStumm: (id, an) => ruf('PUT', `/api/gemerkt/${id}/meldungen`, { an }),
  reisetag: (g) => ruf('GET', `/api/unterwegs/${g.id}`),
  planB: (g, k) => ruf('GET', `/api/unterwegs/${g.id}/planb/${k}`),
};

/** Reisen in diesem Browser. Der Dienst rechnet nur den Stand von heute aus und behält nichts. */
export function imBrowser(speicher = localStorage) {
  const lies = () => { try { const l = JSON.parse(speicher.getItem(PLATZ)); return Array.isArray(l) ? l : []; } catch { return []; } };
  const roh = ({ id, frage, verbindung, gemerktAm, preise }) => ({ id, frage, verbindung, gemerktAm, preise });
  function sichere(liste) {
    try { if (liste.length) speicher.setItem(PLATZ, JSON.stringify(liste.map(roh))); else speicher.removeItem(PLATZ); } catch { throw new Error('Dieser Browser speichert nichts, vielleicht wegen eines privaten Fensters. Teile die Reise, dann hast du sie als Text.'); }
  }
  async function frisch(eintraege, neu) {
    if (!eintraege.length && !neu) return [];
    return ruf('POST', '/api/geraet/reisen', { eintraege, ...(neu && { neu }) });
  }
  async function aendere(wie) { sichere(wie(lies())); return frisch(lies()); }
  return {
    nurHier: true,
    alle: () => frisch(lies()),
    async merke(neu) {
      if (lies().length >= HOECHSTENS) throw new Error(`Mehr als ${HOECHSTENS} Reisen gehen nicht. Entfern zuerst eine alte.`);
      const liste = await frisch(lies(), neu);
      sichere(liste);
      return liste;
    },
    vergiss: (id) => aendere((l) => l.filter((e) => e.id !== id)),
    setzePreise: (id, preise) => aendere((l) => l.map((e) => (e.id === id ? { ...e, preise } : e))),
    setzeStumm: () => frisch(lies()), // Meldungen gibt es hier nicht
    reisetag: (g) => ruf('POST', '/api/geraet/unterwegs', { eintrag: roh(g) }),
    planB: (g, zug) => ruf('POST', '/api/geraet/unterwegs', { eintrag: roh(g), zug }),
    /** Der Kalendereintrag als Datei zum Herunterladen */
    async kalender(g) {
      const antwort = await fetch('/api/geraet/kalender', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ eintrag: roh(g) }) });
      if (!antwort.ok) throw new Error((await antwort.json()).fehler);
      return new File([await antwort.blob()], `Verkaufsstart ${g.frage.von.name} – ${g.frage.nach.name}.ics`, { type: 'text/calendar' });
    },
  };
}

/**
 * Nach der Anmeldung: Reisen aus diesem Browser zum Dienst bringen. Erst wenn eine dort angekommen ist, verschwindet sie hier.
 * Gibt zurück, wie viele umgezogen sind, wie viele hierbleiben und warum.
 */
export async function zieheUm(speicher = localStorage) {
  const hier = imBrowser(speicher);
  const offen = await hier.alle();
  let umgezogen = 0; let grund = '';
  const dort = offen.length ? await beimDienst.alle() : [];
  for (const g of offen) {
    const schon = dort.find((x) => x.id === g.id);
    try {
      if (!schon) await beimDienst.merke({ frage: g.frage, verbindung: g.verbindung, gemerktAm: g.gemerktAm, preise: g.preise });
      else if (!Object.keys(schon.preise).length && Object.keys(g.preise).length) await beimDienst.setzePreise(g.id, g.preise);
    } catch (e) { grund = e instanceof TypeError ? 'Die Verbindung ist abgebrochen.' : e.message; continue; } // sie bleibt hier und kommt beim nächsten Mal wieder dran
    await hier.vergiss(g.id);
    umgezogen += 1;
  }
  return { umgezogen, geblieben: offen.length - umgezogen, grund };
}
