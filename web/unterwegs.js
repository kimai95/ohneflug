// Der Reisetag einer gemerkten Reise: nächster Schritt, echte Zeiten, Stand der Anschlüsse und Plan B.

const ZUSTAND = {
  live: 'Echte Zeit', plan: 'Nach Fahrplan, keine Meldung zu diesem Zug', aus: 'Fällt aus', unklar: 'Nicht gefunden. Kontrollier diesen Zug bei der Bahn.',
  schiff: 'Für Schiffe gibt es keine echten Zeiten', spaeter: '', vorbei: '', fehler: '',
};

/** Ein Satz dazu, wie aktuell die Angaben sind. */
export function standText(r, mehr) {
  if (r.phase === 'frueh') return 'Echte Zeiten und Gleise siehst du hier ab einem Tag vor der Abfahrt.';
  if (r.fehler) return `${r.fehler} Du siehst den gemerkten Plan.`;
  const zuege = r.zuege.filter((z) => !['schiff', 'vorbei', 'spaeter'].includes(z.zustand));
  const live = zuege.filter((z) => z.zustand === 'live' || z.zustand === 'aus').length;
  if (!zuege.length) return `Stand ${r.stand}.`;
  return `Stand ${r.stand}. ${live ? `Echte Zeiten für ${live === zuege.length ? (live === 1 ? 'deinen Zug' : `alle ${live} Züge`) : `${live} von ${mehr(zuege.length, 'Zug', 'Zügen')}`}.` : 'Noch keine echten Zeiten, du siehst den Fahrplan.'}`;
}

export function baueReisetag(blatt, { el, knopf, link, symbol, zugsymbol, datumText, farbe, mehr, dienst, weiterMit, fehlertext }) {
  let g = null; let daten = null; let uhr = 0; let nr = 0; let geholt = 0;
  let planB = new Map(); // Zug → offenes Feld mit Plan B, es überlebt das Auffrischen

  const quellen = (liste) => (liste.length ? el('details', 'quellen', el('summary', '', 'Quellen'), el('ul', '', ...liste.map((q) => el('li', '', link(q.titel, q.url))))) : null);
  const meldung = el('p', 'tagesstand'); meldung.setAttribute('role', 'status');

  async function frische() {
    const lauf = ++nr;
    clearTimeout(uhr);
    if (!g) return;
    meldung.textContent = daten ? 'Ich hole die neusten Zeiten …' : 'Ich hole die echten Zeiten …';
    let wieder = 60;
    try {
      const neu = await dienst().reisetag(g);
      if (lauf !== nr) return;
      daten = neu; geholt = Date.now(); wieder = neu.wieder;
      zeichne();
    } catch (e) {
      if (lauf !== nr) return;
      meldung.textContent = `${fehlertext(e)}${daten ? ` Du siehst den Stand von ${daten.stand}.` : ''}`;
    }
    if (wieder) uhr = setTimeout(() => { if (!document.hidden) frische(); }, wieder * 1000);
  }
  // Im Hintergrund ruht die Abfrage. Kommt die Seite wieder nach vorn, zählt der neuste Stand.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && g && (daten?.wieder || !daten) && Date.now() - geholt > 30000) frische(); });

  // ---------- Plan B ----------

  function planFeld(k) {
    const feld = el('div', 'planb', el('p', 'klein', 'Ich suche die nächsten Verbindungen …'));
    feld.setAttribute('role', 'status');
    (async () => {
      try {
        feld.replaceChildren(...planInhalt(await dienst().planB(g, k)));
      } catch (e) { feld.replaceChildren(el('p', '', fehlertext(e)), knopf('Nochmals versuchen', () => { const neu = planFeld(k); feld.replaceWith(neu); planB.set(k, neu); })); }
    })();
    return feld;
  }
  const spaeterText = (n) => (n > 0 ? `${n < 60 ? `${n} Min.` : `${Math.floor(n / 60)} Std.${n % 60 ? ` ${n % 60} Min.` : ''}`} später am Ziel` : 'nicht später am Ziel');
  function planInhalt(r) {
    const passt = (w) => (r.regel.stufe !== 'kulanz' ? null : w.gleicheBahn ? 'Gleiche Bahn, dein Ticket gilt meist.' : 'Andere Bahn, dafür brauchst du ein neues Ticket.');
    const punkte = (liste) => el('ul', 'punkte', ...liste.map((p) => el('li', '', p)));
    const { zuerst = r.regel.punkte.length } = r.regel;
    const rest = r.regel.punkte.slice(zuerst);
    return [
      el('h4', '', r.regel.titel), punkte(r.regel.punkte.slice(0, zuerst)),
      r.varianten.length > 0 && el('h4', '', `Nächste Verbindungen ab ${r.ab.ort}`),
      r.schiff && r.varianten.length > 0 && el('p', 'klein', `Bis ${r.bis}. Kontrollier, ob du das Schiff noch erreichst.`),
      ...r.varianten.map((w) => {
        const nehmen = knopf('Damit weiterreisen', async () => {
          nehmen.disabled = true;
          try { await weiterMit(w, g.id); } catch (e) { nehmen.disabled = false; nehmen.after(el('p', 'klein', fehlertext(e))); }
        });
        const verspaetet = w.planAb !== w.ab.zeit ? ` (laut Fahrplan ${w.planAb})` : '';
        return el('div', 'variante',
          el('p', 'zeiten', el('b', '', `${w.ab.zeit} – ${w.an.zeit}`), `${w.an.datum > w.ab.datum ? ` am ${datumText(w.an.datum)}` : ''}${verspaetet}`),
          el('p', '', w.verbindung.zuege.map((z) => z.zug).join(', dann ')),
          el('p', 'klein', `${spaeterText(w.spaeter)}, ${w.dauer} unterwegs. ${passt(w) ?? ''}`.trim()), nehmen);
      }),
      r.varianten.length > 0 && el('p', 'klein', 'Mit «Damit weiterreisen» merke ich dir diese Verbindung und zeige ihren Reisetag. Gekauft ist damit nichts.'),
      rest.length > 0 && el('details', 'rechte', el('summary', '', 'Deine Rechte im Einzelnen'), punkte(rest), quellen(r.regel.quellen)),
      r.hinweis && el('p', '', r.hinweis), r.kauf && link('Zur Reederei', r.kauf, 'nebenknopf'),
    ].filter(Boolean);
  }
  function planKnopf(k, dringend) {
    const z = g.verbindung.zuege[k];
    const zu = () => (dringend ? 'Plan B zeigen' : `Was, wenn ich ${z.faehre ? 'das Schiff' : z.zug} verpasse?`);
    const huelle = el('div', 'planhuelle');
    const b = knopf(planB.has(k) ? 'Plan B ausblenden' : zu(), () => {
      if (planB.has(k)) { planB.get(k).remove(); planB.delete(k); } else { const f = planFeld(k); planB.set(k, f); huelle.append(f); }
      b.textContent = planB.has(k) ? 'Plan B ausblenden' : zu(); b.setAttribute('aria-expanded', String(planB.has(k)));
    }, dringend ? 'nebenknopf jetzt' : 'nebenknopf');
    b.setAttribute('aria-expanded', String(planB.has(k)));
    huelle.append(b);
    if (planB.has(k)) huelle.append(planB.get(k));
    return huelle;
  }

  // ---------- Bild ----------

  const uhrzeit = (o) => el('span', 'uhr', o.zeit, o.spaeter >= 1 && el('small', '', `+${o.spaeter}`));
  const gleis = (o) => o.gleis && el('span', o.neuesGleis ? 'gleis neu' : 'gleis', `Gleis ${o.gleis}${o.neuesGleis ? ', geändert' : ''}`);
  function zugzeile(z, s, k) {
    const zustand = ZUSTAND[s.zustand];
    return el('li', `fahrt ${farbe(g.verbindung, z.kauf)}${s.vorbei ? ' vorbei' : ''}${s.jetzt ? ' jetzt' : ''}`,
      uhrzeit(s.ab), el('span', 'linie'), el('span', 'halt', z.ab.ort, ' ', gleis(s.ab)),
      el('span', 'zug', zugsymbol(z), el('span', '', el('b', '', z.zug), z.richtung ? ` Richtung ${z.richtung}` : '', zustand && el('span', `zustand z-${s.zustand}`, zustand))),
      uhrzeit(s.an), el('span', 'halt', `${z.an.ort}${z.an.datum > z.ab.datum ? ` (${datumText(z.an.datum)})` : ''}`, ' ', gleis(s.an)),
      k === 0 && s.zustand !== 'vorbei' && !s.vorbei && !s.jetzt && el('div', 'erster', planKnopf(0, s.zustand === 'aus')));
  }
  const KLASSE = { gut: 'gut', knapp: 'knapp', weg: 'kritisch' };
  const TITEL = { gut: 'Anschluss passt. ', knapp: 'Knapp. ', weg: 'Das reicht nicht. ' };
  function zeichne() {
    const v = g.verbindung;
    const n = daten.naechstes;
    const liste = el('ol', 'reise');
    v.zuege.forEach((z, i) => {
      liste.append(zugzeile(z, daten.zuege[i], i));
      const u = daten.umstiege[i];
      if (u && !daten.zuege[i + 1].vorbei) {
        const frueh = daten.phase === 'frueh';
        liste.append(el('li', `umstieg ${KLASSE[u.stufe]}`, !frueh && !/fällt aus/.test(u.text) && el('b', '', TITEL[u.stufe]), u.text, planKnopf(i + 1, u.stufe === 'weg')));
      }
    });
    const neu = daten.wieder !== null && knopf('Neu laden', frische);
    blatt.replaceChildren(...[
      kopf(),
      el('div', `naechstes ${n.art}`, el('p', 'gross', n.titel), el('p', '', n.text)),
      el('div', 'standzeile', meldung, neu),
      daten.geschaetzt && el('p', 'schaetzung', el('b', '', 'Fahrplan geschätzt. '), 'Beim Merken waren noch nicht alle Züge bekannt. Such die Reise neu, damit die Zeiten stimmen.'),
      ...(daten.entschaedigung.length ? [el('div', 'geld', el('h3', '', 'Geld zurück'), ...daten.entschaedigung.map((t) => el('p', '', t)), quellen(daten.entschaedigungQuellen))] : []),
      liste,
      el('p', 'klein', 'Die echten Zeiten kommen von den Bahnen über Transitous. Nicht jede Bahn liefert sie. Bei knappen Anschlüssen gilt die Anzeige am Bahnhof.'),
    ].filter(Boolean));
    meldung.textContent = standText(daten, mehr);
  }
  function kopf() {
    const titel = el('h2', '', `${g.frage.von.name} – ${g.frage.nach.name}`); titel.tabIndex = -1;
    return el('div', 'tageskopf', el('div', '', titel, el('p', 'eckdaten', datumText(g.verbindung.ab.datum))));
  }

  return {
    zeige(eintrag) { g = eintrag; daten = null; planB = new Map(); blatt.replaceChildren(kopf(), meldung); frische(); },
    halte() { g = null; daten = null; nr += 1; clearTimeout(uhr); },
  };
}
