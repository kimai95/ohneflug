// Seite «Zugang»: Wer das Tool betreibt, lädt hier Personen ein. Eingeladene sehen nur ihren Namen und können sich abmelden.
// Wer ohne Zugang sucht, erfährt, dass es keinen braucht.
const $ = (id) => document.getElementById(id);
const el = (art, klasse, ...inhalt) => { const e = document.createElement(art); if (klasse) e.className = klasse; e.append(...inhalt); return e; };
const knopf = (text, klasse, tun) => { const k = el('button', klasse, text); k.type = 'button'; k.addEventListener('click', tun); return k; };
const zahl = (n) => n.toLocaleString('de-CH');
const tagText = (ms) => new Date(ms).toLocaleDateString('de-CH', { day: 'numeric', month: 'long', year: 'numeric' });

async function ruf(methode, weg, inhalt) {
  let antwort; let daten;
  try {
    antwort = await fetch(weg, { method: methode, ...(inhalt && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(inhalt) }) });
    daten = await antwort.json();
  } catch { throw new Error('Keine Verbindung. Lade die Seite neu.'); }
  if (!antwort.ok) throw new Error(daten.fehler);
  return daten;
}
async function mach(tun) {
  $('fehler').textContent = '';
  try { await tun(); } catch (e) { $('fehler').textContent = e.message; }
}

function zeigeEinladung(name, { link, bis }) {
  const teilen = knopf('Link teilen', 'nebenknopf jetzt', () => navigator.share({ title: 'Ohne Flug', text: `${name}, das ist deine Einladung zu «Ohne Flug». Der Link gilt nur für dich und nur einmal:`, url: link }).catch(() => {}));
  const kopieren = knopf('Link kopieren', 'nebenknopf', async () => {
    try { await navigator.clipboard.writeText(link); kopieren.textContent = 'Kopiert'; } catch { kopieren.textContent = 'Markier den Link oben'; }
  });
  $('einladung').replaceChildren(
    el('h3', '', `Einladung für ${name}`),
    el('p', '', `Der Link gilt einmal, bis am ${tagText(bis)}. Schick ihn nur ${name}: Wer ihn zuerst benutzt, bekommt den Zugang. Er steht nur jetzt hier.`),
    el('p', 'einladung-link', link),
    el('div', 'taten', ...(navigator.share ? [teilen] : []), kopieren),
  );
  $('einladung').hidden = false;
  $('einladung').focus();
}

const stand = (p) => (p.geraete ? ['offen', 'Eingerichtet'] : p.offen ? ['offen', 'Angemeldet, ohne Face ID'] : p.eingeladen ? ['vielleicht', `Eingeladen bis ${tagText(p.eingeladen)}`] : ['zu', 'Kein Zugang, Einladung abgelaufen']);
function zeigePersonen(personen) {
  $('personen').hidden = !personen.length;
  $('liste').replaceChildren(...personen.map((p) => {
    const [art, text] = stand(p);
    const taten = el('div', 'taten');
    const karte = el('div', 'gemerkt', el('h3', '', p.name), el('p', `stand ${art}`, text), taten);
    const weg = `/api/zugang/${p.id}`;
    const ruhe = () => taten.replaceChildren(
      knopf('Neue Einladung', 'nebenknopf', () => mach(async () => { const r = await ruf('POST', `${weg}/einladung`, {}); zeigePersonen(r.personen); zeigeEinladung(p.name, r); })),
      knopf('Entfernen', 'nebenknopf', () => {
        const nein = knopf('Behalten', 'nebenknopf', ruhe);
        taten.replaceChildren(el('p', '', `${p.name} kommt dann nicht mehr hinein. Auch die gemerkten Reisen von ${p.name} werden gelöscht.`),
          knopf('Ja, entfernen', 'nebenknopf', () => mach(async () => { const r = await ruf('DELETE', weg); $('einladung').hidden = true; zeigePersonen(r.personen); })), nein);
        nein.focus();
      }),
    );
    ruhe();
    return karte;
  }));
}

/** Wie viele Abfragen an Transitous gehen, wann eine Nachricht an Transitous fällig ist und wie nah die Notbremse für Besuche ist. */
function zeigeAbfragen({ tage, hoechster, richtwert, grenzeBesuch }) {
  const kurz = (tag) => new Date(`${tag}T12:00`).toLocaleDateString('de-CH', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.,', '');
  const viel = hoechster.verbindungen > richtwert;
  $('abfragenstand').className = `stand ${viel ? 'vielleicht' : 'offen'}`;
  $('abfragenstand').textContent = viel ? `Am ${new Date(`${hoechster.tag}T12:00`).toLocaleDateString('de-CH', { day: 'numeric', month: 'long' })} gingen ${zahl(hoechster.verbindungen)} Abfragen nach Verbindungen hinaus. Kommt das öfter vor, schreib Transitous.`
    : `Alles im Rahmen. Erst ab rund ${zahl(richtwert)} Abfragen nach Verbindungen am Tag bittet Transitous um eine Nachricht.`;
  $('abfragentage').replaceChildren(...[...tage].reverse().map((t, i) => {
    const kopf = el('th', '', i ? kurz(t.tag) : 'Heute'); kopf.scope = 'row';
    return el('tr', t.verbindungen > richtwert ? 'viel' : '', kopf, el('td', '', zahl(t.verbindungen)), el('td', '', zahl(t.uebrige)));
  }));
  const regeln = el('a', '', 'Regeln von Transitous'); Object.assign(regeln, { href: 'https://transitous.org/api/', target: '_blank', rel: 'noopener' });
  $('abfragenmehr').replaceChildren(`Eine Suche braucht meist 2 bis 6 Abfragen, mit Fähre bis etwa 18. ${grenzeBesuch === null ? '' : `Besucher ohne Anmeldung haben heute zusammen ${zahl(tage.at(-1).besuch)} von höchstens ${zahl(grenzeBesuch)} gebraucht. `}Für dich und deine Eingeladenen gibt es keine Grenze. Gezählt wird nur die Menge, nicht wer sucht. `, regeln);
  $('abfragen').hidden = false;
}

$('einladen').addEventListener('submit', (e) => {
  e.preventDefault();
  mach(async () => {
    const name = $('name').value.trim();
    const r = await ruf('POST', '/api/zugang', { name });
    $('name').value = '';
    zeigePersonen(r.personen);
    zeigeEinladung(name, r);
  });
});
$('abmelden').addEventListener('click', () => mach(async () => {
  await ruf('POST', '/anmelden/abmelden', {});
  try { localStorage.removeItem('zugsuche-betreiber'); } catch { /* nichts gespeichert */ }
  location.replace('/');
}));

mach(async () => {
  const r = await ruf('GET', '/api/zugang');
  if (r.rolle === 'betreiber') {
    $('satz').textContent = 'Lade ein, wer «Ohne Flug» mitbenutzen darf. Jede Person sieht nur ihre eigenen Reisen.';
    $('einladen').hidden = false;
    zeigePersonen(r.personen);
    zeigeAbfragen(r.abfragen);
  } else if (r.rolle === 'gast') {
    $('satz').textContent = `Du bist als ${r.name} angemeldet. Deine gemerkten Reisen siehst nur du.`;
    $('abmelden').hidden = false;
  } else if (r.rolle === 'besuch') {
    $('satz').textContent = 'Für die Suche brauchst du keinen Zugang. Mit einer Einladung behält das Tool deine gemerkten Reisen auf allen Geräten und schickt dir Meldungen aufs Handy, zum Beispiel bei Verspätung.';
    $('gasttuer').href = `${r.gasthaus}/anmelden`;
    $('tueren').hidden = false;
  } else $('satz').textContent = 'Auf diesem Rechner braucht es keine Anmeldung.';
});
