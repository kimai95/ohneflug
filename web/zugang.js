// Seite «Zugang»: Wer das Tool betreibt, lädt hier Personen ein. Alle anderen melden sich hier ab oder löschen ihren Zugang.
// Wer ohne Zugang sucht, erfährt, dass es keinen braucht und was ein Konto bringt.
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
  $('abfragenmehr').replaceChildren(`Eine Suche braucht meist 2 bis 6 Abfragen, mit Fähre bis etwa 18. ${grenzeBesuch === null ? '' : `Alle ohne Einladung haben heute zusammen ${zahl(tage.at(-1).besuch)} von höchstens ${zahl(grenzeBesuch)} gebraucht. `}Für dich und deine Eingeladenen gibt es keine Grenze. Gezählt wird nur die Menge, nicht wer sucht. `, regeln);
  $('abfragen').hidden = false;
}

/** Ob der Wochenlauf für die Fähren noch arbeitet. Er liest jeden Montag einen Teil der Linien neu. */
async function zeigeFaehren() {
  const { stand: tag, fehler } = await ruf('GET', '/api/faehren');
  const am = tagText(`${tag}T12:00`); const alt = Date.now() - Date.parse(`${tag}T12:00`) > 9 * 86400e3;
  $('faehrstand').className = `stand ${alt || fehler ? 'vielleicht' : 'offen'}`;
  $('faehrstand').textContent = fehler ? `Beim letzten Abholen gab es einen Fehler. Es gelten die Zeiten vom ${am}.` : alt ? `Zuletzt nachgeführt am ${am}. Der Wochenlauf steht vielleicht still.` : `Zuletzt nachgeführt am ${am}.`;
  $('faehren').hidden = false;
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
const hinaus = (danach, ...anfrage) => mach(async () => {
  await ruf(...anfrage);
  try { localStorage.removeItem('zugsuche-betreiber'); } catch { /* nichts gespeichert */ }
  danach();
});
$('abmelden').addEventListener('click', () => hinaus(() => location.replace('/'), 'POST', '/anmelden/abmelden', {}));
$('loeschen').addEventListener('click', () => { $('sicher').hidden = false; $('eigenes').hidden = true; $('sicher').focus(); });
$('behalten').addEventListener('click', () => { $('sicher').hidden = true; $('eigenes').hidden = false; $('loeschen').focus(); });
$('weg').addEventListener('click', () => hinaus(() => {
  $('sicher').hidden = true;
  $('satz').textContent = 'Gelöscht, samt allen Reisen. In der Passwortliste deines Geräts steht vielleicht noch ein Eintrag «Ohne Flug». Er öffnet nichts mehr, du kannst ihn dort entfernen.';
  $('nachsatz').textContent = '';
}, 'DELETE', '/api/zugang'));
/** Abmelden und löschen, für Eingeladene und für Konten */
function zeigeEigenes(was) {
  $('loeschen').textContent = `${was} löschen`;
  $('sicherfrage').textContent = `${was} löschen?`;
  $('eigenes').hidden = false;
}

mach(async () => {
  const r = await ruf('GET', '/api/zugang');
  if (r.rolle === 'betreiber') {
    $('satz').textContent = 'Lade ein, wer «Ohne Flug» mitbenutzen darf. Jede Person sieht nur ihre eigenen Reisen.';
    $('einladen').hidden = false;
    zeigePersonen(r.personen);
    zeigeAbfragen(r.abfragen);
    zeigeFaehren().catch(() => {}); // fehlt am eigenen Rechner
    if (r.konten) {
      $('kontenstand').textContent = r.konten.alle ? `${r.konten.alle === 1 ? 'Ein Konto' : `${zahl(r.konten.alle)} Konten`}, davon ${zahl(r.konten.neu)} aus den letzten sieben Tagen. Wem sie gehören, weiss das Tool nicht.` : 'Noch hat niemand ein Konto eingerichtet.';
      $('konten').hidden = false;
    }
  } else if (r.rolle === 'gast') {
    $('satz').textContent = `Du bist als ${r.name} angemeldet. Deine gemerkten Reisen siehst nur du.`;
    zeigeEigenes('Zugang');
  } else if (r.rolle === 'konto') {
    $('satz').textContent = 'Du bist mit deinem Konto angemeldet. Melde dich auch auf deinen anderen Geräten an, dann hast du deine gemerkten Reisen überall.';
    $('nachsatz').textContent = 'Benutzt du das Konto ein Jahr lang nicht, wird es samt Reisen gelöscht.';
    zeigeEigenes('Konto');
  } else if (r.rolle === 'besuch') {
    $('satz').textContent = 'Zum Suchen brauchst du keinen Zugang. Mit einem Konto hast du deine gemerkten Reisen auf allen Geräten.';
    $('nachsatz').textContent = 'Hast du eine Einladung bekommen, öffne den Link darin. Danach genügt «Anmelden».';
    $('tueren').hidden = false;
  } else $('satz').textContent = 'Auf diesem Rechner braucht es keine Anmeldung.';
});
