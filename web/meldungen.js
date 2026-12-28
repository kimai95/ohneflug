// Meldungen aufs Handy ein- und ausschalten. Auf dem iPhone geht das nur in der App vom Startbildschirm.

const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const alsApp = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const kann = () => (!iphone || alsApp()) && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const gleich = (a, b) => a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);

async function anfrage(pfad, inhalt) {
  const antwort = await fetch(`/api/meldungen${pfad}`, inhalt && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(inhalt) });
  const r = await antwort.json();
  if (!antwort.ok) throw new Error(r.fehler);
  return r;
}

export function baueMeldungen(platz, { el, knopf, fehlertext, geaendert }) {
  let schluessel = null; let abo = null; let satz = '';
  const sagt = el('p', 'klein'); sagt.setAttribute('role', 'status');

  async function abonniere() {
    const helfer = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const key = bytes(schluessel);
    let s = await helfer.pushManager.getSubscription();
    if (s && !gleich(s.options.applicationServerKey, key)) { await s.unsubscribe(); s = null; }
    s ??= await helfer.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await anfrage('', s.toJSON());
    return s;
  }
  const versuche = (b, text, wie) => async () => {
    b.disabled = true; sagt.textContent = text;
    try { satz = await wie(); } catch (e) { satz = e.name === 'AbortError' || e.name === 'NotAllowedError' ? 'Dieser Browser lässt keine Meldungen zu.' : fehlertext(e); }
    b.disabled = false; zeichne();
  };
  function taste(text, laeuft, wie, art) { const b = knopf(text, null, art); b.addEventListener('click', versuche(b, laeuft, wie)); return b; }

  function zeichne() {
    const titel = el('h3', '', 'Meldungen aufs Handy');
    const wann = 'Ich melde mich, wenn bei einer gemerkten Reise ein Zug ausfällt, Verspätung hat oder ein Anschluss wackelt, und wenn der Verkauf startet.';
    const teile = [];
    if (!kann()) {
      teile.push(...(iphone && !alsApp()
        ? [el('p', '', wann), el('details', 'anleitung', el('summary', '', 'So geht es auf dem iPhone'),
          el('ol', '', el('li', '', 'Öffne diese Seite in Safari.'), el('li', '', 'Tipp auf «Teilen» und dann auf «Zum Home-Bildschirm».'), el('li', '', 'Öffne «Ohne Flug» über das neue Symbol, melde dich an und schalte die Meldungen hier ein.')))]
        : [el('p', '', 'Dieser Browser kann keine Meldungen empfangen. Auf dem iPhone braucht es iOS 16.4 oder neuer.')]));
    } else if (Notification.permission === 'denied') {
      teile.push(el('p', '', `Meldungen sind für diese Seite gesperrt. Erlaube sie in den Einstellungen ${iphone ? 'des iPhones unter «Mitteilungen», «Ohne Flug»' : 'des Browsers'} und lade die Seite neu.`));
    } else if (abo) {
      teile.push(el('p', 'stand offen', 'Auf diesem Gerät eingeschaltet.'), el('p', 'klein', 'Nicht jede Bahn liefert echte Zeiten. Bleibt es still, heisst das nicht sicher, dass alles pünktlich ist.'),
        el('div', 'taten',
          taste('Probemeldung schicken', 'Ich schicke eine Meldung …', async () => { await anfrage('/probe', { endpoint: abo.endpoint }); return 'Verschickt. Sie sollte in ein paar Sekunden erscheinen.'; }),
          taste('Ausschalten', 'Ich schalte sie aus …', async () => { await anfrage('/aus', { endpoint: abo.endpoint }); await abo.unsubscribe(); abo = null; return 'Auf diesem Gerät kommen keine Meldungen mehr.'; })));
    } else {
      teile.push(el('p', '', wann), el('div', 'taten', taste('Meldungen einschalten', 'Ich schalte sie ein …', async () => {
        // Zuerst fragen: Das iPhone erlaubt die Frage nur direkt nach dem Tippen
        if (await Notification.requestPermission() !== 'granted') return 'Ohne deine Erlaubnis kann ich dir nichts melden.';
        schluessel ??= (await anfrage('')).schluessel;
        abo = await abonniere();
        return 'Eingeschaltet. Schick dir eine Probemeldung, dann weisst du, ob es klappt.';
      }, 'nebenknopf jetzt')));
    }
    sagt.textContent = satz;
    platz.replaceChildren(titel, ...teile, sagt);
    geaendert({ an: Boolean(abo), moeglich: iphone || (kann() && Notification.permission !== 'denied') });
  }

  zeichne();
  // Ist es schon eingeschaltet, erfährt der Dienst bei jedem Öffnen die aktuelle Adresse des Geräts
  (async () => {
    if (!kann() || Notification.permission !== 'granted' || !(await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription())) return;
    schluessel = (await anfrage('')).schluessel;
    abo = await abonniere(); zeichne();
  })().catch((e) => { satz = fehlertext(e); zeichne(); });
}
