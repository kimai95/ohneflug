import { beimDienst, imBrowser, werBinIch, zieheUm } from './ablage.js';
import { baueKarte } from './karte.js';
import { WAEHRUNGEN, waehrungFuer, betragAus, betragText, schluessel, summe, summenText, guenstigste } from './preise.js';
import { rueckplan } from './rueckplan.js';
import { reisetext } from './teilen.js';
import { baueReisetag } from './unterwegs.js';
import { baueMeldungen } from './meldungen.js';
import { szene, stadtbild, bildFuer } from './szene.js';
import { MERKMALE, gruppen, passende, kurz, stufen } from './wohin.js';

const $ = (id) => document.getElementById(id);
const el = (tag, klasse, ...inhalt) => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  e.append(...inhalt.filter((x) => x !== null && x !== undefined && x !== false));
  return e;
};
const link = (text, url, klasse) => { const a = el('a', klasse, text); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a; };
const knopf = (text, tun, klasse = 'nebenknopf') => { const b = el('button', klasse, text); b.type = 'button'; b.addEventListener('click', tun); return b; };
const SVG = 'http://www.w3.org/2000/svg';
const symbol = (name) => {
  const s = document.createElementNS(SVG, 'svg'); const u = document.createElementNS(SVG, 'use');
  s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', `#i-${name}`); s.append(u);
  return s;
};
const zugsymbol = (z) => symbol(z.faehre || z.schiff ? 'schiff' : z.bus ? 'bus' : z.nacht ? 'nacht' : 'bahn');
const datumText = (d) => { const [j, m, t] = d.split('-').map(Number); return `${t}.${m}.${j}`; };
const TAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MONATE = ['Jan.', 'Feb.', 'März', 'April', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];
/** «So 17. Jan.», ohne Jahr: Suchen geht nur bis in einem Jahr. */
const tagKurz = (d) => { const [j, m, t] = d.split('-').map(Number); return `${TAGE[new Date(Date.UTC(j, m - 1, t)).getUTCDay()]} ${t}. ${MONATE[m - 1]}`; };
const inTagen = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const amStueck = (text) => text.replaceAll(' ', '\u00a0'); // «4 Std. 28 Min.» bricht nie um
const mehr = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
const tageBis = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const tagePlus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

const STILL = ['127.0.0.1', 'localhost'].includes(location.hostname) ? 'Läuft das Programm noch?' : 'Lade die Seite neu.';

const breit = matchMedia('(min-width: 1000px)');
const IDEEN = [['Zürich', 'Barcelona', ''], ['Basel', 'London', ''], ['Bern', 'Helsinki', ', mit Fähre'], ['Bern', 'Athen', ', mit Fähre']];

// ---------- Bild im Kopf ----------

$('held').innerHTML = szene(); // feste Zeichnung aus szene.js
/** Das Bild der Stadt über der Szene. Ohne bekannte Stadt bleibt die Szene mit dem Zug stehen. */
function stadtImKopf(ort) {
  const name = ort && bildFuer(ort);
  const alt = $('held').querySelector('.bild');
  if (alt?.dataset.name === (name ?? undefined)) return;
  alt?.remove();
  if (name) { const e = stadtbild(name); e.dataset.name = name; $('held').append(e); }
}
/** klein: die Zeile über dem Namen. Ohne gross steht der Titel der Seite im Kopf. */
function kopf(klein, gross, stadt = null) {
  $('ziel').hidden = !gross; $('heim').hidden = !gross;
  if (gross) { $('ziel').replaceChildren(el('span', '', klein), ' ', el('b', gross.length > 17 ? 'lang' : gross.length > 9 ? 'mittel' : '', gross)); }
  stadtImKopf(stadt);
}
/** Solange die Suche läuft, fährt im Kopf der Zug. */
const suchtBild = (an) => document.body.classList.toggle('sucht', an);

// ---------- Ortsfelder ----------

function ortsfeld(id) {
  const feld = $(id);
  const liste = $(`${id}-liste`);
  let ort = null; let vorschlaege = []; let aktiv = -1; let uhr; let laufnummer = 0;

  const zu = () => { liste.hidden = true; aktiv = -1; feld.setAttribute('aria-expanded', 'false'); feld.removeAttribute('aria-activedescendant'); };
  const setze = (o) => { ort = o; feld.value = o?.name ?? ''; zu(); };
  const markiere = (i) => {
    aktiv = i;
    [...liste.children].forEach((li, n) => li.setAttribute('aria-selected', String(n === i)));
    if (i >= 0) { feld.setAttribute('aria-activedescendant', liste.children[i].id); liste.children[i].scrollIntoView({ block: 'nearest' }); }
  };
  const hole = async (text) => {
    const nr = ++laufnummer;
    try {
      const daten = await (await fetch(`/api/orte?q=${encodeURIComponent(text)}`)).json();
      return nr === laufnummer && Array.isArray(daten) ? daten : null;
    } catch { return null; }
  };
  const zeige = (daten) => {
    vorschlaege = daten;
    liste.replaceChildren(...daten.map((o, i) => {
      const li = el('li', '', el('b', '', o.name), el('span', '', o.zusatz));
      li.id = `${id}-${i}`; li.role = 'option'; li.setAttribute('aria-selected', 'false');
      li.addEventListener('mousedown', (e) => { e.preventDefault(); setze(o); });
      return li;
    }));
    liste.hidden = !daten.length;
    feld.setAttribute('aria-expanded', String(Boolean(daten.length)));
    if (daten.length) markiere(0);
  };
  feld.addEventListener('input', () => {
    ort = null; clearTimeout(uhr);
    const text = feld.value.trim();
    if (!text) { laufnummer += 1; zu(); return; }
    uhr = setTimeout(async () => { const d = await hole(text); if (d && document.activeElement === feld) zeige(d); }, 180);
  });
  feld.addEventListener('keydown', (e) => {
    if (liste.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); markiere(Math.min(aktiv + 1, vorschlaege.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); markiere(Math.max(aktiv - 1, 0)); }
    if (e.key === 'Enter' && aktiv >= 0) { e.preventDefault(); setze(vorschlaege[aktiv]); }
    if (e.key === 'Escape') zu();
  });
  feld.addEventListener('blur', zu);
  return {
    setze, get ort() { return ort; },
    // Wer nichts aus der Liste gewählt hat, bekommt den besten Treffer
    async fertig() {
      if (ort || !feld.value.trim()) return ort;
      clearTimeout(uhr);
      const d = await hole(feld.value.trim());
      if (d?.length) setze(d[0]);
      return ort;
    },
  };
}
const von = ortsfeld('von');
const nach = ortsfeld('nach');
const via = ortsfeld('via');

// ---------- Preise ----------

/** Eingetragene Preise dieses Browsers. Bei gemerkten Reisen liegen sie auch in der Merkliste. */
const preise = new Map();
try { for (const [k, p] of Object.entries(JSON.parse(localStorage.getItem('zugsuche-preise')) ?? {})) if (JSON.parse(k)[3] >= inTagen(0) && Number.isFinite(p.betrag)) preise.set(k, p); } catch { /* nichts gespeichert */ }
const preisVon = (reisende) => (k) => preise.get(schluessel(k, reisende)) ?? null;
const preiseZu = (v, reisende) => Object.fromEntries(v.kaeufe.map((k) => [k.nr, preisVon(reisende)(k)]).filter(([, p]) => p));

let kurse = null; let kurseUnterwegs = false;
async function ladeKurse() {
  if (kurse || kurseUnterwegs) return;
  kurseUnterwegs = true;
  try { const r = await fetch('/api/kurse'); if (r.ok) { kurse = await r.json(); frischePreise(); } } catch { /* ohne Kurs steht die Summe je Währung da */ }
  kurseUnterwegs = false;
}

/** Bringt alle Felder und Summen auf den neusten Stand und kennzeichnet je Richtung die günstigste Verbindung. */
function frischePreise() {
  if (!kurse && [...preise.values()].some((p) => p.waehrung !== 'CHF')) ladeKurse();
  document.querySelectorAll('[data-preis]').forEach((e) => e.frische());
  for (const b of new Set([...document.querySelectorAll('.karte-reise')].map((k) => k.parentElement))) {
    const karten = [...b.children].filter((k) => k.summe);
    const beste = guenstigste(karten.map((k) => k.summe()));
    karten.forEach((k, i) => { k.querySelector('.etikett.billig').hidden = i !== beste; });
  }
}
const lebendig = (e, frische) => { e.dataset.preis = ''; e.frische = frische; frische(); return e; };

let sicherung = Promise.resolve();
/** Speichert im Browser und bei jeder gemerkten Reise mit diesem Ticket, eine Änderung nach der anderen. */
function sicherePreis(key) {
  try { localStorage.setItem('zugsuche-preise', JSON.stringify(Object.fromEntries(preise))); } catch { /* ohne Speicher geht es auch */ }
  const lauf = sicherung.then(async () => {
    for (const g of gemerkt.filter((x) => x.verbindung.kaeufe.some((k) => schluessel(k, x.frage.reisende) === key))) {
      gemerkt = await ablage.setzePreise(g.id, preiseZu(g.verbindung, g.frage.reisende));
    }
  });
  sicherung = lauf.catch(() => {});
  return lauf;
}
/** Was in der Merkliste steht, gilt auch hier. So stimmen die Preise auf jedem Gerät. */
function preiseAusMerkliste() {
  const alle = gemerkt.filter((g) => g.preise).flatMap((g) => g.verbindung.kaeufe.map((k) => [schluessel(k, g.frage.reisende), g.preise[k.nr]]));
  for (const [key] of alle) preise.delete(key);
  for (const [key, p] of alle) if (p) preise.set(key, p);
}

let feldnummer = 0;
function preisfeld(k, reisende) {
  const key = schluessel(k, reisende);
  const feld = el('input'); feld.type = 'text'; feld.inputMode = 'decimal'; feld.autocomplete = 'off'; feld.placeholder = 'zum Beispiel 79.90';
  feld.id = `preis-${feldnummer += 1}`;
  const wahl = el('select', '', ...WAEHRUNGEN.map((w) => el('option', '', w))); wahl.setAttribute('aria-label', 'Währung'); wahl.value = waehrungFuer(k);
  const text = el('p', 'klein'); text.id = `${feld.id}-text`; text.setAttribute('role', 'status'); feld.setAttribute('aria-describedby', text.id);
  const name = el('label', '', k.gaLink ? 'Preis im Shop für alle zusammen' : k.personen > 1 ? `Preis im Shop für ${k.personen} Personen` : 'Preis im Shop'); name.htmlFor = feld.id;
  const falsch = (an) => { feld.setAttribute('aria-invalid', String(an)); text.classList.toggle('falsch', an); };
  const nimm = (fertig) => {
    const betrag = betragAus(feld.value);
    if (Number.isNaN(betrag) && !fertig) return;
    falsch(Number.isNaN(betrag));
    if (betrag === null || Number.isNaN(betrag)) preise.delete(key); else preise.set(key, { betrag, waehrung: wahl.value, am: inTagen(0) });
    frischePreise();
    if (Number.isNaN(betrag)) text.textContent = 'Das ist keine Zahl. Gib den Preis so ein: 79.90';
    if (fertig) sicherePreis(key).catch(() => { text.textContent = 'Bei der gemerkten Reise nicht gespeichert. Lade die Seite neu und trag den Preis nochmals ein.'; });
  };
  feld.addEventListener('input', () => nimm(false));
  feld.addEventListener('change', () => nimm(true));
  wahl.addEventListener('change', () => { if (feld.value.trim()) nimm(true); });
  return lebendig(el('div', 'preisfeld', name, el('div', 'preiszeile', feld, wahl), text), () => {
    const p = preise.get(key);
    if (document.activeElement !== feld && feld.getAttribute('aria-invalid') !== 'true') feld.value = p ? p.betrag.toFixed(Number.isInteger(p.betrag) ? 0 : 2) : '';
    if (p) wahl.value = p.waehrung;
    text.textContent = p && p.am !== inTagen(0) ? `Eingetragen am ${datumText(p.am)}. Schau vor dem Kauf nochmals nach.` : '';
  });
}

const euro = (n) => betragText(n, '').trim();
function spannenZeilen(k) {
  const zeilen = (k.spannen ?? []).map((s) => el('p', 'spanne', el('b', '', `${euro(s.von)} bis ${euro(s.bis)} €`),
    ` pro Person${k.zuege.length > 1 ? ` nur für ${s.zug}` : ''}${s.liege ? `, im Liegewagen ${euro(s.liege.von)} bis ${euro(s.liege.bis)} €` : ''}`));
  if (zeilen.length) zeilen.push(el('p', 'klein', `Tiefster und höchster Preis in der 2. Klasse laut SNCF, ohne Aktionen. Stand ${datumText(k.spannen[0].stand)}.`));
  return zeilen;
}

const fuerTickets = (s) => (s.ganz ? (s.noetig === 1 ? '' : s.noetig === 2 ? ' für beide Tickets' : ` für alle ${s.noetig} Tickets`) : ` für ${s.eingetragen} von ${s.noetig} Tickets`);
const summeVon = (v, reisende) => summe(v, preisVon(reisende), kurse);
/** Die Summe auf einen Blick, in der Zeile der Verbindung und in der Merkliste. */
function summenzeile(v, reisende) {
  const e = el('span', 'summe');
  return lebendig(e, () => { const s = summeVon(v, reisende); e.hidden = !s.eingetragen; e.replaceChildren(el('b', '', s.eingetragen ? summenText(s) : ''), fuerTickets(s)); });
}
/** Der Beleg unter den Tickets. */
function kasse(v, reisende) {
  const e = el('div', 'kasse');
  const ohne = [(v.uebernachtung || v.umstiege.some((u) => u.stufe === 'nacht')) && 'das Hotel', v.zubringer.some((z) => !z.hafen && !z.fuss && !z.sbb) && 'die Tickets vor Ort', v.offen && `der Weg ${v.offen.strecke}`].filter(Boolean);
  return lebendig(e, () => {
    const s = summeVon(v, reisende);
    e.hidden = !s.noetig;
    if (!s.eingetragen) { e.replaceChildren(el('p', '', `Trag ${s.noetig > 1 ? 'bei jedem Ticket' : 'oben'} den Preis aus dem Shop ein. ${s.noetig > 1 ? 'Dann siehst du hier, was die ganze Reise kostet, und kannst sie mit den anderen Verbindungen vergleichen.' : 'Dann kannst du diese Verbindung mit den anderen vergleichen.'}`)); return; }
    const klein = [
      !s.ganz && `Es ${s.fehlen.length > 1 ? 'fehlen' : 'fehlt'} noch Ticket ${s.fehlen.join(' und ')}.`,
      s.franken === null ? 'Der Wechselkurs ist gerade nicht erreichbar, darum steht jede Währung einzeln.' : s.umgerechnet && `Umgerechnet mit dem Kurs der Europäischen Zentralbank vom ${datumText(kurse.datum)}. Deine Karte rechnet etwas anders ab.`,
      ohne.length && `Nicht dabei: ${ohne.join(', ')}.`,
    ].filter(Boolean).join(' ');
    e.replaceChildren(el('p', 'total', el('span', '', s.ganz ? 'Zusammen' : 'Bisher'), el('b', '', summenText(s))), klein && el('p', 'klein', klein));
  });
}

// ---------- Darstellung ----------

/** Die Linie zwischen Abfahrt und Ankunft: je Zug ein Stück in der Farbe des Tickets, so lang wie die Fahrt dauert. */
function strich(v) {
  const mitZeichen = (z) => z.faehre || z.schiff || z.bus || z.nacht;
  // Bei vielen Umstiegen, etwa bis Island, liefe die Linie in die Uhrzeit. Dann bekommt nur das Längste ein Zeichen.
  const eng = v.zuege.reduce((n, z) => n + (mitZeichen(z) ? 26 : 6), 12 * v.umstiege.length) > 110;
  const s = el('span', `strich${eng ? ' eng' : ''}`);
  s.setAttribute('aria-hidden', 'true');
  const lang = v.zuege.filter(mitZeichen).sort((a, b) => b.dauerMin - a.dauerMin)[0];
  const besonders = (z) => (eng ? z === lang : mitZeichen(z));
  v.zuege.forEach((z, i) => {
    const stueck = el('span', `stueck ${farbe(v, z.kauf)}${besonders(z) ? ' besonders' : ''}`, (besonders(z) || (!i && !v.zuege.some(besonders))) && zugsymbol(z));
    stueck.style.flexGrow = z.dauerMin;
    s.append(stueck);
    const u = v.umstiege[i];
    if (u) s.append(el('span', `punkt ${u.stufe}`, (u.stufe === 'hotel' || u.stufe === 'halt') && symbol(u.stufe === 'hotel' ? 'bett' : 'via')));
  });
  return s;
}
/** Die Züge als Text. Bei einem einzigen Umstieg steht auch, wo er ist. */
function zugliste(v) {
  const p = el('span', 'zuege');
  v.zuege.forEach((z, i) => {
    if (i) p.append(' · ');
    if (i && v.zuege.length === 2) p.append(el('span', '', z.ab.ort), ' · ');
    p.append(el('span', '', (z.faehre || z.schiff || z.bus || z.nacht) && zugsymbol(z), z.zug));
  });
  return p;
}
const farbe = (v, nr) => (v.kaeufe[nr - 1].shop ? `f${((nr - 1) % 4) + 1}` : 'f0');

function ticket(v, k, reisende) {
  const punkt = (text, klasse) => el('li', klasse, text);
  const nummer = el('i', '', String(k.nr)); nummer.setAttribute('aria-label', `Ticket ${k.nr}:`); nummer.role = 'img';
  const kopf = (text) => el('h4', '', nummer, el('span', '', text));
  const abo = k.abo.map((t) => punkt(t, 'abo'));
  if (k.frei) return el('article', `ticket ohne-kauf ${farbe(v, k.nr)}`, el('div', '', kopf('mit GA nicht nötig'), el('p', 'strecke', `${k.von} – ${k.nach}, ${k.zuege.join(' + ')}`), el('ul', 'punkte', ...abo)));
  const liste = el('ul', 'punkte', ...abo,
    ['dynamisch', 'unbekannt'].includes(k.preisart) && punkt(k.verkauf.text, k.verkauf.stufe),
    punkt(k.preisText), punkt(k.reservierung), ...k.hinweise.map((h) => punkt(h)));
  const links = el('div', '', kopf(k.shop?.name ?? 'Betreiber direkt'),
    el('p', 'strecke', `${k.von} – ${k.nach}, ${k.zuege.join(' + ')}`), liste);
  if (k.shop && !k.belegt) links.append(el('p', 'ungeprueft', k.zuege.length > 1 ? 'Nicht geprüft: ob dieser Shop die ganze Strecke in einem Ticket verkauft.' : 'Nicht geprüft: Diese Verkaufsstelle ist naheliegend, aber nicht durch eine Quelle belegt.'));
  if (k.quellen.length) links.append(el('details', 'quellen', el('summary', '', 'Quellen'), el('ul', '', ...k.quellen.map((q) => el('li', '', link(q.titel, q.url))))));

  const rechts = el('div', 'abriss');
  const url = k.link?.url ?? k.shop?.url ?? (/^https?:\/\//.test(k.betreiberUrl ?? '') ? k.betreiberUrl : null);
  if (url) { const a = link(k.shop ? `Zu ${k.shop.name.replace(/ \(.*/, '')}` : 'Zum Betreiber', url, 'kaufen'); a.append(symbol('hinaus')); rechts.append(a); }
  if (k.faehre && k.link?.art === 'seite') rechts.append(el('p', 'klein', 'Hafen und Datum wählst du dort selbst.'));
  if (k.link && k.link.art !== 'seite') rechts.append(el('p', 'klein', k.link.text ? k.link.text : k.link.art === 'treffer' ? 'Öffnet sich mit deiner Strecke und deinem Datum.' : 'Strecke und Datum sind schon ausgefüllt. Wähl im Shop «nur Hinfahrt» und starte die Suche.'));
  if (k.personen > 1 && !k.link?.personen) rechts.append(el('p', 'klein', `Stell dort ${k.personen} Personen ein.`));
  if (k.preise && !k.preise.url) rechts.append(el('p', 'klein', k.preise.text));
  rechts.append(el('div', 'preis', ...spannenZeilen(k), preisfeld(k, reisende)));
  const kopieren = knopf('Angaben kopieren', async () => {
    const text = `${k.von} nach ${k.nach}, ${datumText(k.datum)}, ${k.personen > 1 ? `${k.personen} Personen, ` : ''}${v.geschaetzt || v.zuege.some((z) => z.vom && z.kauf === k.nr) ? `ungefähr ab ${k.abzeit}` : `ab ${k.abzeit}, ${k.zuege.join(' + ')}`}`;
    try { await navigator.clipboard.writeText(text); kopieren.textContent = 'Kopiert'; } catch { kopieren.textContent = 'Kopieren nicht möglich'; }
    setTimeout(() => { kopieren.textContent = 'Angaben kopieren'; }, 1800);
  });
  rechts.append(el('div', 'knopfreihe', k.gaLink && link(k.gaLink.text, k.gaLink.url, 'nebenknopf'), k.preise?.url && link('Tagespreise zeigen', k.preise.url, 'nebenknopf'), kopieren));
  if (k.preise?.url) rechts.append(el('p', 'klein', `Tagespreise: ${k.preise.text}`));
  if (k.vergleich.length) {
    const p = el('p', 'klein', 'Preis vergleichen bei ');
    k.vergleich.forEach((s, i) => p.append(i ? ' oder ' : '', link(s.name, s.url)));
    rechts.append(p);
  }
  return el('article', `ticket ${farbe(v, k.nr)}`, links, rechts);
}

function reise(v) {
  const ol = el('ol', 'reise');
  const reisetag = (datum) => v.uebernachtung && ol.append(el('li', 'reisetag', `Tag ${tageBis(v.ab.datum, datum) + 1}, ${datumText(datum)}`));
  reisetag(v.ab.datum);
  const zub = (wo) => v.zubringer.filter((z) => z.wo === wo).forEach((z) => ol.append(el('li', 'umstieg', el('b', '', `${z.zug}, ${z.dauerMin} Min.`), z.hafen ? ` ${z.text || `Von ${z.von} nach ${z.nach}.`}` : ` von ${z.von} ${z.fuss ? 'bis' : 'nach'} ${z.nach}.${z.fuss ? '' : z.sbb ? ' Die SBB verkauft meist ein Ticket für die ganze Strecke.' : ' Ticket vor Ort kaufen.'}`)));
  const selbst = (wo) => v.offen?.wo === wo && ol.append(el('li', 'umstieg knapp', el('b', '', `Den Weg ${v.offen.strecke} planst du selbst. `), v.offen.text, ' ', v.offen.quelle && link(v.offen.quelle.titel, v.offen.quelle.url)));
  selbst('Start');
  zub('Start');
  v.zuege.forEach((z, i) => {
    const gleis = z.ab.gleis ? `, Gleis ${z.ab.gleis}` : '';
    const tag = z.an.datum > z.ab.datum ? ` (${datumText(z.an.datum)})` : '';
    const text = el('span', '', el('b', '', z.zug), `${z.richtung ? ` Richtung ${z.richtung}` : ''}, ${amStueck(z.dauer)}${z.bus ? ', Bus' : ''}${z.nacht ? (z.nachtUnklar ? ', fährt über Nacht (ob es Betten gibt, siehst du im Shop)' : ', Nachtzug') : ''}`);
    if (z.hochgerechnet) text.append(el('br'), z.vom ? `Für dein Datum kenne ich den Fahrplan dieser Fähre noch nicht. Die Zeit stammt vom ${datumText(z.vom)} und ist nur ein Richtwert. Kontrollier Tag und Abfahrt im Shop, bevor du etwas kaufst.` : z.faehre ? 'Die Quelle nennt nicht, wie lange dieser Fahrplan gilt. Kontrollier die Abfahrt im Shop, bevor du etwas kaufst.' : 'Fahrplan für dieses Datum noch nicht bestätigt.');
    if (z.ausfall) text.append(el('br'), 'Dieser Zug fällt aus.');
    const zug = el('span', 'zug', zugsymbol(z), text);
    const linie = el('span', 'linie');
    ol.append(el('li', `fahrt ${farbe(v, z.kauf)}`, el('span', 'uhr', z.ab.zeit), linie, el('span', 'halt', `${z.ab.ort}${gleis}`), zug, el('span', 'uhr', z.an.zeit), el('span', 'halt', `${z.an.ort}${tag}`)));
    const u = v.umstiege[i];
    const mitWeg = v.offen?.vorZug === i + 1; // zwischen zwei Häfen
    if (mitWeg) selbst('Mitte');
    if (u?.stufe === 'hotel') {
      const { stadt, naechte } = v.uebernachtung;
      ol.append(el('li', 'umstieg hotel', el('b', '', naechte ? `Unterbruch in ${stadt}, ${mehr(naechte, 'Nacht', 'Nächte')}. ` : `Übernachtung in ${stadt}. `), u.text));
      reisetag(v.zuege[i + 1].ab.datum);
      zub('Nacht');
    } else if (u?.stufe === 'halt') {
      ol.append(el('li', 'umstieg hotel', el('b', '', `Unterbruch in ${v.unterbruch.stadt}, ${amStueck(zeitText(u.minuten))}${u.minuten % 60 ? '' : '.'} `), u.text));
    } else if (u) {
      const h = Math.floor(u.minuten / 60);
      const li = el('li', `umstieg ${u.stufe}`, el('b', '', `${amStueck((h >= 48 ? [`${Math.floor(h / 24)} Tage`, h % 24 && `${h % 24} Std.`] : [h && `${h} Std.`, (u.minuten % 60 || !h) && `${u.minuten % 60} Min.`]).filter(Boolean).join(' '))} ${mitWeg ? 'bis zum nächsten Schiff, dieser Weg eingerechnet' : u.stufe === 'nacht' ? 'Aufenthalt' : 'zum Umsteigen'}. `), u.text);
      u.quellen.forEach((q) => li.append(' ', link(q.titel, q.url)));
      ol.append(li);
    }
  });
  zub('Ziel');
  selbst('Ziel');
  return ol;
}

let kartennummer = 0;
/**
 * Zeiten von einem anderen Tag, weil es für das Reisedatum noch keinen Fahrplan gibt.
 * Züge zählen erst, wenn das Datum weit weg ist: Wenige Wochen voraus stimmt der gleiche Wochentag meist.
 */
function richtwert(v) {
  const schiffe = v.zuege.filter((z) => z.faehre);
  const [zug, schiff] = [Boolean(v.schaetzung?.fern) && schiffe.length < v.zuege.length, schiffe.some((z) => z.vom)];
  if (!zug && !schiff) return null;
  return zug && (schiff || !schiffe.length) ? 'Zeiten nur Richtwert' : zug ? 'Zugzeiten nur Richtwert' : schiffe.length < v.zuege.length ? 'Fährzeiten nur Richtwert' : 'Zeiten nur Richtwert';
}
/** Woher geschätzte Zeiten stammen und ab wann es die echten gibt. was: Züge oder Zeiten */
function schaetzhinweis(r, was) {
  const { fern, echtAb } = r.schaetzung ?? {};
  const [tag, vom] = [datumText(r.datum), datumText(r.geschaetzt)];
  const wieder = (r.aeltere ?? []).map((a) => ` Die Zeiten in ${a.land} stammen vom ${datumText(a.vom)}.`).join('') + (echtAb ? ` Die echten Zeiten gibt es etwa ab dem ${datumText(echtAb)}.` : '');
  return el('p', 'schaetzung', ...(fern
    ? [el('b', '', `Für den ${tag} gibt es noch keinen Zugfahrplan. `), `Du siehst als Richtwert die ${was} vom gleichen Wochentag, dem ${vom}. An deinem Tag können andere Züge fahren.${wieder}`]
    : [el('b', '', 'Fahrplan geschätzt. '), `Für den ${tag} sind noch nicht alle Züge bekannt. Du siehst die ${was} vom gleichen Wochentag, dem ${vom}. Zeiten und Zugnummern können abweichen.${wieder}`]));
}
/** Ein Hotel oder ein gewünschter Unterbruch ist kein Umstieg. */
const umstiegszahl = (v) => v.umstiege.filter((u) => u.stufe !== 'hotel' && u.stufe !== 'halt').length;
const zeitText = (min) => [Math.floor(min / 60) && `${Math.floor(min / 60)} Std.`, (min % 60 || min < 60) && `${min % 60} Min.`].filter(Boolean).join(' ');
/** Wo die Reise unterbrochen ist und wie lange die beiden Teile dauern. */
function haltText(v) {
  const h = v.uebernachtung ?? v.unterbruch;
  return h ? `${v.unterbruch ? 'Unterbruch' : h.naechte > 1 ? `${h.naechte} Nächte` : 'Nacht'} in ${h.stadt}, unterwegs ${h.tage.map(amStueck).join(' und ')}` : null;
}
/** Zeiten, Orte und dazwischen Dauer, Linie und Umstiege. */
function fahrplanzeile(v, frage) {
  const [erster, letzter] = [v.zuege[0], v.zuege.at(-1)];
  // Beginnt oder endet die Reise mit einem Weg ohne Zug, gilt die Zeit am gesuchten Ort
  const ortVon = v.ab.zeit === erster.ab.zeit ? erster.ab.ort : frage.von.name;
  const ortNach = v.an.zeit === letzter.an.zeit ? letzter.an.ort : frage.nach.name;
  const umstiege = umstiegszahl(v);
  return el('span', 'fahrplan',
    el('span', 'ab', el('b', '', v.ab.zeit), el('span', '', ortVon), v.ab.datum !== frage.datum && el('span', '', tagKurz(v.ab.datum))),
    el('span', 'mitte', el('span', '', v.uebernachtung ? (v.uebernachtung.naechte ? `${tageBis(v.ab.datum, v.an.datum) + 1} Tage` : 'zwei Tage') : v.dauer), strich(v), el('span', '', umstiege ? mehr(umstiege, 'Umstieg', 'Umstiege') : v.uebernachtung ? 'ohne Umstieg' : 'direkt')),
    el('span', 'an', el('b', '', v.an.zeit), el('span', '', ortNach), v.an.datum !== v.ab.datum && el('span', '', tagKurz(v.an.datum))));
}
/** Was unten auf dem Billett steht: wie viele Tickets und wo. */
function ticketzeile(v) {
  if (!v.ticketzahl) return el('span', '', el('b', '', 'Kein Ticket nötig'));
  const shops = [...new Set(v.kaeufe.filter((k) => !k.frei).map((k) => k.shop?.name.replace(/ \(.*/, '') ?? 'Betreiber'))];
  return el('span', '', el('b', '', mehr(v.ticketzahl, 'Ticket', 'Tickets')), shops.length === 1 ? (shops[0] === 'Betreiber' ? ' beim Betreiber' : ` bei ${shops[0]}`) : ` in ${shops.length} Shops`);
}
const eckdaten = (v) => {
  const nacht = v.uebernachtung;
  const umstiege = umstiegszahl(v);
  return [haltText(v) ?? v.dauer, umstiege ? mehr(umstiege, 'Umstieg', 'Umstiege') : nacht ? 'ohne Umstieg' : 'direkt', v.ticketzahl ? mehr(v.ticketzahl, 'Ticket', 'Tickets') : 'kein Ticket nötig', ...(v.zuege.some((z) => z.nacht) ? ['mit Nachtzug'] : [])].map((x) => (haltText(v) ? x : amStueck(x))).join(', ');
};
/** Zuerst die Strecke, dann der Kauf mit dem Rat dazu. */
const fahrtUndKauf = (v, reisende) => [el('h3', '', 'So fährst du'), el('div', 'kartenplatz'), reise(v), el('h3', 'kauf', 'So kaufst du'), el('p', 'plan', v.plan), el('div', 'tickets', ...v.kaeufe.map((k) => ticket(v, k, reisende)), kasse(v, reisende))];
/** Bei langen Reisen stehen die Tickets weit unten. */
const zuTickets = (v) => v.ticketzahl > 0 && knopf('Zu den Tickets', (e) => e.target.closest('.inhalt').querySelector('.kauf').scrollIntoView({ block: 'start' }), 'textknopf');

function reisekarte(v, nr, frage) {
  const nacht = v.uebernachtung;
  const etiketten = el('span', 'etiketten', ...v.etiketten.map((t) => el('span', `etikett${t === 'Empfohlen' ? ' haupt' : ''}`, t)), v.warnung && el('span', 'etikett warn', 'Umstieg zu knapp'));
  const naechte = v.umstiege.reduce((n, u) => n + (u.stufe === 'nacht' ? u.naechte ?? 1 : 0), 0);
  if (naechte) etiketten.lastChild.textContent = naechte > 1 ? `${naechte} Übernachtungen nötig` : 'Übernachtung nötig';
  if (v.ab.datum !== frage.datum) etiketten.append(el('span', 'etikett tag', `Abfahrt am ${datumText(v.ab.datum)}`)); // etwa wenn die Fähre erst am nächsten Tag fährt
  const billig = el('span', 'etikett billig', 'Günstigste Tickets'); billig.hidden = true; etiketten.append(billig);
  const wert = richtwert(v); if (wert) etiketten.append(el('span', 'etikett tag', wert));
  if (v.offen) etiketten.append(el('span', 'etikett warn', `ohne ${v.offen.strecke.replace(/^von /, '').replace(' nach ', '–')}`));
  const inhalt = el('div', 'inhalt', el('div', 'plankopf', el('div', 'merken', merkknopf(v, frage), teilknopf(v, frage, inTagen(0))), zuTickets(v)), ...fahrtUndKauf(v, frage.reisende));
  if (nacht && !nacht.naechte) inhalt.append(knopf(`Mehr Verbindungen mit Nacht in ${nacht.stadt}`, () => { mitNacht(false); setzeVia({ ort: nacht.ort, naechte: 1 }); suchen(); }));
  inhalt.id = `inhalt-${kartennummer += 1}`;
  const ruf = el('span', 'ruf');
  const zeile = el('button', 'zeile', etiketten, fahrplanzeile(v, frage), haltText(v) && el('span', 'zuege', haltText(v)), zugliste(v),
    el('span', 'abschnitt', el('span', 'was', ticketzeile(v), summenzeile(v, frage.reisende)), ruf));
  zeile.type = 'button'; zeile.setAttribute('aria-controls', inhalt.id);
  const k = el('article', 'karte-reise', zeile, inhalt);
  k.summe = () => summeVon(v, frage.reisende);
  const stelle = (offen) => { inhalt.hidden = !offen; zeile.setAttribute('aria-expanded', String(offen)); ruf.replaceChildren(offen ? 'Schliessen' : 'Details', symbol('auf')); if (offen) karteIn(inhalt.querySelector('.kartenplatz')); };
  // Je Richtung ist eine Verbindung offen: die, die auf der Karte steht. Die angeklickte Zeile bleibt am Ort.
  k.addEventListener('zuklappen', () => stelle(false));
  zeile.addEventListener('click', () => {
    const [offen, vorher] = [inhalt.hidden, zeile.getBoundingClientRect().top];
    if (offen) for (const andere of k.parentElement.querySelectorAll('.karte-reise')) andere.dispatchEvent(new Event('zuklappen'));
    stelle(offen);
    window.scrollBy(0, zeile.getBoundingClientRect().top - vorher);
    if (offen) karte.zeigeReise(v, frage.von, frage.nach);
  });
  stelle(nr === 0);
  return k;
}

// ---------- Merkliste ----------

let gemerkt = [];
const istGemerkt = (kennung) => gemerkt.some((g) => g.id === kennung);

let ablage = beimDienst; let rolle = null; let rolleUnterwegs = null; let umzug = { umgezogen: 0, geblieben: 0, grund: '' };
/** Ohne Zugang liegen die Reisen in diesem Browser. Das weiss die Seite erst, wenn der Dienst sagt, wer sie benutzt. */
const holeRolle = () => (rolleUnterwegs ??= werBinIch().then(async (r) => {
  rolle = r.rolle;
  if (rolle === 'besuch') ablage = imBrowser(); else if (rolle !== 'lokal') umzug = await zieheUm().catch(() => umzug); // klappt es nicht, bleiben die Reisen im Browser
}).catch((e) => { rolleUnterwegs = null; throw e; }));

/** was: ein Schritt aus ablage.js, zum Beispiel merke oder vergiss */
async function merkAnfrage(was, ...werte) {
  await holeRolle();
  gemerkt = await ablage[was](...werte);
  preiseAusMerkliste();
  zeigeMerkliste();
  frischePreise();
}
const merkFehler = (e) => (e instanceof TypeError ? `Das hat nicht geklappt. ${STILL}` : e.message);

const merkstand = (b) => { const an = istGemerkt(b.dataset.kennung); b.classList.toggle('an', an); b.replaceChildren(symbol('merken'), an ? 'Gemerkt' : 'Reise merken'); b.setAttribute('aria-pressed', String(an)); b.title = an ? 'Nicht mehr merken' : ''; };

function merkknopf(v, frage) {
  const text = el('span', 'klein');
  text.setAttribute('role', 'status');
  const b = knopf('', async () => {
    b.disabled = true;
    const weg = istGemerkt(v.kennung);
    try {
      await (weg ? merkAnfrage('vergiss', v.kennung) : merkAnfrage('merke', { verbindung: v, frage, preise: preiseZu(v, frage.reisende) }));
      text.textContent = weg ? '' : 'Gemerkt. Du findest sie zuoberst unter «Gemerkte Reisen».';
    } catch (e) { text.textContent = merkFehler(e); }
    b.disabled = false;
  });
  b.dataset.kennung = v.kennung;
  merkstand(b);
  return el('div', 'tat', b, text);
}

async function ladeDatei(hole) {
  try {
    const datei = await hole(); const a = el('a'); a.href = URL.createObjectURL(datei); a.download = datei.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
  } catch (e) { merkMelde(merkFehler(e)); }
}

/** Die ganze Reise als Text: am Handy über das Teilen-Menü, sonst in die Zwischenablage. */
function teilknopf(v, frage, stand) {
  const text = el('span', 'klein'); text.setAttribute('role', 'status');
  const b = knopf('', async () => {
    const s = summeVon(v, frage.reisende);
    const inhalt = reisetext(v, frage, { preisVon: preisVon(frage.reisende), gesamt: s.eingetragen ? `${summenText(s)}${fuerTickets(s)}` : '', stand });
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ text: inhalt }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(inhalt);
      text.replaceChildren('Kopiert. Füg den Text in WhatsApp oder in eine E-Mail ein.');
    } catch {
      const t = el('textarea'); t.readOnly = true; t.rows = 6; t.value = inhalt; t.setAttribute('aria-label', 'Reise als Text');
      text.replaceChildren('Kopier den Text von Hand:', t); t.select();
    }
  });
  b.append(symbol('teilen'), 'Reise teilen');
  return el('div', 'tat', b, text);
}

function merkeintrag(g) {
  const v = g.verbindung;
  const personen = v.kaeufe.length ? Object.values({ ...g.frage.reisende }).filter(Number.isInteger).reduce((a, b) => a + b, 0) : 0;
  const vorbei = g.stand.stufe === 'vorbei';
  const inhalt = el('div', 'inhalt'); inhalt.hidden = true; inhalt.id = `inhalt-${kartennummer += 1}`;
  const zeigen = knopf('Fahrt und Tickets zeigen', () => {
    if (!inhalt.childElementCount) inhalt.append(zuTickets(v) || '', ...fahrtUndKauf(v, g.frage.reisende));
    inhalt.hidden = !inhalt.hidden;
    zeigen.textContent = inhalt.hidden ? 'Fahrt und Tickets zeigen' : 'Fahrt und Tickets ausblenden';
    zeigen.setAttribute('aria-expanded', String(!inhalt.hidden));
    if (!inhalt.hidden) { karteIn(inhalt.querySelector('.kartenplatz')); karte.zeigeReise(v, g.frage.von, g.frage.nach); }
  });
  zeigen.setAttribute('aria-controls', inhalt.id); zeigen.setAttribute('aria-expanded', 'false');
  const laut = meldungenAn && !vorbei && el('label', 'haken', el('input'), ' Meldungen zu dieser Reise');
  if (laut) {
    const h = laut.querySelector('input');
    h.type = 'checkbox'; h.checked = !g.stumm;
    h.addEventListener('change', async () => { try { await merkAnfrage('setzeStumm', g.id, h.checked); } catch (e) { h.checked = !h.checked; merkMelde(merkFehler(e)); } });
  }
  let kalender = null;
  if (g.stand.termin) {
    const text = `Kalendereintrag für den ${datumText(g.stand.termin)}`;
    if (ablage.nurHier) kalender = knopf(text, () => ladeDatei(() => ablage.kalender(g)));
    else { kalender = link(text, `/api/gemerkt/${g.id}.ics`, 'nebenknopf'); kalender.removeAttribute('target'); kalender.download = ''; }
  }
  const weg = knopf('Entfernen', async () => {
    try {
      await merkAnfrage('vergiss', g.id);
      merkMelde(`${g.frage.von.name} – ${g.frage.nach.name} ist entfernt.`, knopf('Rückgängig', async () => {
        try { await merkAnfrage('merke', { verbindung: v, frage: g.frage, gemerktAm: g.gemerktAm, preise: preiseZu(v, g.frage.reisende) }); merkMelde(); } catch (e) { merkMelde(merkFehler(e)); }
      }));
    } catch (e) { merkMelde(merkFehler(e)); }
  });
  return el('article', 'gemerkt',
    el('h3', '', `${g.frage.von.name} – ${g.frage.nach.name}${g.frage.via ? ` über ${g.frage.via.ort.name}` : ''}, ${datumText(v.ab.datum)}`),
    el('p', 'eckdaten', [`${v.ab.zeit} – ${v.an.zeit}${v.an.datum > v.ab.datum ? ` am ${datumText(v.an.datum)}` : ''}`, eckdaten(v), ...(personen > 1 ? [`${personen} Personen`] : [])].join(', ')),
    summenzeile(v, g.frage.reisende),
    el('p', `stand ${g.stand.stufe}`, g.stand.text),
    !vorbei && el('p', 'klein', v.geschaetzt || v.zuege.some((z) => z.vom) ? `Der Fahrplan war am ${datumText(g.gemerktAm)} erst geschätzt. Such die Reise vor dem Kauf neu.` : `Fahrplan vom ${datumText(g.gemerktAm)}. Such die Reise vor dem Kauf neu, falls sich Zeiten geändert haben.`),
    laut, el('div', 'taten', !vorbei && reisetagknopf(g), zeigen, kalender, !vorbei && knopf('Neu suchen', () => sucheWieder(g.frage)), !vorbei && teilknopf(v, g.frage, g.gemerktAm), weg), inhalt);
}

// Lässt es sich einschalten, steht das Angebot vor den Reisen, sonst danach
let meldungenAn = false;
const zeigeMeldungen = () => baueMeldungen($('meldungen'), {
  el, knopf, fehlertext: (e) => merkFehler(e),
  geaendert: ({ an, moeglich }) => {
    const richtig = !an && moeglich ? $('meldungen').nextElementSibling === $('merk-reisen') : $('merk-reisen').nextElementSibling === $('meldungen');
    if (!richtig) $('merk-reisen')[!an && moeglich ? 'before' : 'after']($('meldungen'));
    if (an !== meldungenAn) { meldungenAn = an; zeigeMerkliste(); }
  },
});

const merkMelde = (...inhalt) => $('merk-meldung').replaceChildren(...inhalt);
const merklisteOffen = (an) => { $('merkliste').hidden = !an; $('gemerkt-knopf').setAttribute('aria-expanded', String(an)); };

function zeigeMerkliste() {
  $('gemerkt-knopf').hidden = !gemerkt.length;
  $('gemerkt-knopf').replaceChildren(symbol('merken'), el('span', '', String(gemerkt.length)));
  $('gemerkt-knopf').setAttribute('aria-label', `Gemerkte Reisen (${gemerkt.length})`); $('gemerkt-knopf').title = 'Gemerkte Reisen';
  $('merk-reisen').replaceChildren(...gemerkt.map(merkeintrag));
  merkMelde();
  document.querySelectorAll('[data-kennung]').forEach(merkstand);
}

/** Füllt das Formular mit einer früheren Suche und startet sie. */
function sucheWieder(f, { rueckzeit = null, wieder = false } = {}) {
  von.setze(f.von); nach.setze(f.nach);
  $('datum').value = f.datum; $('zeit').value = f.zeit; $('richtung').value = f.ankunft ? 'an' : 'ab';
  $('bus').checked = Boolean(f.bus); $('faehre').checked = Boolean(f.faehre);
  for (const n of ['ohne', 'halbtax', 'ga']) $(`r-${n}`).value = f.reisende?.[n] ?? (n === 'ohne' ? 1 : 0);
  $('rueck').value = rueckzeit ? f.rueckfahrt?.datum ?? '' : '';
  if (rueckzeit) $('rueckzeit').value = rueckzeit;
  for (const n of FILTER) { $(`f-${n}`).value = f.filter?.[n] ?? ''; if ($(`f-${n}`).selectedIndex < 0) $(`f-${n}`).selectedIndex = 0; }
  zeigeFilter();
  mitNacht(f.zwischenhalt === 'auto');
  setzeVia(f.via ?? (f.zwischenhalt?.name ? { ort: f.zwischenhalt, naechte: 1 } : null)); // frühere Reisen mit einer festen Übernachtung
  suchen({ wieder });
}

$('gemerkt-knopf').addEventListener('click', () => { merklisteOffen($('merkliste').hidden); if (!$('merkliste').hidden) $('merkliste').scrollIntoView({ block: 'nearest' }); });

// ---------- Filter ----------

const FILTER = ['nacht', 'umstiege', 'umsteigezeit', 'tickets', 'zuege'];
const zahl = (text) => (text === '' ? null : Number(text));
const filterWerte = () => ({ nacht: $('f-nacht').value, zuege: $('f-zuege').value, umstiege: zahl($('f-umstiege').value), umsteigezeit: zahl($('f-umsteigezeit').value), tickets: zahl($('f-tickets').value) });
const filterText = (f) => [
  { nur: 'nur mit Nachtzug', ohne: 'ohne Nachtzug' }[f.nacht],
  f.umstiege === 0 ? 'direkt' : f.umstiege && `höchstens ${mehr(f.umstiege, 'Umstieg', 'Umstiege')}`,
  f.umsteigezeit && `mindestens ${f.umsteigezeit} Minuten zum Umsteigen`,
  f.tickets && (f.tickets === 1 ? 'nur 1 Ticket' : `höchstens ${f.tickets} Tickets`),
  f.zuege === 'regio' && 'nur Regionalzüge',
].filter(Boolean).join(', ');
function zeigeFilter() {
  $('filter-weg').hidden = !filterText(filterWerte());
  zeigeStand();
}
/** Was in den zugeklappten Teilen des Formulars eingestellt ist. */
const personenText = (r) => [r.ohne && (r.halbtax || r.ga ? `${r.ohne} ohne Abo` : mehr(r.ohne, 'Person', 'Personen')), r.halbtax && `${r.halbtax} mit Halbtax`, r.ga && `${r.ga} mit GA`].filter(Boolean).join(', ');
const wunschText = () => [viaText(), $('nacht').checked && 'Nacht unterwegs', $('bus').checked && 'mit Fernbus', $('faehre').checked && 'mit Fähre', filterText(filterWerte())].filter(Boolean).join(', ');
function zeigeStand() {
  const r = reisende(); const anzahl = r.ohne + r.halbtax + r.ga; const abo = r.halbtax || r.ga;
  const setze = (id, text, laut) => { $(`s-${id}`).textContent = text; $(`s-${id}`).closest('.chip').setAttribute('aria-label', laut ?? text); };
  $('s-datum').textContent = $('datum').value ? tagKurz($('datum').value) : 'Datum';
  setze('zeit', `${$('richtung').value === 'an' ? 'bis' : 'ab'} ${$('zeit').value}`, `${$('richtung').value === 'an' ? 'Ankunft bis' : 'Abfahrt ab'} ${$('zeit').value}`);
  setze('reisende', String(anzahl), `Reisende: ${personenText(r) || 'niemand'}`);
  setze('rueck', $('rueck').value ? `zurück ${tagKurz($('rueck').value)}` : 'Rückfahrt');
  $('rueck-weg').hidden = !$('rueck').value;
  const wunsch = wunschText();
  document.querySelector('[data-fach=rueck]').classList.toggle('leer', !$('rueck').value);
  document.querySelector('[data-fach=wuensche]').classList.toggle('leer', !wunsch || wunsch === viaText());
  $('via-ab-feld').hidden = !haltWerte().naechte; $('via-zurueck-feld').hidden = !$('rueck').value;
  $('s-wuensche').textContent = [abo && personenText(r), $('rueck').value && `Rückfahrt ab ${$('rueckzeit').value}`, wunsch].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase());
}
// Via-Ort: über ihn führt die Reise, auf Wunsch mit Unterbruch
const viaOffen = () => !$('via-feld').hidden;
const haltWerte = () => { const [art, n] = [$('via-dauer').value[0], Number($('via-dauer').value.slice(1))]; return { stunden: art === 's' ? n : 0, naechte: art === 'n' ? n : 0, ab: $('via-ab').value || '08:00' }; };
const haltWort = ({ stunden, naechte }) => (naechte ? mehr(naechte, 'Nacht', 'Nächte') : stunden ? `${mehr(stunden, 'Stunde', 'Stunden')} Unterbruch` : '');
const viaText = () => (viaOffen() && $('via').value.trim() ? [`über ${$('via').value.trim()}`, haltWort(haltWerte())].filter(Boolean).join(', ') : null);
function zeigeVia(an) {
  $('via-feld').hidden = !an; $('via-halt').hidden = !an;
  document.querySelector('.orte').classList.toggle('mit-via', an);
  $('via-knopf').classList.toggle('leer', !an); $('via-knopf').setAttribute('aria-expanded', String(an));
  $('nacht').disabled = an; if (an) $('nacht').checked = false; // beides zusammen geht nicht
  if (!an) { via.setze(null); $('via-dauer').value = ''; $('via-zurueck').checked = false; }
  zeigeStand();
}
/** v: { ort, stunden, naechte, ab, zurueck } oder null */
function setzeVia(v) {
  zeigeVia(Boolean(v));
  if (!v) return;
  via.setze(v.ort);
  const wert = v.naechte ? `n${v.naechte}` : v.stunden ? `s${v.stunden}` : '';
  $('via-dauer').value = wert; if ($('via-dauer').selectedIndex < 0) $('via-dauer').value = '';
  $('via-ab').value = v.ab ?? '08:00'; $('via-zurueck').checked = Boolean(v.zurueck);
  zeigeStand();
}
/** Unter den Knöpfen ist höchstens ein Fach offen. */
function oeffneFach(name) {
  for (const b of document.querySelectorAll('[data-fach]')) { const an = b.dataset.fach === name; $(`w-${b.dataset.fach}`).hidden = !an; b.setAttribute('aria-expanded', String(an)); }
}
/** Nach der Suche schrumpft das Formular auf eine Zeile, damit die Verbindungen sofort sichtbar sind. */
function formular(offen) {
  $('suche').hidden = !offen;
  $('suchzeile').hidden = offen;
  $('suchzeile').setAttribute('aria-expanded', String(offen));
  if (!offen) oeffneFach(null);
}
/** Die Zeile unter dem Kopf: Tag, Zeit, Personen und alles, was sonst eingestellt ist. */
const suchzeile = (teile, dazu = '') => $('suchzeile').replaceChildren(el('span', 'teile', ...teile.map((t) => el('span', '', t)), el('span', 'aendern', 'Ändern')), dazu && el('span', 'dazu', dazu));
function schreibeSuchzeile(f) {
  const { ohne, halbtax, ga } = f.reisende;
  suchzeile([tagKurz(f.datum), `${f.ankunft ? 'an bis' : 'ab'} ${f.zeit}`, mehr(ohne + halbtax + ga, 'Person', 'Personen')],
    [$('rueck').value && `Zurück ${tagKurz($('rueck').value)}`, (halbtax || ga) && personenText(f.reisende), wunschText()].filter(Boolean).join(', '));
}
let filterUhr;
/** Nach einer ersten Suche gilt ein neuer Filter von selbst. Die Pause fasst mehrere Änderungen zusammen. */
function filterGeaendert() {
  zeigeFilter();
  clearTimeout(filterUhr);
  if ($('start').hidden) filterUhr = setTimeout(() => suchen({ offenLassen: true }), 900);
}
function ohneFilter() {
  for (const f of FILTER) $(`f-${f}`).selectedIndex = 0;
  filterGeaendert();
}

// ---------- Reisetag ----------

const heuteIst = () => inTagen(0);
/** Am Tag der Reise und bis zur Ankunft steht der Reisetag zuvorderst. */
const istReisetag = (g) => g.verbindung.ab.datum <= heuteIst() && g.verbindung.an.datum >= heuteIst();
const reisetagknopf = (g) => knopf(istReisetag(g) ? 'Heute unterwegs: Reisetag öffnen' : 'Reisetag und Plan B', () => oeffneReisetag(g), istReisetag(g) ? 'nebenknopf jetzt' : 'nebenknopf');

const reisetag = baueReisetag($('reisetag'), {
  el, knopf, link, symbol, zugsymbol, datumText, farbe, mehr, dienst: () => ablage,
  weiterMit: async (variante, alt) => {
    await merkAnfrage('merke', { verbindung: { ...variante.verbindung, etiketten: [] }, frage: variante.frage });
    const neu = gemerkt.find((g) => g.verbindung.schluessel === variante.verbindung.schluessel);
    if (neu && neu.id !== alt) await merkAnfrage('setzeStumm', alt, false).catch(() => {}); // sonst kämen weiter Meldungen zur verlassenen Reise
    if (neu) oeffneReisetag(neu);
  },
  fehlertext: (e) => merkFehler(e),
});
const zuletzt = () => { try { return localStorage.getItem('zugsuche-reisetag'); } catch { return null; } };
const reisetagWeg = () => { reisetag.halte(); $('reisetag').hidden = true; document.body.classList.remove('unterwegs'); };
function oeffneReisetag(g) {
  suchnummer += 1; document.querySelector('.los').disabled = false;
  $('start').hidden = true; $('wohin').hidden = true; $('zurueck').hidden = true; $('ergebnis').replaceChildren(); melde('');
  document.body.classList.remove('am-start', 'sucht'); document.body.classList.add('unterwegs');
  kopf('Unterwegs nach', g.frage.nach.name, g.frage.nach.name); karteIn($('tageskarte'));
  merklisteOffen(false); $('reisetag').hidden = false;
  reisetag.zeige(g);
  try { localStorage.setItem('zugsuche-reisetag', g.id); } catch { /* ohne Speicher gilt die erste Reise */ }
  karte.zeigeReise(g.verbindung, g.frage.von, g.frage.nach);
  window.scrollTo({ top: 0 }); $('reisetag').querySelector('h2')?.focus({ preventScroll: true });
}

// ---------- Wohin? ----------

let ausflug = null; // { von, daten, grenze, art, offen } der letzten Zielsuche
const stundenText = (n) => mehr(n, 'Stunde', 'Stunden');

async function wohinSuchen() {
  const nr = ++suchnummer;
  const a = await von.fertig();
  if (!a) { formular(true); $('formfehler').textContent = $('von').value.trim() ? `Diesen Ort kenne ich nicht: ${$('von').value.trim()}. Wähl ihn aus der Vorschlagsliste.` : 'Es fehlt der Startort.'; $('von').focus(); return; }
  $('formfehler').textContent = '';
  $('start').hidden = true; $('wohin').hidden = true; $('zurueck').hidden = true;
  reisetagWeg();
  document.body.classList.remove('am-start');
  suchtBild(true); kopf('Wohin ab', a.name); karteIn(null);
  merklisteOffen(false);
  const frage = { von: a, datum: $('datum').value, zeit: $('zeit').value };
  suchzeile([tagKurz(frage.datum), `ab ${frage.zeit}`]);
  formular(false); $('suchzeile').focus({ preventScroll: true });
  window.scrollTo({ top: 0 });
  melde(`Ich suche alle Orte, die du ab ${a.name} mit dem Zug erreichst …`);
  warteBild();
  try {
    const daten = await auftrag('/api/wohin', frage, () => nr === suchnummer);
    if (nr !== suchnummer) return;
    $('ergebnis').replaceChildren();
    if (daten.fehler) { melde(daten.fehler, true); return; }
    ausflug = { von: a, daten, frage, grenze: ausflug?.grenze ?? 8, art: 'alle', offen: new Set() };
    zeigeAusflug();
  } catch {
    if (nr !== suchnummer) return;
    $('ergebnis').replaceChildren();
    melde(`Die Suche hat nicht geklappt. ${STILL}`, true);
  } finally { if (nr === suchnummer) suchtBild(false); }
}

function zeigeAusflug() {
  melde('');
  $('zurueck').hidden = true; $('ergebnis').replaceChildren(); $('wohin').hidden = false;
  const { von: a, daten } = ausflug;
  suchtBild(false); kopf('Wohin ab', a.name, a.name); karteIn($('wohinkarte'));
  const wert = el('output'); const liste = el('div'); const anzahl = el('p', 'klein'); anzahl.setAttribute('role', 'status');
  const regler = el('input'); Object.assign(regler, { type: 'range', min: 1, max: daten.hoechstens, step: 1, value: ausflug.grenze, id: 'wohin-stunden' });
  const name = el('label', '', 'Höchstens unterwegs'); name.htmlFor = regler.id;
  const arten = MERKMALE.map(([art, text]) => { const b = knopf(text, () => { ausflug.art = art; ausflug.offen.clear(); frische(); }, 'art'); b.dataset.art = art; return b; });
  const frische = () => {
    const { grenze, art } = ausflug;
    const wahl = passende(daten.ziele, ausflug);
    wert.value = stundenText(grenze); regler.setAttribute('aria-valuetext', stundenText(grenze));
    for (const b of arten) b.setAttribute('aria-pressed', String(b.dataset.art === art));
    anzahl.textContent = wahl.length ? `${mehr(wahl.length, 'Ziel', 'Ziele')}. Die Zeit zählt ab ${ausflug.frage.zeit} Uhr, samt Warten und Umsteigen.` : 'Dafür habe ich kein Ziel. Gib mehr Zeit oder wähl eine andere Art.';
    liste.replaceChildren(...gruppen(daten.ziele, ausflug).map(gruppe));
    karte.zeigeWohin(a, daten.punkte, wahl, grenze);
  };
  const gruppe = (g) => {
    const bisher = ausflug.offen.has(g.stufe) ? g.ziele : g.ziele.slice(0, 6);
    const e = el('section', 'zeitstufe', el('h3', `w${farbstufe(g.stufe)}`, el('i'), g.von ? `${g.von} bis ${stundenText(g.bis)}` : `Bis ${stundenText(g.bis)}`), el('div', 'ziele', ...bisher.map(zielkarte)));
    if (bisher.length < g.ziele.length) e.append(knopf(`${g.ziele.length - bisher.length} weitere zeigen`, () => { ausflug.offen.add(g.stufe); frische(); }, 'nebenknopf weitere'));
    return e;
  };
  const zielkarte = (z) => {
    const umstiege = z.umstiege ? mehr(z.umstiege, 'Umstieg', 'Umstiege') : 'direkt';
    const spaeter = z.an.datum > daten.datum ? ` am ${datumText(z.an.datum)}` : '';
    const b = el('button', 'zielkarte', el('b', '', z.name), el('span', 'zeit', kurz(z.minuten)), el('span', 'satz', z.text), el('span', 'an', `an ${z.an.zeit}${spaeter}, ${umstiege}`));
    b.type = 'button'; b.addEventListener('click', () => waehleZiel(z));
    for (const [art, vorne] of [['mouseenter', z.name], ['focus', z.name], ['mouseleave', null], ['blur', null]]) b.addEventListener(art, () => karte.hebeZiel(vorne));
    return b;
  };
  let bild = 0;
  regler.addEventListener('input', () => { ausflug.grenze = Number(regler.value); cancelAnimationFrame(bild); bild = requestAnimationFrame(frische); });
  $('wohin').replaceChildren(
    ...(daten.geschaetzt ? [schaetzhinweis(daten, 'Zeiten')] : []),
    el('div', 'wohin-wahl', el('div', 'regler', name, wert), regler, el('div', 'arten', ...arten), anzahl, el('p', 'klein', 'Tipp auf einen Ort, dann suche ich die Verbindung und die Tickets. Fähren sind hier nicht dabei, und die Umsteigezeit kann knapp sein.')),
    liste);
  frische();
}
/** Die letzte Stufe ist immer die dunkelste Farbe, wie auf der Karte. */
const farbstufe = (stufe) => stufe + 4 - stufen(ausflug.grenze).length;

function waehleZiel(z) {
  nach.setze({ art: 'stadt', name: z.name, zusatz: '', land: z.land, lat: z.lat, lon: z.lon, tz: z.tz });
  von.setze(ausflug.von);
  $('datum').value = ausflug.frage.datum; $('zeit').value = ausflug.frage.zeit; $('richtung').value = 'ab';
  suchen({ ausflugsziel: true });
}
$('wohin-los').addEventListener('click', wohinSuchen);
$('zurueck').addEventListener('click', () => {
  suchnummer += 1; document.querySelector('.los').disabled = false;
  suchzeile([tagKurz(ausflug.frage.datum), `ab ${ausflug.frage.zeit}`]);
  formular(false); zeigeAusflug(); window.scrollTo({ top: 0 });
});
/** Auch die Orte auf der Karte lassen sich wählen. */
const zielUnter = (e) => ($('wohin').hidden ? null : karte.zielBei(e.clientX, e.clientY));
$('karte').addEventListener('click', (e) => { const z = zielUnter(e); if (z) waehleZiel(z); });
$('karte').addEventListener('mousemove', (e) => { e.currentTarget.style.cursor = zielUnter(e) ? 'pointer' : ''; });

// ---------- Suchen ----------

const melde = (text, fehler = false) => { $('meldung').textContent = text; $('meldung').classList.toggle('fehler', fehler); };
let suchnummer = 0;
const warteBild = () => $('ergebnis').replaceChildren(...[1, 2, 3].map(() => { const g = el('div', 'geist'); g.setAttribute('aria-hidden', 'true'); return g; }));
const reisende = () => ({ ohne: Number($('r-ohne').value), halbtax: Number($('r-halbtax').value), ga: Number($('r-ga').value) });
const mitNacht = (an) => { if (an && viaOffen()) zeigeVia(false); $('nacht').checked = an; zeigeStand(); };

const warte = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** Wartet, bis die Seite wieder vorne ist: Bei gesperrtem Handy oder in einer anderen App scheitert jede Anfrage. */
const sichtbar = () => new Promise((r) => {
  if (!document.hidden) { r(); return; }
  const da = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', da); r(); } };
  document.addEventListener('visibilitychange', da);
});
/**
 * Startet eine Suche und fragt nach, bis sie fertig ist. Sie läuft beim Dienst weiter, auch wenn die Verbindung zwischendurch abreisst.
 * gilt(): sucht die Seite noch danach? sage(text): was der Dienst gerade tut. Ergebnis null: nicht mehr gefragt.
 */
async function auftrag(pfad, frage, gilt, sage = () => {}) {
  let id = null; let fehlt = 0; let verloren = 0;
  for (;;) {
    try {
      const antwort = id ? await fetch(`/api/auftrag/${id}`, { signal: AbortSignal.timeout?.(20000) })
        : await fetch(pfad, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(frage), signal: AbortSignal.timeout?.(20000) });
      const r = await antwort.json();
      if (antwort.status === 202) { id = r.auftrag; fehlt = 0; if (gilt()) sage(r.stand); } else if (antwort.status === 404 && id && verloren < 4) { id = null; verloren += 1; } else return antwort.ok ? r : { fehler: r.fehler };
    } catch (e) {
      fehlt += 1;
      if (fehlt > 4) throw e;
      await sichtbar();
      await warte(700 * fehlt);
    }
    if (!gilt()) {
      if (id) fetch(`/api/auftrag/${id}`, { method: 'DELETE' }).catch(() => {});
      return null;
    }
  }
}

/** Eine laufende Suche übersteht ein Neuladen der Seite. Einmal, damit nie eine Schleife entsteht. */
const LAEUFT = 'zugsuche-laeuft';
const merkeLauf = (lauf) => { try { if (lauf) sessionStorage.setItem(LAEUFT, JSON.stringify(lauf)); else sessionStorage.removeItem(LAEUFT); } catch { /* ohne Speicher geht es auch */ } };
const beendeLauf = (nr) => { try { if (JSON.parse(sessionStorage.getItem(LAEUFT))?.nr === nr) merkeLauf(null); } catch { /* nichts gemerkt */ } };
function unterbrochen() {
  try {
    const l = JSON.parse(sessionStorage.getItem(LAEUFT));
    return l && !l.wieder && Date.now() - l.seit < 10 * 60e3 && l.frage.datum >= inTagen(0) ? l : null;
  } catch { return null; }
}

async function suchen({ offenLassen = false, ausflugsziel = false, wieder = false } = {}) {
  clearTimeout(filterUhr);
  const nr = ++suchnummer;
  const nachtAn = $('nacht').checked;
  if (viaOffen() && !$('via').value.trim()) zeigeVia(false); // leer gelassen heisst ohne
  const [a, b, c] = await Promise.all([von.fertig(), nach.fertig(), viaOffen() ? via.fertig() : null]);
  const fehlt = !a ? ['von', 'Startort'] : !b ? ['nach', 'Zielort'] : viaOffen() && !c ? ['via', 'Via-Ort'] : null;
  if (fehlt) { formular(true); suchtBild(false); $('ergebnis').replaceChildren(); melde(''); $('formfehler').textContent = $(fehlt[0]).value.trim() ? `Diesen Ort kenne ich nicht: ${$(fehlt[0]).value.trim()}. Wähl ihn aus der Vorschlagsliste.` : `Es fehlt der ${fehlt[1]}.`; $(fehlt[0]).focus(); return; }
  const unterbruch = c ? { ort: c, ...haltWerte(), zurueck: $('via-zurueck').checked } : null;
  const fruehestens = unterbruch?.naechte && $('richtung').value === 'ab' ? tagePlus($('datum').value, unterbruch.naechte) : null;
  if (fruehestens && $('rueck').value && $('rueck').value < fruehestens) {
    formular(true); suchtBild(false); oeffneFach('rueck');
    $('formfehler').textContent = `Mit ${mehr(unterbruch.naechte, 'Nacht', 'Nächten')} in ${c.name} kommst du frühestens am ${datumText(fruehestens)} an. Wähl für die Rückfahrt einen späteren Tag.`; $('rueck').focus(); return;
  }
  $('formfehler').textContent = '';
  const knopfLos = document.querySelector('.los');
  knopfLos.disabled = true;
  const imFormular = $('suche').contains(document.activeElement);
  $('start').hidden = true;
  document.body.classList.remove('am-start');
  merklisteOffen(false);
  reisetagWeg();
  $('wohin').hidden = true; leinwand.style.cursor = '';
  suchtBild(true); kopf(`${a.name} ${c ? `über ${c.name} ` : ''}nach`, b.name); karteIn(null);
  if (!offenLassen) $('zurueck').hidden = !ausflugsziel;
  if (ausflugsziel) $('zurueck').replaceChildren(symbol('zurueck'), `Alle Ziele ab ${ausflug.von.name}`);
  warteBild();
  const rueck = $('rueck').value;
  const frage = {
    von: a, nach: b, datum: $('datum').value, zeit: $('zeit').value, ankunft: $('richtung').value === 'an', bus: $('bus').checked, faehre: $('faehre').checked, filter: filterWerte(),
    reisende: reisende(), zwischenhalt: nachtAn ? 'auto' : null, via: unterbruch, rueckfahrt: rueck ? { richtung: 'hin', datum: rueck } : null,
  };
  zeigeStand();
  schreibeSuchzeile(frage);
  if (!offenLassen) {
    formular(false);
    if (imFormular) $('suchzeile').focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }
  const wege = [frage];
  if (rueck) wege.push({ ...frage, via: unterbruch?.zurueck ? unterbruch : null, von: b, nach: a, datum: rueck, zeit: $('rueckzeit').value, ankunft: false, rueckfahrt: { richtung: 'zurueck', datum: rueck } });
  try { localStorage.setItem('zugsuche', JSON.stringify({ von: a, nach: b, reisende: frage.reisende })); } catch { /* ohne Speicher geht es auch */ }
  const gefunden = [];
  const gilt = () => nr === suchnummer;
  merkeLauf({ nr, frage, rueckzeit: $('rueckzeit').value, seit: Date.now(), wieder });
  try {
    for (const [i, w] of wege.entries()) {
      karte.zeigeWunsch(w.von, w.nach, true);
      const was = w.via ? (i ? 'Ich suche die Rückfahrt.' : '') : `Ich suche ${i ? 'die Rückfahrt ' : ''}${w.von.name} – ${w.nach.name} …`; // mit Via nennt der Dienst die Teilstrecke
      melde(was || `Ich suche ${w.von.name} – ${w.via.ort.name} …`);
      const seit = Date.now();
      const r = await auftrag('/api/suche', w, gilt, (stand) => melde([was, stand, Date.now() - seit > 9000 && 'Du kannst das Handy weglegen, die Suche läuft weiter.'].filter(Boolean).join(' ')));
      if (!gilt()) return;
      if (!i || r.fehler) $('ergebnis').replaceChildren();
      if (r.fehler) { melde(r.fehler, true); karte.zeigeWunsch(w.von, w.nach); return; }
      if (!r.verbindungen.length) karte.zeigeWunsch(w.von, w.nach);
      gefunden.push(r);
      if (!rueck) { zeige(r, $('ergebnis'), melde, i, w); continue; }
      const teil = el('section', 'richtung', el('h2', '', `${i ? 'Rückfahrt' : 'Hinfahrt'} ${r.von} – ${r.nach}`));
      $('ergebnis').append(teil);
      zeige(r, teil, (text) => teil.append(el('p', 'meldung', text)), i, w);
    }
    if (rueck) hinUndZurueck(gefunden);
    if (gefunden[0].verbindungen.length) karte.zeigeReise(gefunden[0].verbindungen[0], a, b);
  } catch {
    if (nr !== suchnummer) return;
    $('ergebnis').replaceChildren();
    karte.zeigeWunsch(a, b);
    melde(`Die Suche hat nicht geklappt. ${STILL}`, true);
  } finally {
    if (gilt()) { knopfLos.disabled = false; suchtBild(false); stadtImKopf(b.name); }
    beendeLauf(nr);
  }
}

function hinUndZurueck([hin, zurueck]) {
  const [a, b] = [hin.verbindungen[0], zurueck.verbindungen[0]];
  melde(a && b ? 'Hin- und Rückfahrt gefunden. Gleiche Farbe heisst gleiches Ticket.' : !a && !b ? 'Für beide Richtungen finde ich nichts.' : `Nur die ${a ? 'Hinfahrt' : 'Rückfahrt'} gefunden.`);
  if (!a || !b) return;
  const sprung = link('Zur Rückfahrt', '#rueckfahrt'); sprung.removeAttribute('target');
  $('ergebnis').children[1].id = 'rueckfahrt';
  $('ergebnis').prepend(el('p', 'hinweis', el('b', '', 'Für die beiden empfohlenen Verbindungen: '), `${rueckplan(a, b)} Auf dem Kontinent kosten hin und zurück meist gleich viel wie zwei einzelne Tickets, laut `, link('Seat61', 'https://www.seat61.com/european-train-tickets-online.htm'), '. ', sprung));
}

/** Woran es liegt, wenn nichts fährt, und was stattdessen geht: [Satz, Knopf, was er tut]. */
function warumNichts(r, richtung) {
  const l = r.luecke;
  const linie = `${l.reederei} ${l.von}–${l.nach}`;
  if (l.art === 'pause') {
    const suchtag = l.suchtag < inTagen(0) ? inTagen(0) : l.suchtag;
    return [`Um den ${datumText(r.datum)} fährt kein Schiff. Das nächste nach meinem Fahrplan: ${linie} am ${datumText(l.ab)}${l.bis ? `, danach regelmässig bis ${datumText(l.bis)}` : ''}.`, `Ab ${datumText(suchtag)} suchen`, () => {
      $(richtung ? 'rueck' : 'datum').value = suchtag; $(richtung ? 'rueckzeit' : 'zeit').value = '07:00';
      if (!richtung) { $('richtung').value = 'ab'; if ($('rueck').value && $('rueck').value < suchtag) $('rueck').value = ''; }
      suchen();
    }];
  }
  if (l.art === 'vorbei') return [`Um den ${datumText(r.datum)} kenne ich kein Schiff. Mein Fahrplan für ${linie} endet am ${datumText(l.bis)}.`];
  if (l.art === 'ohne') return [`Zwischen ${l.von} und ${l.nach} fährt ${l.reederei}, aber ich kenne die Zeiten nicht. Schau dort nach und such dann den Weg bis zum Hafen.`];
  if (l.art === 'keins') return [`Für ${l.ort} steht noch keine Fähre in meinem Fahrplan. Darum finde ich keinen Weg ohne Flug.`];
  return [`${l.start ? 'Ab' : 'Bis'} ${l.ort} finde ich am ${datumText(r.datum)} weder Bus noch Schiff. Der Fahrplandienst kennt nicht alle kleinen Linien, und manche fahren nur im Sommer.`, `${l.start ? 'Ab' : 'Bis'} ${l.stadt.name} suchen`, () => {
    ((l.start ? 1 : 0) === (richtung ? 1 : 0) ? nach : von).setze(l.stadt);
    suchen();
  }];
}

/** Zeigt eine Richtung im Behälter erg. sage: wohin die Meldung geht, richtung: 0 hin, 1 zurück, frage: womit gesucht wurde. */
function zeige(r, erg, sage, richtung, frage) {
  const { geschaetzt } = r;
  for (const v of r.verbindungen) { v.geschaetzt = geschaetzt; v.schaetzung = r.schaetzung ?? null; }
  const ganzerTag = r.filter.nacht === 'nur' || r.zwischenhalt || r.via?.naechte;
  const nurNacht = r.filter.nacht === 'nur';
  const blaettern = (frueher, spaeter) => el('div', 'blaettern', knopf(frueher, () => verschiebe(ganzerTag ? -24 : -5, richtung)), knopf(spaeter, () => verschiebe(ganzerTag ? 24 : 5, richtung)));
  const andererTag = () => blaettern(ganzerTag ? 'Einen Tag früher' : 'Früher suchen', ganzerTag ? 'Einen Tag später' : 'Später suchen');
  if (!r.verbindungen.length && r.via) {
    const l = r.luecke?.art === 'pause' ? r.luecke : null;
    sage(r.via.fehlt === 'passt' ? `Über ${r.via.name} finde ich am ${datumText(r.datum)} nichts, das ${r.gefiltert ? `zu deinen Filtern passt: ${filterText(r.filter)}` : 'zeitlich zusammenpasst'}.`
      : `Von ${r.via.strecke[0]} nach ${r.via.strecke[1]} finde ich an diesen Tagen nichts.${l ? ` Das nächste Schiff nach meinem Fahrplan: ${l.reederei} ${l.von}–${l.nach} am ${datumText(l.ab)}.` : ''}`);
    const wege = andererTag();
    wege.prepend(knopf(`Ohne ${r.via.name} suchen`, () => { zeigeVia(false); suchen(); }));
    erg.append(wege);
    return;
  }
  if (!r.verbindungen.length && r.zwischenhalt) {
    sage(r.zwischenhalt.auto ? `Für den ${datumText(r.datum)} finde ich keine Reise von ${r.von} nach ${r.nach} mit einer Nacht unterwegs. Gib unter «Via» selbst einen Ort ein oder such ohne.`
      : `Mit einer Nacht in ${r.zwischenhalt.stadt} finde ich am ${datumText(r.datum)} nichts, das in zwei Tagen geht. Versuch einen anderen Ort oder lass das Feld leer.`);
    const wege = andererTag();
    wege.prepend(knopf('Ohne Übernachtung suchen', () => { mitNacht(false); suchen(); }));
    erg.append(wege);
    return;
  }
  if (!r.verbindungen.length && r.luecke && !(r.gefiltert && r.luecke.art === 'ort')) {
    const [satz, titel, tu] = warumNichts(r, richtung);
    sage(satz);
    if (r.luecke.url) erg.append(el('p', 'hinweis', link(`${r.luecke.reederei} öffnen`, r.luecke.url)));
    if (titel) erg.append(el('div', 'blaettern', knopf(titel, tu)));
    return;
  }
  if (!r.verbindungen.length && r.gefiltert) {
    sage(`Mit diesen Filtern finde ich am ${datumText(r.datum)} nichts von ${r.von} nach ${r.nach}: ${filterText(r.filter)}.${nurNacht ? ' Nicht jeder Nachtzug fährt täglich. Versuch auch den Tag davor oder danach.' : ''}`);
    const wege = andererTag();
    wege.prepend(knopf('Ohne Filter suchen', ohneFilter));
    erg.append(wege);
    return;
  }
  const vorschlag = () => el('div', 'hinweis', el('b', '', 'Lange Reise. '), 'Mit einer Übernachtung unterwegs verteilst du sie auf zwei Tage und fährst nur am Tag.', knopf('Mit Übernachtung suchen', () => { mitNacht(true); suchen(); }));
  if (!r.verbindungen.length) {
    sage('Dafür finde ich keine Verbindung, auch nicht mit Fernbus oder Fähre. Versuch ein anderes Datum oder einen grösseren Ort in der Nähe. In Albanien, Serbien und Belarus fehlen dem Fahrplandienst fast alle Züge.');
    if (!r.meer) erg.append(vorschlag());
    return;
  }
  const n = r.verbindungen.length;
  const mitHalt = r.zwischenhalt || haltWort(r.via ?? {});
  sage(`${mehr(n, mitHalt ? 'Reise' : 'Verbindung', mitHalt ? 'Reisen' : 'Verbindungen')}${r.zwischenhalt ? ' mit einer Nacht unterwegs' : r.via ? ` über ${r.via.name}${haltWort(r.via) ? `, ${haltWort(r.via)}` : ''}` : ''}${r.gefiltert ? `, gefiltert: ${filterText(r.filter)}` : ''}.${$('rueck').value ? '' : ' Gleiche Farbe heisst gleiches Ticket.'}`);
  if (r.ohneHotel) erg.append(el('p', 'schaetzung', el('b', '', 'Mit einer Nacht im Hotel geht es nicht. '), `Von ${r.von} nach ${r.nach} finde ich nichts, das in zwei Tagen mit Fahrten nur am Tag geht. Du siehst darum die Verbindungen ohne Hotel, meist mit Nachtfahrten.`));
  const lage = r.nurFaehre ? ['Ohne Fähre geht es nicht. ', 'Die Fährzeiten stammen aus einer eigenen Tabelle. Kontrollier sie im Shop der Reederei, bevor du etwas kaufst.']
    : r.meer ? ['Eine durchgehende Bahnlinie gibt es hier nicht. ', 'Du siehst Verbindungen mit Fähre und, wo es sie gibt, mit Fernbus. Die Fährzeiten stammen aus einer eigenen Tabelle. Kontrollier sie im Shop der Reederei, bevor du etwas kaufst.']
    : r.ersatzBus && !r.bus ? ['Nur mit der Bahn geht es nicht. ', r.zwischenhalt ? 'Darum ist für ein Teilstück ein Fernbus dabei.' : 'Darum sind Busse und, wo sinnvoll, Fähren dabei.']
    : r.linienbus && r.verbindungen.some((v) => v.zuege.some((z) => z.linienbus || z.schiff)) ? ['Mit Bus oder Schiff bis ans Ziel. ', 'Auf dem Land fahren sie oft nur ein paar Mal am Tag und am Wochenende seltener. Kontrollier die Zeiten kurz vor der Reise.'] : null;
  const schiffRichtwert = r.verbindungen.some((v) => v.zuege.some((z) => z.vom));
  const ungewiss = 'Nicht jeder Fährfahrplan, den ich kenne, reicht bis zu deinem Datum. Wo «nur Richtwert» steht, stammt die Zeit von einem anderen Tag. Das Schiff kann an anderen Tagen und zu anderen Zeiten fahren.';
  if (lage) erg.append(el('p', 'schaetzung', el('b', '', lage[0]), lage[1], schiffRichtwert && ` ${ungewiss}`));
  else if (schiffRichtwert) erg.append(el('p', 'schaetzung', el('b', '', 'Fährzeiten nur als Richtwert. '), ungewiss));
  if (geschaetzt && r.verbindungen.some((v) => v.zuege.some((z) => !z.faehre))) { const p = schaetzhinweis(r, 'Züge'); p.append(' Die Verkaufstermine gelten schon für dein Reisedatum.'); erg.append(p); }
  if (!richtung && r.reisende.anzahl > 1 && r.verbindungen[0].kaeufe.some((k) => !k.frei && k.preisart === 'dynamisch')) {
    erg.append(el('p', 'hinweis', el('b', '', `Für ${r.reisende.anzahl} Personen. `), 'Günstige Tickets sind begrenzt. Schau im Shop auch den Preis für eine einzelne Person an: Ist er pro Kopf tiefer, kannst du die Tickets einzeln kaufen.'));
  }
  const beste = r.verbindungen[0];
  const lang = !beste.zuege.some((z) => z.nacht) && (beste.dauerMin > 13 * 60 || beste.zuege.some((z) => z.bus && z.dauerMin > 240)) || beste.umstiege.some((u) => u.stufe === 'nacht');
  if (lang && !r.ohneHotel && !r.zwischenhalt && !r.via && !r.meer && !nurNacht) erg.append(vorschlag());
  erg.append(...r.verbindungen.map((v, i) => reisekarte(v, i, frage)));
  frischePreise();
  erg.append(ganzerTag ? andererTag() : blaettern('Frühere Verbindungen', 'Spätere Verbindungen'));
}

function verschiebe(stunden, richtung) {
  const [tag, uhr] = richtung ? ['rueck', 'rueckzeit'] : ['datum', 'zeit'];
  const t = new Date(`${$(tag).value}T${$(uhr).value}:00Z`);
  t.setUTCHours(t.getUTCHours() + stunden);
  $(tag).value = t.toISOString().slice(0, 10);
  $(uhr).value = t.toISOString().slice(11, 16);
  suchen();
}

// ---------- Karte ----------

const kartenblatt = $('kartenblatt');
const leinwand = $('karte'); // festhalten: ohne Ort steht die Karte nicht im Dokument
let kartenort = null;
/** Wo die Karte steht: breit neben der Liste, schmal in der offenen Verbindung. Ohne Ort zeigt sie schmal nichts. */
function karteIn(ort) {
  kartenort = ort;
  const start = document.body.classList.contains('am-start');
  if (breit.matches && !start) document.body.prepend(kartenblatt); else if (ort) ort.append(kartenblatt); else kartenblatt.remove();
  kartenblatt.hidden = false;
  kartenblatt.classList.toggle('daneben', breit.matches && !start);
}
const karte = baueKarte(leinwand, () => {
  const [b, h] = [kartenblatt.clientWidth, kartenblatt.clientHeight];
  const rand = b > 700 ? 110 : $('wohin').hidden ? 52 : 30;
  return { x: rand, y: 40, b: Math.max(b - 2 * rand, 80), h: Math.max(h - 76, 80) };
});
new ResizeObserver(() => karte.passe()).observe(kartenblatt);
breit.addEventListener('change', () => karteIn(kartenort?.isConnected ? kartenort : null));

/** Zurück zum Anfang, mit den Angaben der letzten Suche im Formular. */
function zurStartseite() {
  suchnummer += 1; clearTimeout(filterUhr); merkeLauf(null);
  document.querySelector('.los').disabled = false; $('formfehler').textContent = '';
  reisetagWeg(); suchtBild(false); melde('');
  $('ergebnis').replaceChildren(); $('wohin').hidden = true; $('zurueck').hidden = true;
  document.body.classList.add('am-start'); karteIn(null); kopf();
  formular(true); $('start').hidden = false; merklisteOffen(gemerkt.length > 0);
  window.scrollTo({ top: 0 });
}
$('heim').addEventListener('click', zurStartseite);

$('nacht').addEventListener('change', () => mitNacht($('nacht').checked));
$('via-knopf').addEventListener('click', () => { zeigeVia(!viaOffen()); if (viaOffen()) $('via').focus(); });
$('via-weg').addEventListener('click', () => { zeigeVia(false); $('via-knopf').focus(); });
for (const id of ['via', 'via-dauer', 'via-ab', 'via-zurueck']) $(id).addEventListener('change', zeigeStand);
for (const id of ['datum', 'zeit', 'richtung', 'rueck', 'rueckzeit', 'r-ohne', 'r-halbtax', 'r-ga', 'bus', 'faehre']) $(id).addEventListener('change', zeigeStand);
for (const b of document.querySelectorAll('[data-fach]')) b.addEventListener('click', () => oeffneFach(b.getAttribute('aria-expanded') === 'true' ? null : b.dataset.fach));
$('rueck-weg').addEventListener('click', () => { $('rueck').value = ''; oeffneFach(null); zeigeStand(); });
$('suchzeile').addEventListener('click', () => { formular(true); $('von').focus({ preventScroll: true }); });
zeigeVia(false); mitNacht($('nacht').checked); // der Browser stellt nach dem Neuladen manchmal alte Werte wieder her
for (const f of FILTER) $(`f-${f}`).addEventListener('change', filterGeaendert);
$('filter-weg').addEventListener('click', ohneFilter);
zeigeFilter(); // der Browser stellt nach dem Neuladen manchmal alte Werte wieder her
$('suche').addEventListener('submit', (e) => { e.preventDefault(); suchen(); });
$('tauschen').addEventListener('click', async () => { const [a, b] = await Promise.all([von.fertig(), nach.fertig()]); von.setze(b); nach.setze(a); });

$('datum').min = inTagen(0);
$('datum').max = inTagen(365);
$('datum').value = inTagen(21);
$('rueck').min = inTagen(0);
$('rueck').max = inTagen(365);
for (const [start, ort, zusatz] of IDEEN) {
  const b = knopf('', () => { von.setze(null); nach.setze(null); $('von').value = start; $('nach').value = ort; suchen(); }, 'beispiel');
  b.append(stadtbild(bildFuer(ort)), el('b', '', ort), el('span', '', `ab ${start}${zusatz}`));
  $('beispiele').append(b);
}
try { const alt = JSON.parse(localStorage.getItem('zugsuche')); if (alt?.von && alt?.nach) { von.setze(alt.von); nach.setze(alt.nach); } for (const f of ['ohne', 'halbtax', 'ga']) if (Number.isInteger(alt?.reisende?.[f])) $(`r-${f}`).value = alt.reisende[f]; } catch { /* nichts gespeichert */ }
/** Aus einer Meldung: /?reise=<id> öffnet den Reisetag, /?gemerkt=<id> die Merkliste bei dieser Reise. */
function oeffneAusMeldung(suche) {
  const p = new URLSearchParams(suche);
  const g = gemerkt.find((x) => x.id === (p.get('reise') ?? p.get('gemerkt')));
  if (!g) { merklisteOffen(gemerkt.length > 0); return; }
  if (p.has('reise')) { oeffneReisetag(g); return; }
  merklisteOffen(true);
  $('merk-reisen').children[gemerkt.indexOf(g)].scrollIntoView({ block: 'start' });
}
const ausMeldung = /[?&](reise|gemerkt)=/.test(location.search) ? location.search : null;
if (ausMeldung) history.replaceState(null, '', '/');
navigator.serviceWorker?.addEventListener('message', (e) => { if (typeof e.data?.oeffne === 'string' && /[?&](reise|gemerkt)=/.test(e.data.oeffne)) merkAnfrage('alle').then(() => oeffneAusMeldung(e.data.oeffne.split('?')[1])).catch((x) => merkMelde(merkFehler(x))); });

const SAFARI = /^((?!chrome|chromium|crios|fxios|edgios|android).)*safari/i.test(navigator.userAgent);
const alsApp = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
/** Meldungen gibt es nur für Eingeladene. Bei allen anderen steht da, wo die Reisen liegen. */
/** Im Fuss steht nur, was noch etwas bringt: Wer die App oder ein Konto schon hat, sieht das an dieser Stelle. */
function zeigeFuss() {
  $('fuss-app').hidden = alsApp;
  if (!['betreiber', 'konto', 'gast'].includes(rolle)) return;
  const [titel, satz] = rolle === 'betreiber' ? ['Zugang', 'Einladungen, Abfragen und Fährzeiten'] : [rolle === 'konto' ? 'Dein Konto' : 'Dein Zugang', 'Abmelden oder löschen'];
  $('fuss-konto').href = '/zugang';
  $('fuss-konto').querySelector('span').replaceChildren(el('b', '', titel), ` ${satz}`);
}
zeigeFuss(); // ob es schon als App läuft, ist gleich klar
function zeigeRolle() {
  zeigeFuss();
  const WAR_DRIN = 'zugsuche-betreiber';
  try {
    if (['betreiber', 'konto', 'gast'].includes(rolle)) localStorage.setItem(WAR_DRIN, rolle);
    const war = rolle === 'besuch' && localStorage.getItem(WAR_DRIN);
    if (war) $('start').prepend(el('p', 'hinweis', el('b', '', 'Du bist nicht mehr angemeldet. '), 'Deine gemerkten Reisen siehst du erst wieder nach der Anmeldung. ', Object.assign(el('a', '', 'Neu anmelden'), { href: `${['konto', 'gast'].includes(war) ? '/anmelden' : '/betreiber'}${ausMeldung ?? ''}` })));
  } catch { /* ohne Speicher gibt es keinen Hinweis */ }
  const wo = [];
  if (umzug.umgezogen) wo.push(umzug.umgezogen === 1 ? 'Eine Reise aus diesem Browser liegt jetzt in deinem Konto.' : `${umzug.umgezogen} Reisen aus diesem Browser liegen jetzt in deinem Konto.`);
  if (umzug.geblieben) wo.push(`${umzug.geblieben === 1 ? 'Eine Reise liegt' : `${umzug.geblieben} Reisen liegen`} noch nur in diesem Browser. ${umzug.grund}`);
  if (rolle === 'besuch') wo.push(`Diese Reisen liegen nur in diesem Browser.${SAFARI && !alsApp ? ' Safari löscht sie, wenn du die Seite eine Woche lang nicht benutzt. In der App auf dem Home-Bildschirm bleiben sie.' : ''}`);
  if (['besuch', 'konto'].includes(rolle)) $('meldungen').hidden = true; else zeigeMeldungen();
  const satz = el('p', 'klein ablageort', wo.join(' '));
  if (rolle === 'besuch' && SAFARI && !alsApp) satz.append(' ', Object.assign(el('a', '', 'So legst du sie an'), { href: '/anleitung#app' }), '.');
  if (satz.textContent) $('merk-reisen').after(satz);
  if (rolle === 'besuch') satz.after(Object.assign(el('a', 'nebenknopf', 'Auf allen Geräten speichern'), { href: '/anmelden?neu' }));
}
holeRolle().then(zeigeRolle, () => {}); // scheitert es, steht der Grund bei der Merkliste
merkAnfrage('alle').then(() => {
  if (ausMeldung) { oeffneAusMeldung(ausMeldung); return; }
  if ($('start').hidden) return;
  // Wer mit Plan B weiterreist, hat zwei Reisen an diesem Tag. Es gilt die zuletzt geöffnete.
  const heutige = gemerkt.filter(istReisetag);
  const heute = heutige.find((g) => g.id === zuletzt()) ?? heutige[0];
  if (heute) oeffneReisetag(heute); else merklisteOffen(gemerkt.length > 0);
}).catch((e) => { merkMelde(merkFehler(e)); merklisteOffen(true); });
zeigeStand();
const lauf = ausMeldung ? null : unterbrochen();
if (lauf) sucheWieder(lauf.frage, { rueckzeit: lauf.rueckzeit, wieder: true });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => karte.passe());
