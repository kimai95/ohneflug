// Macht aus den rohen Verbindungen des Fahrplandienstes eine Kaufempfehlung.
import { landVon, distanzKm } from './land.mjs';
import { ortszeit, ortszeitNachUtc, minutenZwischen, tageZwischen, datumPlus, datumText, dauerText } from './zeit.mjs';
import { produktVon, SHOPS, TRAINLINE, QUELLEN, imAjc } from './regeln.mjs';
import { transferMin, VONBORD_MIN } from './faehren.mjs';
import { shoplink, faehrlink, tagespreise, RUECKFAHRKARTE } from './shoplinks.mjs';
import { aboFuer, EINE_PERSON } from './reisende.mjs';
import { faehrtDurchDieNacht } from './filter.mjs';
import { spanneVon } from './preise.mjs';
import { SCHLAF_MIN, nachtsWach } from './naechte.mjs';

const WOCHENTAG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const runde = (grad) => Math.round(grad * 1000) / 1000;
const istBus = (z) => ['COACH', 'BUS'].includes(z.modus);
const NAHVERKEHR = new Set(['SUBWAY', 'TRAM', 'BUS', 'FUNICULAR', 'AERIAL_LIFT', 'FERRY', 'TRANSFER', 'OTHER']);
const grosseFaehre = (a) => a.modus === 'FERRY' && (Boolean(a.faehre) || (a.dauerMin >= 45 && distanzKm(a.von, a.nach) >= 20));
const STADT_KM = 8;
const WECHSEL_KM = 0.4; // ab dieser Distanz gilt ein Umstieg als Bahnhofswechsel

// ---------- Namen ----------

export function bahnhofName(name = '') {
  let n = name.replace(/\s+Hall[\s\d\-–&]+$/i, '').replace(/^S\+U\s+/, '').replace(/^Estación de tren\s+/i, '').replace(/,\s*Hauptbahnhof/, ' Hauptbahnhof').replace(/Zuerich/g, 'Zürich').trim();
  if (n.length > 3 && n === n.toUpperCase()) {
    n = n.toLowerCase().replace(/(^|[\s\-'(.])(\p{L})/gu, (_, a, c) => a + c.toUpperCase());
    n = n.replace(/Zuerich/g, 'Zürich').replace(/\bHb\b/g, 'HB').replace(/\bSbb\b/g, 'SBB').replace(/\)\s*hbf\b/i, ') Hbf').replace(/\bHbf\.$/, 'Hbf').replace(/\b(Di|De|Del|Della|Da|La|Le)\b(?!$)/g, (w) => w.toLowerCase());
  }
  return n;
}

// In den deutschen Daten heisst der Nightjet nach seiner Linie («20N») und gilt als gewöhnlicher Fernzug. Die Zugnummer steht daneben.
const nightjetNummer = (leg) => (/^\d{1,2}N$/.test(leg.routeShortName || '') && /österreichische bundesbahnen|öbb|oebb/i.test(leg.agencyName || '') ? Number(leg.tripShortName) || null : null);

export function zugName(leg) {
  if (nightjetNummer(leg)) return `NJ ${nightjetNummer(leg)}`;
  const roh = (leg.displayName || leg.routeShortName || leg.tripShortName || '').trim();
  const kurz = roh.replace(/\s*\([^)]*\d[^)]*\)\s*$/, '');
  if (istBus({ modus: leg.mode }) && /^\p{L}{0,2}\d{1,4}\p{L}?$/u.test(kurz)) return `Bus ${kurz}`;
  if (leg.mode === 'AERIAL_LIFT' || leg.mode === 'FUNICULAR') return leg.mode === 'FUNICULAR' ? 'Standseilbahn' : 'Seilbahn'; // im Fahrplan steht nur eine Nummer
  if (leg.mode === 'FERRY' && !leg.faehre) return `Fähre ${leg.agencyName || kurz}`.trim(); // im Fahrplan steht oft nur «Færge»
  if (/^\d+$/.test(kurz) && leg.agencyName && leg.agencyName.length < 14) return `${leg.agencyName} ${kurz}`;
  return kurz || leg.agencyName || 'Zug';
}

export const zugNummer = (z) => (z.match(/\d{1,6}(?!.*\d)/) || [''])[0].replace(/^0+/, '');

// ---------- Rohdaten ordnen ----------

function ort(place) {
  return { name: bahnhofName(place.name), lat: place.lat, lon: place.lon, tz: place.tz, land: landVon(place) };
}

function abschnittVon(leg) {
  const von = ort(leg.from);
  const nach = ort(leg.to);
  const a = {
    modus: nightjetNummer(leg) ? 'NIGHT_RAIL' : leg.mode, zug: zugName(leg), betreiber: leg.agencyName || '', betreiberUrl: leg.agencyUrl || '',
    richtung: leg.headsign ? bahnhofName(leg.headsign) : '', von, nach, ab: leg.scheduledStartTime || leg.startTime, an: leg.scheduledEndTime || leg.endTime,
    gleisAb: leg.from.scheduledTrack || leg.from.track || '', hochgerechnet: Boolean(leg.loopedCalendarSince) || leg.gesichert === false, vom: leg.vom ?? null, ausfall: Boolean(leg.cancelled), faehre: leg.faehre ?? null, hinweis: leg.hinweis ?? '', haupt: Boolean(leg.haupt), ...(leg.zurueck ? { zurueck: leg.zurueck } : {}),
    halte: (leg.intermediateStops ?? []).map((s) => ({ ...ort(s), zeit: s.scheduledDeparture ?? s.departure ?? s.scheduledArrival ?? s.arrival })),
  };
  a.dauerMin = minutenZwischen(a.ab, a.an);
  return a;
}

function istNahverkehr(a, zwischenHauptzuegen, linienbus) {
  if (grosseFaehre(a)) return false;
  const km = distanzKm(a.von, a.nach);
  // Auf dem Land fährt der Bus oder das Schiff zum Ort nur ein paar Mal am Tag: Dann zählt die genaue Zeit
  if (linienbus && (a.modus === 'FERRY' || (a.modus === 'BUS' && km >= (zwischenHauptzuegen ? 2 * STADT_KM : STADT_KM)))) return false;
  if (a.modus === 'BUS' && (km > 40 || a.dauerMin >= 75)) return false; // Überlandbus, kein Stadtverkehr
  if (NAHVERKEHR.has(a.modus)) return true;
  if (/^rer$|cercan[ií]as|transilien/i.test(a.betreiber) && km < 30) return true;
  return a.modus === 'SUBURBAN' && zwischenHauptzuegen && km < 25;
}

function gleicherZug(x, y) {
  const nx = zugNummer(x.zug);
  return nx && nx === zugNummer(y.zug) && /^\D{0,4}/.exec(x.zug)[0].trim() === /^\D{0,4}/.exec(y.zug)[0].trim()
    && !/^(S|IR|IC|RE|R|RB)\d/.test(x.zug) && distanzKm(x.nach, y.von) < 1 && minutenZwischen(x.an, y.ab) <= 25;
}

/** Zerlegt eine Verbindung in Hauptzüge und Umstiege. */
export function zerlegen(itinerary, { vonStadt = false, nachStadt = false, linienbus = false } = {}) {
  const fahrten = itinerary.legs.filter((l) => l.mode !== 'WALK').map(abschnittVon);
  const markiert = fahrten.map((a, i) => ({ a, nah: !a.haupt && istNahverkehr(a, i > 0 && i < fahrten.length - 1, linienbus) }));
  if (!markiert.some((m) => !m.nah)) markiert.forEach((m) => { m.nah = false; });
  const erster = markiert.findIndex((m) => !m.nah);
  const letzter = markiert.findLastIndex((m) => !m.nah);

  // Innerhalb der Stadt zählt der Nahverkehr nicht zur Reise. Der Weg zum Hafen und längere Zubringer schon.
  const rand = (teil, stadt) => {
    const a = teil.map((m) => m.a);
    return stadt && a.length && distanzKm(a[0].von, a.at(-1).nach) < STADT_KM ? a.filter((x) => x.modus === 'TRANSFER') : a;
  };
  const vorlauf = rand(markiert.slice(0, erster), vonStadt);
  const nachlauf = rand(markiert.slice(letzter + 1), nachStadt);
  const zuege = [];
  let nah = [];
  for (const m of markiert.slice(erster, letzter + 1)) {
    if (m.nah) { nah.push(m.a); continue; }
    const davor = zuege.at(-1);
    if (davor && !nah.length && gleicherZug(davor, m.a)) {
      davor.halte = [...davor.halte, { ...m.a.von, zeit: m.a.ab }, ...m.a.halte];
      davor.nach = m.a.nach; davor.an = m.a.an; davor.dauerMin = minutenZwischen(davor.ab, davor.an);
    } else {
      zuege.push({ ...m.a, nahDavor: nah });
    }
    nah = [];
  }
  return { zuege, vorlauf, nachlauf };
}

// ---------- Kaufen ----------

const kann = (prod, shop) => prod.kern.includes(shop) || prod.mit.includes(shop);
const rang = (prod, shop) => { const i = [...prod.kern, ...prod.mit].indexOf(shop); return i < 0 ? 99 : i; };

function shopsFuer(produkte) {
  if (!produkte.length) return [];
  const alle = new Set(produkte.flatMap((q) => [...q.kern, ...q.mit]));
  return [...alle]
    .filter((s) => produkte.every((q) => kann(q, s)) && produkte.some((q) => q.kern.includes(s)))
    .map((s) => ({ shop: s, rang: produkte.reduce((n, q) => n + rang(q, s) * (q.gewicht ?? 1), 0) }))
    .sort((a, b) => a.rang - b.rang);
}

// Der Rang zählt nach Fahrzeit: Der Shop des längsten Zuges hat Vorrang.
/** Teilt die Züge in möglichst wenige Tickets auf. Mehr Schutz bei Verspätung, weniger Aufwand. */
/** schnitte: Stellen, an denen ein neues Ticket beginnt, etwa nach einer Nacht im Hotel. */
export function aufteilen(produkte, schnitte = []) {
  const n = produkte.length;
  const best = [{ anzahl: 0, rang: 0, gruppen: [] }];
  for (let ende = 1; ende <= n; ende += 1) {
    for (let start = 0; start < ende; start += 1) {
      if (schnitte.some((s) => s > start && s < ende)) continue;
      const stueck = produkte.slice(start, ende);
      let wahl = shopsFuer(stueck)[0];
      // Mehrere Linienbusse des gleichen Betreibers: ein Weg zum Ticket, auch ohne geprüften Shop
      if (!wahl && stueck.length > 1 && stueck.every((q) => q.linienbus && !q.kern.length && q.betreiber && q.betreiber === stueck[0].betreiber)) wahl = { shop: null, rang: 50 * stueck.reduce((s, q) => s + (q.gewicht ?? 1), 0) };
      if (!wahl && stueck.length === 1) wahl = { shop: null, rang: 50 * (stueck[0].gewicht ?? 1) };
      if (!wahl) continue;
      const k = { anzahl: best[start].anzahl + 1, rang: best[start].rang + wahl.rang, gruppen: [...best[start].gruppen, { start, ende, shop: wahl.shop }] };
      const alt = best[ende];
      if (!alt || k.anzahl < alt.anzahl || (k.anzahl === alt.anzahl && k.rang < alt.rang)) best[ende] = k;
    }
  }
  return best[n].gruppen;
}

/** fruehestens und sicher: Vorher ist der Verkauf sicher zu, danach sicher offen. null heisst: schon offen. */
function verkaufstermine(prod, reisedatum) {
  const v = prod.vorverkauf;
  if (!v) return { unbekannt: true, fruehestens: null, sicher: null };
  const fenster = v.fenster?.find((f) => reisedatum <= f.bis);
  if (fenster) return { unbekannt: false, fruehestens: fenster.offenAb ?? null, sicher: fenster.offenAb ?? null };
  return { unbekannt: false, fruehestens: datumPlus(reisedatum, -v.max), sicher: datumPlus(reisedatum, -v.min) };
}

/** Verkaufsstand eines gemerkten Tickets an einem späteren Tag. */
export function verkaufHeute(verkauf, heute) {
  const t = verkauf.termine;
  if (!t) return verkauf;
  const stufe = t.fruehestens && heute < t.fruehestens ? 'zu' : t.sicher && heute < t.sicher ? 'vielleicht' : t.unbekannt ? 'unbekannt' : 'offen';
  if (stufe === verkauf.stufe) return verkauf; // der Text nennt feste Daten und stimmt noch
  if (stufe === 'vielleicht') return { stufe, text: `Vielleicht schon im Verkauf, sonst ab etwa ${datumText(t.sicher)}.`, ab: t.sicher, termine: t };
  return { stufe, text: stufe === 'offen' ? 'Sollte im Verkauf sein.' : 'Verkaufsbeginn nicht geprüft.', ab: stufe === 'offen' ? heute : null, termine: t };
}

export function verkaufsstand(prod, reisedatum, heute) {
  const v = prod.vorverkauf;
  if (!v) return { stufe: 'unbekannt', text: prod.vorverkaufText || 'Verkaufsbeginn nicht geprüft.', ab: null };
  const fenster = v.fenster?.find((f) => reisedatum <= f.bis);
  if (fenster && !fenster.offenAb) return { stufe: 'offen', text: 'Sollte im Verkauf sein.', ab: heute };
  if (fenster) {
    return heute >= fenster.offenAb
      ? { stufe: 'offen', text: `Im Verkauf seit ${datumText(fenster.offenAb)}.`, ab: fenster.offenAb }
      : { stufe: 'zu', text: `Verkauf ab ${datumText(fenster.offenAb)}.`, ab: fenster.offenAb };
  }
  const d = tageZwischen(heute, reisedatum);
  if (d <= v.min) return { stufe: 'offen', text: 'Sollte im Verkauf sein.', ab: heute };
  if (d <= v.max) return { stufe: 'vielleicht', text: `Vielleicht schon im Verkauf, sonst ab etwa ${datumText(datumPlus(reisedatum, -v.min))}.`, ab: datumPlus(reisedatum, -v.min) };
  return { stufe: 'zu', text: `Noch nicht im Verkauf, ab etwa ${datumText(datumPlus(reisedatum, -v.max))}.`, ab: datumPlus(reisedatum, -v.max) };
}

const PREISTEXT = {
  dynamisch: 'Preis steigt mit der Nachfrage, also früh kaufen. Günstige Tickets gelten nur für den gebuchten Zug.',
  fest: 'Fester Preis, auch am Reisetag erhältlich.',
  sparfestAbo: 'Normalpreis ist fest und jederzeit erhältlich. Sparbillette gibt es im Voraus, sie gelten nur für den gebuchten Zug.',
  sparfest: 'Normalpreis ist fest und jederzeit erhältlich, mit Halbtax ermässigt, mit GA gratis. Sparbillette gibt es im Voraus, sie gelten nur für den gebuchten Zug.',
  unbekannt: 'Preisart nicht geprüft.',
};
const RESERVIERUNG = {
  inbegriffen: 'Sitzplatz ist im Ticket enthalten.',
  pflicht: 'Reservierung ist Pflicht.',
  freiwillig: 'Reservierung ist freiwillig, für lange Strecken empfohlen.',
  keine: 'Keine Reservierung nötig.',
  unbekannt: 'Reservierung im Shop prüfen.',
};

const KABINE = {
  pflicht: 'Kabine, Bett oder Liegesessel musst du dazubuchen.',
  freiwillig: 'Eine Kabine ist freiwillig.',
  keine: 'Eine Kabine brauchst du nicht.',
  unbekannt: 'Schau im Shop, ob du eine Kabine brauchst.',
};

function kaufVon(gruppe, nr, zuege, { heute, versatzTage = 0, reisende = EINE_PERSON, rueckfahrt = null }) {
  const teil = zuege.slice(gruppe.start, gruppe.ende);
  const produkte = teil.map((z) => z.produkt);
  const reisedatum = datumPlus(ortszeit(teil[0].ab, teil[0].von.tz).datum, versatzTage);
  const hat = (feld, wert) => produkte.some((q) => q[feld] === wert);
  const nurInlandCh = teil.every((z) => z.von.land === 'CH' && z.nach.land === 'CH');
  const preisart = hat('preis', 'dynamisch') ? 'dynamisch' : nurInlandCh ? 'sparfest' : hat('preis', 'unbekannt') ? 'unbekannt' : 'fest';

  // Massgebend ist der Zug, dessen Verkauf zuletzt öffnet. Festpreise zählen dabei nicht.
  const ordnung = { zu: 3, vielleicht: 2, unbekannt: 1, offen: 0 };
  const zaehlend = produkte.filter((q) => q.preis === 'dynamisch' || q.preis === 'unbekannt');
  const staende = (zaehlend.length ? zaehlend : produkte).map((q) => verkaufsstand(q, reisedatum, heute));
  const termine = (zaehlend.length ? zaehlend : produkte).map((q) => verkaufstermine(q, reisedatum));
  const spaetester = (feld) => termine.map((t) => t[feld]).filter(Boolean).sort().at(-1) ?? null;
  staende.sort((a, b) => ordnung[b.stufe] - ordnung[a.stufe] || String(b.ab).localeCompare(String(a.ab)));

  const shops = shopsFuer(produkte);
  const shop = gruppe.shop ? { id: gruppe.shop, ...SHOPS[gruppe.shop] } : null;
  const vergleich = shops.filter((s) => s.shop !== gruppe.shop && !(gruppe.shop === 'nightjet' && s.shop === 'oebb')).slice(0, 2).map((s) => ({ name: SHOPS[s.shop].name, url: SHOPS[s.shop].url }));
  if (produkte.every((q) => q.trainline)) vergleich.push(TRAINLINE);

  const reservierungen = [...new Set(produkte.map((q) => q.reservierung))];
  const reservierung = reservierungen.length === 1 ? RESERVIERUNG[reservierungen[0]]
    : reservierungen.includes('pflicht') ? 'Mindestens ein Zug hat Reservierungspflicht.'
      : reservierungen.includes('inbegriffen') ? 'Bei mindestens einem Zug ist der Sitzplatz enthalten, bei den anderen im Shop prüfen.' : 'Reservierung im Shop prüfen.';

  const faehre = produkte.find((q) => q.faehre) ?? null;
  const kombi = Boolean(shop?.kombi);
  const abo = aboFuer(teil, reisende);
  // Reisen alle mit GA, beginnt oder endet das Ticket erst beim letzten Bahnhof, den das GA abdeckt
  const gekuerzt = abo.nurGa && abo.strecke;
  const gekauft = gekuerzt ? gekuerzt.zuege : teil;
  const [abOrt, anOrt] = [gekuerzt?.hinaus ? gekuerzt.halt : teil[0].von, gekuerzt && !gekuerzt.hinaus ? gekuerzt.halt : teil.at(-1).nach];

  const hinweise = [];
  if (gekauft.length > 1 && hat('durchgehendUnsicher', true)) {
    const teile = gekauft.map((z, i) => `${i ? z.von.name : abOrt.name} – ${i < gekauft.length - 1 ? z.nach.name : anOrt.name}`);
    hinweise.push(`Such zuerst die ganze Strecke von ${abOrt.name} nach ${anOrt.name}. ${shop?.name ?? 'Der Shop'} verkauft sie nicht an jedem Datum als ein Ticket. Fehlt sie, kauf einzeln: ${teile.join(', dann ')}.`);
  } else if (gekauft.length > 1 && shop) hinweise.push(`Such im Shop die ganze Strecke von ${abOrt.name} nach ${anOrt.name}. Findet er sie nicht, kauf die Abschnitte einzeln und plan mehr Umsteigezeit ein.`);
  if (shop?.hinweis) hinweise.push(shop.hinweis);
  for (const q of produkte) if (q.besonders) hinweise.push(q.besonders);
  if (!kombi) for (const q of produkte) if (q.kombiText) hinweise.push(q.kombiText);
  if (!shop) hinweise.push(`Für ${teil[0].betreiber || 'diesen Betreiber'} habe ich keine geprüfte Verkaufsstelle. ${hat('linienbus', true) ? 'Auf der Website des Betreibers steht, ob du das Ticket im Voraus oder erst beim Einsteigen kaufst.' : 'Schau zuerst auf der Website des Betreibers.'}${teil.length > 1 ? ` Es sind ${teil.length} Fahrten, vielleicht braucht jede ein eigenes Ticket.` : ''}`);

  const abfahrt = ortszeit(gekuerzt?.hinaus ? gekuerzt.halt.zeit : teil[0].ab, abOrt.tz);
  const zeit = abfahrt.zeit;
  // Wenn möglich mit Strecke und Datum, sonst bei Fähren die Buchungsseite der Linie
  const reise = { von: abOrt, nach: anOrt, datum: datumPlus(abfahrt.datum, versatzTage), zeit, personen: abo.personen };
  // Der Eurostar nach London hat Rückfahrpreise, auf dem Kontinent zählt jede Fahrt einzeln
  const nachLondon = rueckfahrt && teil.some((z) => /eurostar/i.test(z.betreiber ?? '') && [z.von.land, z.nach.land].includes('GB'));
  const rueckkarte = shop && rueckfahrt && (shop.id !== 'eurostar' || nachLondon) && RUECKFAHRKARTE[shop.id];
  if (nachLondon && !rueckkarte) hinweise.push('Im Eurostar von und nach London ist hin und zurück zusammen günstiger als zwei einzelne Tickets. Gib im Shop gleich beide Daten ein.');
  if (rueckkarte) hinweise.push(`${rueckkarte}${rueckfahrt.richtung === 'hin' ? ' Der Shop öffnet sich mit beiden Daten.' : ' Kauf die Rückfahrt darum zusammen mit der Hinfahrt.'}`);
  if (rueckkarte && rueckfahrt.richtung === 'hin') reise.rueck = rueckfahrt.datum;
  if (shop?.id === 'trenitalia' && reisende.anzahl >= 3 && reisende.anzahl <= 5) hinweise.push('Für 3 bis 5 Personen gibt es in Italien den Tarif «Insieme», solange es Plätze dafür hat.');
  const direkt = kombi ? null : faehre?.url ? (teil.length === 1 && faehrlink(faehre.linie?.id, reisedatum, reisende.anzahl)) || { url: faehre.url, art: 'seite' } : shop && shoplink(shop.id, reise);
  const quellen = [...new Set(produkte.flatMap((q) => [...q.quellen, ...(q.vorverkauf?.quellen ?? [])]))];
  // Tagespreise helfen nur, wo der Preis schwankt und der Verkauf schon läuft
  const schwankt = faehre || ((preisart === 'dynamisch' || preisart === 'unbekannt') && staende[0].stufe !== 'zu');
  const preise = schwankt ? (faehre ? direkt?.preise : shop && !kombi && tagespreise(shop.id, reise, direkt, heute)) || null : null;
  // Nur ein Teil reist mit GA: Diese Personen brauchen ein eigenes, kürzeres Ticket
  const gaLink = !gekuerzt && abo.strecke && shop && shoplink(shop.id, {
    ...reise, rueck: undefined, personen: reisende.ga, ...(abo.strecke.hinaus ? { von: abo.strecke.halt, datum: datumPlus(ortszeit(abo.strecke.halt.zeit, abo.strecke.halt.tz).datum, versatzTage), zeit: ortszeit(abo.strecke.halt.zeit, abo.strecke.halt.tz).zeit } : { nach: abo.strecke.halt }),
  });
  // Den Rabatt mit Abo gibt es bei der SBB, darum steht sie beim Vergleichen zuoberst
  if (abo.sbb && gruppe.shop !== 'sbb' && shops.some((s) => s.shop === 'sbb')) vergleich.splice(0, vergleich.length, { name: 'SBB', url: shoplink('sbb', { ...reise, rueck: undefined })?.url ?? SHOPS.sbb.url }, ...vergleich.filter((s) => s.name !== 'SBB'));
  return {
    frei: abo.frei, abo: abo.texte, personen: abo.personen, gaLink: gaLink ? { text: `Mit GA: ${abo.strecke.hinaus ? 'ab' : 'bis'} ${abo.strecke.halt.name}`, url: gaLink.url } : null,
    faehre: Boolean(faehre), link: direkt, preise,
    nr, shop, betreiberUrl: shop ? null : teil[0].betreiberUrl || null,
    von: abOrt.name, nach: anOrt.name, zuege: (gekuerzt ? gekuerzt.zuege : teil).map((z) => z.zug),
    datum: reise.datum, abzeit: zeit, spannen: (gekuerzt ? gekuerzt.zuege : teil).map(spanneVon).filter(Boolean),
    preisart, preisText: kombi ? shop.preisText : faehre ? 'Der Preis hängt von Datum, Kabine und Auslastung ab. Das Ticket gilt nur für die gebuchte Abfahrt.' : PREISTEXT[preisart === 'sparfest' && (reisende.ga || reisende.halbtax) ? 'sparfestAbo' : preisart], verkauf: preisart === 'fest' || preisart === 'sparfest' ? { stufe: 'offen', text: 'Jederzeit erhältlich.', ab: null } : { ...staende[0], termine: { fruehestens: spaetester('fruehestens'), sicher: spaetester('sicher'), unbekannt: termine.some((t) => t.unbekannt) } },
    reservierung: faehre ? KABINE[faehre.linie?.kabine] ?? KABINE.unbekannt : reservierung, vergleich, hinweise: [...new Set(hinweise)], belegt: Boolean(shop) && (kombi || produkte.every((q) => q.belegt && q.geprueft.includes(gruppe.shop))),
    quellen: [...new Set([...(kombi ? shop.quellen : []), ...quellen, ...abo.quellen, ...(rueckkarte || nachLondon ? ['s61shops'] : [])])].map((q) => QUELLEN[q]).concat(faehre?.eigeneQuellen ?? []),
  };
}

// ---------- Umsteigen ----------

const PARIS = [['nord', /nord/i], ['est', /\best\b/i], ['lyon', /gare de lyon/i], ['montparnasse', /montparnasse/i], ['austerlitz', /austerlitz/i], ['bercy', /bercy/i], ['lazare', /lazare/i]];
const pariserBahnhof = (o) => (/paris|gare de lyon|gare du nord/i.test(o.name) && o.land === 'FR' ? PARIS.find(([, r]) => r.test(o.name))?.[0] ?? null : null);

/** Nötige Umsteigezeit: unter min ist es kritisch oder knapp, ab gut ist es entspannt. */
export function umsteigebedarf(x, y, { getrennt, zugbindung, wegMin }) {
  const wechsel = distanzKm(x.nach, y.von) >= WECHSEL_KM;
  if (y.produkt?.faehre) {
    const hin = (y.produkt.linie ? transferMin(y.produkt.linie.von) : 20) + (y.produkt.checkinMin ?? 45);
    return { min: hin, gut: hin + 60, wechsel: false, faehre: true };
  }
  if (x.produkt?.faehre) {
    const weg = VONBORD_MIN + (x.produkt.linie ? transferMin(x.produkt.linie.nach) : 20);
    return { min: weg, gut: weg + (zugbindung ? 60 : 15), wechsel: false, faehre: true };
  }
  const checkin = Boolean(y.produkt?.checkin);
  const pa = pariserBahnhof(x.nach);
  const pb = pariserBahnhof(y.von);
  if (wechsel && pa && pb) {
    const nah = [pa, pb].sort().join() === 'est,nord';
    if (checkin) return { min: nah ? 60 : 105, gut: nah ? 90 : 135, wechsel, quelle: 's61paris' };
    return { min: nah ? 40 : 60, gut: nah ? 60 : 90, wechsel, quelle: 's61paris' };
  }
  if (checkin) return { min: 60 + (wechsel ? wegMin : 0), gut: 90 + (wechsel ? wegMin : 0), wechsel };
  const weg = wechsel ? wegMin : 0;
  if (getrennt && zugbindung) return { min: weg + 30, gut: weg + 60, wechsel };
  return { min: weg + 8, gut: weg + (wechsel || y.produkt?.linienbus ? 20 : 12), wechsel };
}

const naechteText = (von, bis) => { const n = tageZwischen(von.datum, bis.datum); return n > 1 ? `${n} Übernachtungen` : 'eine Übernachtung'; };
const naechte = (stufe, von, bis) => (stufe === 'nacht' ? { naechte: Math.max(1, tageZwischen(von.datum, bis.datum)) } : {});
/** Eine Pause über Nacht, die lang genug ist, um zu schlafen. */
const imHotel = (x, y) => minutenZwischen(x.an, y.ab) >= SCHLAF_MIN && ortszeit(x.an, x.nach.tz).datum !== ortszeit(y.ab, y.von.tz).datum;

const TAEGLICH = 7;
const RESERVE_SCHIFF_MIN = 30; // weniger Reserve zwischen Zug und Schiff empfiehlt das Tool nicht
/** Umstieg zwischen Zug und Schiff: Weg zum Hafen, Check-in, Folgen einer Verspätung. */
function hafenwechsel(x, y, b, minuten, getrennt) {
  const aufsSchiff = Boolean(y.produkt.faehre);
  const l = (aufsSchiff ? y : x).produkt.linie;
  const h = l && (aufsSchiff ? l.von : l.nach);
  const [an, ab] = [ortszeit(x.an, x.nach.tz), ortszeit(y.ab, y.von.tz)];
  const uebernacht = (minuten >= 480 && an.datum !== ab.datum && !(aufsSchiff && ab.zeit < '06:00'))
    || (minuten >= 240 && an.datum === ab.datum && an.zeit < '04:00' && ab.zeit >= '05:00'); // Ankunft nach Mitternacht, weiter am Morgen
  const stufe = minuten < b.min ? 'kritisch' : uebernacht ? 'nacht' : minuten < b.gut ? 'knapp' : 'gut';
  const s = [];
  if (h?.transferText) s.push(h.transferText);
  if (h && transferMin(h)) s.push(`Rechne mit ${transferMin(h)} Minuten ${aufsSchiff ? 'bis zum Schiff' : 'ab dem Terminal'}.`);
  if (aufsSchiff) {
    s.push(`${l?.checkinMin ? 'Der Check-in schliesst' : 'Plan den Check-in'} ${b.checkin ?? y.produkt.checkinMin ?? 45} Minuten vor der Abfahrt${l?.checkinMin ? '' : ' ein. Die genaue Frist steht auf dem Ticket'}.`);
    if (ab.zeit < '06:00') s.push('Das Schiff legt in der Nacht ab. Klär beim Kauf, ab wann du an Bord darfst.');
  }
  if (stufe === 'kritisch') s.push(`Zu knapp. Plan hier mindestens ${b.min} Minuten ein, besser ${b.gut}.`);
  else if (stufe === 'nacht') s.push(`Hier brauchst du ${naechteText(an, ab)}.${!aufsSchiff && minuten > 24 * 60 ? ' Vorher fährt nichts, das dich früher ans Ziel bringt.' : ''}`);
  const reserve = minuten - b.min;
  const riskant = aufsSchiff && !x.produkt.faehre && stufe === 'knapp' && reserve < RESERVE_SCHIFF_MIN;
  if (riskant) s.push(`Hat der Zug mehr als ${Math.max(reserve, 1)} ${reserve > 1 ? 'Minuten' : 'Minute'} Verspätung, fährt das Schiff ohne dich.`);
  else if (stufe === 'knapp') s.push(`Knapp. Besser wären ${b.gut} Minuten.`);
  if (getrennt && aufsSchiff && stufe !== 'nacht') {
    const tage = l ? new Set(l.abfahrten.flatMap((a) => a.tage)).size : TAEGLICH;
    s.push(`Verpasst du das Schiff, kann das Ticket verfallen.${tage < TAEGLICH ? ' Diese Linie fährt nicht jeden Tag.' : ''}`);
  }
  return { ort: x.nach.name, nachOrt: null, minuten, stufe, getrennt, zugbindung: true, nachts: false, hafen: true, bedarf: b, text: s.join(' '), quellen: [], ...naechte(stufe, an, ab), ...(riskant ? { riskant } : {}) };
}

function umstiegVon(x, y, kaufX, kaufY, international) {
  const minuten = minutenZwischen(x.an, y.ab);
  const getrennt = kaufX.nr !== kaufY.nr;
  const zugbindung = y.produkt.preis === 'dynamisch' || y.produkt.preis === 'unbekannt';
  const wegMin = y.nahDavor.reduce((n, l) => n + l.dauerMin, 0) || Math.round(distanzKm(x.nach, y.von) * 15);
  const b = umsteigebedarf(x, y, { getrennt, zugbindung, wegMin });
  if (b.faehre) return hafenwechsel(x, y, b, minuten, getrennt);
  const anZeit = ortszeit(x.an, x.nach.tz);
  const abZeit = ortszeit(y.ab, y.von.tz);
  const ueberNacht = minuten >= 240 && (anZeit.datum !== abZeit.datum || abZeit.zeit < '05:00');

  const nachts = !ueberNacht && (abZeit.zeit < '05:00' || anZeit.zeit < '05:00');

  let stufe = minuten >= b.gut ? 'gut' : 'knapp';
  if (minuten < b.min && ((getrennt && zugbindung) || b.quelle || y.produkt.checkin)) stufe = 'kritisch';
  if (minuten < 5) stufe = 'kritisch'; // auch mit einem Ticket nicht zu schaffen
  const saetze = [];
  if (b.wechsel) {
    const mitte = y.nahDavor.length ? `mit ${y.nahDavor.map((l) => l.zug).join(' und ')}` : 'zu Fuss';
    saetze.push(`Bahnhofswechsel ${mitte} nach ${y.von.name}.`);
  }
  if (ueberNacht && imHotel(x, y) && tageZwischen(anZeit.datum, abZeit.datum) === 1 && abZeit.zeit < '12:00') { stufe = 'nacht'; saetze.push(`Hier übernachtest du. Am nächsten Morgen geht es um ${abZeit.zeit} weiter.`); }
  else if (ueberNacht) { stufe = 'nacht'; saetze.push(`Der Anschluss fährt erst ${tageZwischen(anZeit.datum, abZeit.datum) > 1 ? `am ${WOCHENTAG[new Date(`${abZeit.datum}T00:00:00Z`).getUTCDay()]}` : abZeit.zeit < '11:00' ? 'am nächsten Morgen' : 'am nächsten Tag'}. Du brauchst ${naechteText(anZeit, abZeit)}.`); }
  else if (stufe === 'kritisch') saetze.push(`Zu knapp. Plan hier mindestens ${b.min} Minuten ein, besser ${b.gut}.`);
  else if (stufe === 'knapp' && getrennt && zugbindung) saetze.push(`Knapp für getrennte Tickets. Besser wären ${b.gut} Minuten.`);
  else if (stufe === 'knapp') saetze.push(minuten < b.min ? 'Sehr kurz, schon eine kleine Verspätung kann reichen.' : 'Kurz, aber im üblichen Rahmen.');
  else if (minuten >= 180) saetze.push('Lange Wartezeit.');
  if (nachts) saetze.push('Dieser Umstieg liegt mitten in der Nacht.');

  let kulanz = false;
  if (!ueberNacht) {
    if (y.produkt.linienbus && !y.produkt.kern.length) saetze.push(`Verpasst du ${istBus(y) ? 'den Bus, wartest du auf den nächsten. Schau vorher nach, wann er fährt' : 'das Schiff, wartest du auf das nächste. Schau vorher nach, wann es fährt'}.`);
    else if (!getrennt) {
      saetze.push('Mit einem durchgehenden Ticket muss dich die Bahn bei verpasstem Anschluss weiterbefördern.');
      const einzeln = umsteigebedarf(x, y, { getrennt: true, zugbindung, wegMin });
      if (zugbindung && minuten < einzeln.gut && (x.produkt.durchgehendUnsicher || y.produkt.durchgehendUnsicher)) {
        saetze.push(`Bekommst du nur Einzeltickets, ist der Umstieg ${minuten < einzeln.min ? 'zu knapp' : 'knapp'}. Besser wären dann ${einzeln.gut} Minuten.`);
      }
    }
    else if (!zugbindung) saetze.push('Verpasst du den Anschluss, fährst du mit dem nächsten Zug. Das Ticket ist nicht an einen Zug gebunden.');
    else {
      saetze.push('Getrennte Tickets: Verpasst du den Anschluss, kann das nächste verfallen.');
      kulanz = international && imAjc(x.betreiber) && imAjc(y.betreiber);
      if (kulanz) saetze.push('Beide Bahnen machen beim Abkommen zur Weiterreise mit. Lass dir die Verspätung im Zug bestätigen, dann darfst du meist den nächsten Zug nehmen. Das ist Kulanz, kein Anspruch.');
    }
  }
  return { ort: x.nach.name, nachOrt: b.wechsel ? y.von.name : null, minuten, stufe, getrennt, zugbindung, nachts, bedarf: b, text: saetze.join(' '), quellen: [b.quelle, kulanz && 'ajc'].filter(Boolean).map((q) => QUELLEN[q]), ...naechte(stufe, anZeit, abZeit) };
}

/** Der gewünschte Unterbruch am Via-Ort. */
function unterbruchAm(x, y, halt, { versatzTage = 0, ankunft = false }) {
  const [an, ab] = [ortszeit(x.an, x.nach.tz), ortszeit(y.ab, y.von.tz)];
  const minuten = minutenZwischen(x.an, y.ab);
  const wechsel = distanzKm(x.nach, y.von) >= WECHSEL_KM;
  const naechte = halt.naechte && tageZwischen(halt.tag, ab.datum);
  const s = [`${halt.ohneAnkunft ? 'Weiter' : `Ankunft um ${an.zeit}, weiter`} ${an.datum === ab.datum ? '' : `am ${datumText(datumPlus(ab.datum, versatzTage))} `}um ${ab.zeit}${wechsel ? ` ab ${y.von.name}` : ''}.`];
  if (!halt.naechte && an.datum !== ab.datum) s.push('Dazwischen liegt eine Nacht.');
  if (halt.naechte && !ankunft) {
    if (naechte > halt.naechte) s.push(`Vorher fährt nichts, darum ${naechte - halt.naechte > 1 ? `${naechte - halt.naechte} Nächte` : 'eine Nacht'} länger als gewünscht.`);
    else if (ab.zeit < halt.weiterAb) s.push('Später fährt an diesem Tag nichts mehr.');
  }
  return {
    ort: x.nach.name, nachOrt: wechsel ? y.von.name : null, minuten, stufe: halt.naechte ? 'hotel' : 'halt', getrennt: true, zugbindung: true, nachts: false, bedarf: null, quellen: [], text: s.join(' '),
    ...(halt.naechte ? { naechte } : {}),
  };
}

// ---------- Verbindung bewerten ----------

const FERN = new Set(['HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL']);
const alsNachtzugGemeldet = (z) => z.modus === 'NIGHT_RAIL' || Boolean(z.produkt.nacht);
const istNachtzug = (z) => !z.produkt.faehre && !istBus(z) && (alsNachtzugGemeldet(z) || faehrtDurchDieNacht(z));

const gleichGeschrieben = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const WEIT_ZU_FUSS_MIN = 10;
/** Ist die Haltestelle nicht im Ort, gehört der Weg zu Fuss zur Reise. */
function fussweg({ legs }, { orte }, wo) {
  const l = wo === 'Start' ? legs[0] : legs.at(-1);
  const name = orte?.[wo]?.name;
  const min = name && l.mode === 'WALK' ? minutenZwischen(l.startTime, l.endTime) : 0;
  if (min < WEIT_ZU_FUSS_MIN) return [];
  return [{ wo, zug: 'Zu Fuss', von: wo === 'Start' ? name : bahnhofName(l.from.name), nach: wo === 'Start' ? bahnhofName(l.to.name) : name, dauerMin: min, hafen: false, fuss: true, text: '' }];
}

export function analysieren(itinerary, ctx) {
  // Bei geschätztem Fahrplan stammen die Züge von einem früheren Tag. Angezeigt wird das echte Reisedatum.
  const zeitpunkt = (iso, o) => { const t = ortszeit(iso, o.tz); return { iso, datum: datumPlus(t.datum, ctx.versatzTage ?? 0), zeit: t.zeit, ort: o.name, land: o.land }; };
  const { zuege, vorlauf, nachlauf } = zerlegen(itinerary, ctx);
  if (!zuege.length) return null;
  for (const z of zuege) z.produkt = { gewicht: z.dauerMin, betreiber: z.betreiber, ...produktVon({ modus: z.modus, betreiber: z.betreiber, zug: z.zug, vonLand: z.von.land, nachLand: z.nach.land, dauerMin: z.dauerMin, faehre: z.faehre, klein: z.modus === 'FERRY' && !grosseFaehre(z) }) };
  // Nach einer Nacht im Hotel beginnt ein neues Ticket: Ein durchgehendes schützt dort nicht, und so passt es zu «Übernachtung unterwegs»
  const hotel = zuege.map((z, i) => i).filter((i) => i > 0 && !zuege[i].faehre && !zuege[i - 1].faehre && !(zuege[i].produkt.linienbus && zuege[i - 1].produkt.linienbus) && imHotel(zuege[i - 1], zuege[i]));
  const { halt } = itinerary;
  // Via-Ort: der erste Zug nach dem Halt. Bleibt man sitzen, gibt es keinen
  const nachHalt = halt ? zuege.findIndex((z, i) => i > 0 && Date.parse(z.ab) >= Date.parse(halt.ab)) : -1;
  const unterbruch = halt && (halt.stunden || halt.naechte) ? nachHalt : -1;
  if (halt && (halt.stunden || halt.naechte) && nachHalt < 1) return null;
  const gruppen = aufteilen(zuege.map((z) => z.produkt), unterbruch > 0 ? [...hotel, unterbruch] : hotel);
  const kaeufe = gruppen.map((g, i) => kaufVon(g, i + 1, zuege, ctx));
  // Ein Ticket über den Via-Ort hinweg: Der Shop schlägt sonst den kürzesten Weg vor
  if (halt) gruppen.forEach((g, i) => { if (g.ende - g.start > 1 && Date.parse(zuege[g.start].ab) < Date.parse(halt.ab) && Date.parse(zuege[g.ende - 1].an) > Date.parse(halt.ab)) kaeufe[i].hinweise.unshift(`Gib im Shop «über ${halt.ort.name}» ein, sonst schlägt er vielleicht einen anderen Weg vor.`); });
  const kaufIndex = zuege.map((_, i) => gruppen.findIndex((g) => i >= g.start && i < g.ende));
  const laender = [...new Set(zuege.flatMap((z) => [z.von.land, z.nach.land]).filter(Boolean))];
  const umstiege = zuege.slice(1).map((y, i) => umstiegVon(zuege[i], y, kaeufe[kaufIndex[i]], kaeufe[kaufIndex[i + 1]], laender.length > 1));
  if (unterbruch > 0) umstiege[unterbruch - 1] = unterbruchAm(zuege[unterbruch - 1], zuege[unterbruch], halt, ctx);

  // Haltestellen heissen oft nur «Bus Station» oder «Co-Op»: Am Rand der Reise gehört der Ort dazu
  const mitOrt = (o, ziel) => { if (ziel && distanzKm(o, ziel) < STADT_KM && !gleichGeschrieben(o.name).includes(gleichGeschrieben(ziel.name))) o.name = `${ziel.name}, ${o.name}`; };
  mitOrt((vorlauf[0] ?? zuege[0]).von, ctx.orte?.Start);
  mitOrt((nachlauf.at(-1) ?? zuege.at(-1)).nach, ctx.orte?.Ziel);
  const erste = vorlauf[0] ?? zuege[0];
  const letzte = nachlauf.at(-1) ?? zuege.at(-1);
  const dauerMin = minutenZwischen(erste.ab, letzte.an);
  const strafe = { gut: 0, knapp: 35, kritisch: 240, nacht: 300, halt: 0, hotel: 0 };
  // Abstand zum Wunsch: bei «Abfahrt ab» das Warten bis zur Abfahrt, bei «Ankunft bis» die zu frühe Ankunft
  const warten = !ctx.wunschzeit ? 0 : Math.max(0, ctx.ankunft ? minutenZwischen(letzte.an, ctx.wunschzeit) : minutenZwischen(ctx.wunschzeit, erste.ab));
  // Die Zeit am Via-Ort ist gewünscht und kostet nichts. Danach zählt das Warten wie am Anfang der Reise
  const pause = unterbruch > 0 ? umstiege[unterbruch - 1].minuten : 0;
  const los = unterbruch > 0 && !ctx.ankunft ? (halt.naechte ? +ortszeitNachUtc(ortszeit(zuege[unterbruch].ab, halt.ort.tz).datum, halt.weiterAb, halt.ort.tz) : Date.parse(zuege[unterbruch - 1].an) + halt.stunden * 3600e3) : null;
  const spaeter = los === null ? 0 : Math.max(0, minutenZwischen(new Date(los).toISOString(), zuege[unterbruch].ab));
  const punkte = dauerMin - pause + 0.3 * spaeter + 25 * umstiege.length + 15 * (kaeufe.length - 1) + 0.3 * warten + 120 * umstiege.filter((u) => u.nachts).length
    + 25 * umstiege.filter((u) => u.getrennt && u.zugbindung).length // Restrisiko, auch bei genug Zeit
    + umstiege.reduce((n, u) => n + (u.stufe === 'knapp' && !u.getrennt ? 10 : strafe[u.stufe]), 0)
    + zuege.filter(istBus).reduce((n, z) => n + 0.2 * z.dauerMin, zuege.some(istBus) ? 60 : 0) // lange Busfahrten sind mühsam
    + (itinerary.offen ? rest(itinerary) + 60 : 0) + (zuege.some((z) => z.ausfall) ? 1000 : 0);

  const wach = nachtsWach(itinerary);
  const aufenthalt = unterbruch > 0 && { stadt: halt.ort.name, ort: halt.ort, tage: [[erste.ab, zuege[unterbruch - 1].an], [zuege[unterbruch].ab, letzte.an]].map(([a, b]) => dauerText(minutenZwischen(a, b))) };
  return {
    ...(aufenthalt ? (halt.naechte ? { uebernachtung: { ...aufenthalt, naechte: umstiege[unterbruch - 1].naechte } } : { unterbruch: aufenthalt }) : {}), ...(aufenthalt ? { fahrtMin: dauerMin - pause } : {}),
    ...(wach ? { wach } : {}), // Nächte auf Bahnsteigen oder in Tageszügen
    schluessel: zuege.map((z) => `${z.faehre || zugNummer(z.zug) || z.zug}@${z.ab.slice(0, 16)}`).join('|'),
    abIso: erste.ab, anIso: letzte.an, dauerMin, dauer: dauerText(dauerMin), punkte,
    ab: zeitpunkt(erste.ab, erste.von), an: zeitpunkt(letzte.an, letzte.nach), laender,
    zuege: zuege.map((z, i) => ({
      zug: z.zug, betreiber: z.betreiber, richtung: z.richtung, art: z.produkt.art, bus: istBus(z), linienbus: Boolean(z.produkt.linienbus), schiff: z.modus === 'FERRY', faehre: Boolean(z.produkt.faehre), fern: FERN.has(z.modus),
      nacht: istNachtzug(z), nachtUnklar: istNachtzug(z) && !alsNachtzugGemeldet(z),
      ab: { ...zeitpunkt(z.ab, z.von), gleis: z.gleisAb }, an: zeitpunkt(z.an, z.nach), dauerMin: z.dauerMin, dauer: dauerText(z.dauerMin),
      kauf: kaufIndex[i] + 1, hochgerechnet: z.hochgerechnet, vom: z.vom, ausfall: z.ausfall, ...(z.zurueck ? { zurueck: z.zurueck } : {}),
      weg: [z.von, ...z.halte, z.nach].filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)).map((p) => [runde(p.lat), runde(p.lon)]), // für die Karte
    })),
    offen: itinerary.offen ? { ...itinerary.offen, vorZug: itinerary.offen.vorHalt ? nachHalt : itinerary.offen.vor ? zuege.findIndex((z) => z.faehre === itinerary.offen.vor) : null } : null, umstiege, kaeufe, ticketzahl: kaeufe.filter((k) => !k.frei).length, plan: kaufplan(kaeufe),
    zubringer: [...fussweg(itinerary, ctx, 'Start'), ...[...vorlauf.map((v) => ({ ...v, wo: 'Start' })), ...nachlauf.map((v) => ({ ...v, wo: 'Ziel' }))]
      .map((v) => ({ wo: v.wo, zug: v.zug, von: v.von.name, nach: v.nach.name, dauerMin: v.dauerMin, hafen: v.modus === 'TRANSFER', sbb: Boolean(ctx.linienbus) && v.von.land === 'CH' && v.nach.land === 'CH', text: v.hinweis })), ...fussweg(itinerary, ctx, 'Ziel')],
  };
}

/** Stehen in der Reise Zeiten von einem anderen Tag, weil es für das Reisedatum noch keinen Fahrplan gibt? */
export const nurRichtwert = (v) => Boolean(v.geschaetzt) || v.zuege.some((z) => z.vom);

const ticketliste = (k) => (k.length === 1 ? `Ticket ${k[0].nr}` : `Tickets ${k.slice(0, -1).map((x) => x.nr).join(', ')} und ${k.at(-1).nr}`);

export function kaufplan(alle) {
  const kaeufe = alle.filter((k) => !k.frei);
  const frei = alle.filter((k) => k.frei);
  if (!kaeufe.length) return 'Mit dem GA brauchst du für diese Reise kein Ticket.';
  if (!frei.length) return plan(kaeufe);
  const rest = kaeufe.length === 1 && plan(kaeufe).startsWith('Ein Ticket') ? `Kauf Ticket ${kaeufe[0].nr}, sobald dein Datum feststeht.` : plan(kaeufe);
  return `${ticketliste(alle.filter((k) => k.frei))} brauchst du mit dem GA nicht. ${rest}`;
}

function plan(kaeufe) {
  const schiffe = kaeufe.filter((k) => k.faehre);
  if (schiffe.length && kaeufe.length > 1) {
    return `Kauf zuerst die Fähre (${ticketliste(schiffe)}). Sie fährt seltener als die Züge, darum richten sich die anderen Tickets nach ihr.`;
  }
  const dyn = kaeufe.filter((k) => k.preisart === 'dynamisch' || k.preisart === 'unbekannt');
  const zu = kaeufe.filter((k) => k.verkauf.stufe === 'zu');
  if (zu.length) {
    const spaet = zu.map((k) => k.verkauf.ab).sort().at(-1);
    return kaeufe.length === 1
      ? `Merk dir den ${datumText(spaet)}: Dann öffnet etwa der Verkauf, und die Preise sind meist am tiefsten.`
      : `Kauf noch nichts. ${ticketliste(zu)} ${zu.length > 1 ? 'sind' : 'ist'} noch nicht im Verkauf. Ab etwa ${datumText(spaet)} bekommst du alles zusammen.`;
  }
  if (!dyn.length) return 'Du kannst bis zum Reisetag warten, die Preise sind fest.';
  if (kaeufe.length === 1) return 'Ein Ticket für die ganze Reise. Kauf es, sobald dein Datum feststeht.';
  if (dyn.length === 1) return `Kauf zuerst Ticket ${dyn[0].nr}, dort steigt der Preis. Der Rest hat feste Preise und kann warten.`;
  return `Prüf zuerst, ob ${ticketliste(dyn)} für dein Datum erhältlich sind. Kauf sie dann direkt nacheinander.`;
}

// Fehlt am Anfang oder am Ende ein Teilstück im Fahrplan, zählt seine geschätzte Dauer beim Vergleichen mit. In der Mitte steckt sie schon in der Reisezeit.
const rest = (v) => (v.offen && v.offen.wo !== 'Mitte' ? v.offen.minuten : 0);
const gesamt = (v) => (v.fahrtMin ?? v.dauerMin) + rest(v);
const zuKnapp = (v) => v.umstiege.some((u) => u.stufe === 'kritisch' || u.riskant);
const istBesser = (b, a) => b.umstiege.length <= a.umstiege.length
  && minutenZwischen(a.abIso, b.abIso) >= -15 && minutenZwischen(b.anIso, a.anIso) + rest(a) - rest(b) >= -15
  && b.punkte < a.punkte
  && zuKnapp(b) <= zuKnapp(a) && (b.wach ?? 0) <= (a.wach ?? 0); // eine unsichere oder schlaflose Reise verdrängt keine gute

const RUHIG_LAENGER_MIN = 6 * 60;
const SPUERBAR_MIN = 10;
const EINFACHER_LAENGER_MIN = 3 * 60; // so viel länger darf es mit weniger Umstiegen dauern
/** Vorschläge, die niemandem helfen, weil ein anderer in der Liste klar besser ist. */
function ohneEntbehrliche(liste) {
  // Gleiches letztes Schiff: Die Ankunft ist dieselbe, es zählt, wer kürzer und einfacher dorthin kommt
  const muehsam = (v) => gesamt(v) + 30 * (v.umstiege.length + v.ticketzahl) + (v.offen?.minuten ?? 0) / 100;
  const schiff = (v) => (v.zuege.at(-1).faehre ? `${v.zuege.at(-1).faehre}|${v.anIso}` : null);
  const vergleich = (a, b) => zuKnapp(a) - zuKnapp(b) || (a.wach ?? 0) - (b.wach ?? 0) || muehsam(a) - muehsam(b);
  const beste = new Map();
  for (const v of [...liste].sort(vergleich)) if (!beste.has(schiff(v))) beste.set(schiff(v), v);
  const einzeln = liste.filter((v) => { const b = schiff(v) && beste.get(schiff(v)); return !b || v === b || (v.umstiege.length < b.umstiege.length && !zuKnapp(v) && gesamt(v) - gesamt(b) <= EINFACHER_LAENGER_MIN); });
  const sicher = einzeln.filter((v) => !zuKnapp(v));
  const kurz = sicher.reduce((m, v) => (!m || gesamt(v) < gesamt(m) ? v : m), null);
  return einzeln.filter((v) => {
    // eine Nacht auf dem Bahnhof, obwohl es ohne höchstens sechs Stunden länger dauert
    if (v.wach && sicher.some((b) => !b.wach && gesamt(b) - gesamt(v) <= RUHIG_LAENGER_MIN)) return false;
    // mehr als einen Tag und um die Hälfte länger, ohne dass man viel weniger umsteigt
    return !(kurz && gesamt(v) > 1.5 * gesamt(kurz) && gesamt(v) - gesamt(kurz) > 24 * 60 && v.umstiege.length * 2 > kurz.umstiege.length);
  });
}

/** Entfernt Doppel und klar schlechtere Varianten, sortiert und vergibt Etiketten. alles: für den Reisetag, dort zählt jede Möglichkeit. */
export function auswaehlen(liste, { max = 6, mitFaehre = false, alles = false } = {}) {
  const jeSchluessel = new Map();
  for (const v of liste.filter(Boolean)) {
    const alt = jeSchluessel.get(v.schluessel);
    if (!alt || v.punkte < alt.punkte) jeSchluessel.set(v.schluessel, v);
  }
  const alle = [...jeSchluessel.values()];
  const nuetzlich = alle.filter((a) => !alle.some((b) => b !== a && istBesser(b, a)));
  const gut = (alles ? nuetzlich : ohneEntbehrliche(nuetzlich)).sort((a, b) => zuKnapp(a) - zuKnapp(b) || istKritisch(a) - istKritisch(b) || a.punkte - b.punkte); // Unzuverlässiges nie zuoberst
  // Varianten mit Übernachtung am Bahnhof nur zeigen, wenn es sonst kaum etwas gibt
  const ohneNacht = gut.filter((v) => !v.umstiege.some((u) => u.stufe === 'nacht'));
  if (ohneNacht.length >= 2) gut.splice(0, gut.length, ...ohneNacht);
  const wahl = gut.slice(0, max);
  const schnellste = gut.reduce((m, v) => (!m || gesamt(v) < gesamt(m) ? v : m), null);
  if (schnellste && !wahl.includes(schnellste)) wahl[wahl.length - 1] = schnellste;
  if (mitFaehre && !wahl.some((v) => v.zuege.some((z) => z.faehre))) { // ausdrücklich gewünscht: die beste Fähre gehört in die Liste
    const schiff = alle.filter((v) => v.zuege.some((z) => z.faehre)).sort((a, b) => istKritisch(a) - istKritisch(b) || a.punkte - b.punkte)[0];
    if (schiff) wahl.splice(Math.min(wahl.length, max - 1), 1, schiff);
  }
  return etikettiere(wahl);
}

/** Mit Unterbruch sind Hin- und Weiterreise frei wählbar: die besten Paare, aber jeder Teil höchstens zweimal. teile(v): Kennung der beiden Hälften. */
export function auswaehlenMitUnterbruch(liste, teile, max = 4) {
  const wahl = []; const oft = new Map();
  for (const v of [...liste].sort((a, b) => zuKnapp(a) - zuKnapp(b) || istKritisch(a) - istKritisch(b) || a.punkte - b.punkte)) {
    if (wahl.length === max) break;
    if (teile(v).some((t) => (oft.get(t) ?? 0) >= 2)) continue;
    for (const t of teile(v)) oft.set(t, (oft.get(t) ?? 0) + 1);
    wahl.push(v);
  }
  // Gesamtzeit und eine Minute Unterschied sagen hier nichts: Ein Etikett bekommt nur, wer spürbar kürzer fährt
  const kurz = wahl.reduce((m, v) => (!m || v.fahrtMin < m.fahrtMin ? v : m), null);
  return etikettiere(wahl).map((v, i) => { v.etiketten = v.etiketten.filter((e) => e !== 'Schnellste'); if (v === kurz && i && wahl[0].fahrtMin - v.fahrtMin >= SPUERBAR_MIN) v.etiketten.push('Kürzeste Fahrzeit'); return v; });
}

function etikettiere(wahl) {
  if (!wahl.length) return [];
  const kuerzeste = Math.min(...wahl.map(gesamt));
  const wenigste = Math.min(...wahl.map((v) => v.umstiege.length));
  const erste = (f) => wahl.findIndex(f);
  const iSchnell = erste((v) => gesamt(v) === kuerzeste);
  const iWenig = wahl.some((v) => v.umstiege.length > wenigste) ? erste((v) => v.umstiege.length === wenigste) : -1;
  wahl.forEach((v, i) => {
    v.etiketten = [];
    if (i === 0 && !istKritisch(v)) v.etiketten.push('Empfohlen');
    if (i === iSchnell && wahl.length > 1) v.etiketten.push('Schnellste');
    if (!v.umstiege.length) v.etiketten.push('Direkt');
    else if (i === iWenig) v.etiketten.push('Wenigste Umstiege');
    v.warnung = istKritisch(v);
  });
  return wahl;
}

const istKritisch = (v) => v.umstiege.some((u) => u.stufe === 'kritisch' || u.stufe === 'nacht' || u.riskant);

const TOLERANZ_MS = 60000;

/**
 * Bessere Umstiege für eine Verbindung mit zu knappem Anschluss:
 * späterer Anschluss ab dem Umsteigeort oder früherer Zubringer bis dorthin.
 */
export function reparaturen(itinerary, v) {
  const i = v.umstiege.findIndex((u) => u.stufe === 'kritisch');
  if (i < 0) return [];
  const fahrten = itinerary.legs.filter((l) => l.mode !== 'WALK');
  const gleich = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) < TOLERANZ_MS;
  const x = fahrten.findIndex((l) => gleich(l.endTime, v.zuege[i].an.iso));
  const y = fahrten.findIndex((l, n) => n > x && gleich(l.startTime, v.zuege[i + 1].ab.iso));
  if (x < 0 || y < 0) return [];
  const punkt = (p) => ({ lat: p.lat, lon: p.lon, tz: p.tz, land: landVon(p) });
  const minuten = v.umstiege[i].bedarf.gut;
  const mitSchiff = fahrten.some((l, n) => n >= y && l.faehre); // die Fähre bleibt, nur die Anreise ändert
  return [
    { art: 'spaeter', frage: { von: punkt(fahrten[y].from), nach: null, zeit: new Date(Date.parse(fahrten[x].endTime) + minuten * 60000), ankunft: false }, baue: (teil) => ({ ...itinerary, legs: [...fahrten.slice(0, y), ...teil.legs] }) },
    { art: 'frueher', frage: { von: null, nach: punkt(fahrten[x].to), zeit: new Date(Date.parse(fahrten[y].startTime) - minuten * 60000), ankunft: true }, baue: (teil) => ({ ...itinerary, legs: [...teil.legs, ...fahrten.slice(x + 1)] }) },
  ].filter((r) => !mitSchiff || r.art === 'frueher');
}
