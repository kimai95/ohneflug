// Eine Reise als Text zum Verschicken, etwa für WhatsApp oder E-Mail.
import { betragText } from './preise.js';

const datumText = (d) => { const [j, m, t] = d.split('-').map(Number); return `${t}.${m}.${j}`; };
const dauer = (minuten) => [Math.floor(minuten / 60) && `${Math.floor(minuten / 60)} Std.`, (minuten % 60 || minuten < 60) && `${minuten % 60} Min.`].filter(Boolean).join(' ');

/** preisVon(ticket): { betrag, waehrung } oder null. gesamt: Text der Summe oder leer. stand: Tag, an dem der Fahrplan geholt wurde. */
export function reisetext(v, frage, { preisVon = () => null, gesamt = '', stand }) {
  const spaeter = (von, bis) => (bis > von ? ` (${datumText(bis)})` : '');
  const zubringer = (wo) => v.zubringer.filter((z) => z.wo === wo).map((z) => `${z.zug}, ${z.dauerMin} Min.: ${z.von} – ${z.nach}${z.hafen || z.fuss || z.sbb ? '' : ' (Ticket vor Ort)'}`);
  const selbst = (wo) => (v.offen?.wo === wo ? [`Den Weg ${v.offen.strecke} planst du selbst.`] : []);
  const fahrt = [...selbst('Start'), ...zubringer('Start')];
  let tag = v.ab.datum;
  v.zuege.forEach((z, i) => {
    if (z.ab.datum > tag) { tag = z.ab.datum; fahrt.push(`Am ${datumText(tag)}:`); }
    fahrt.push(`${z.ab.zeit} ${z.ab.ort} – ${z.an.zeit}${spaeter(z.ab.datum, z.an.datum)} ${z.an.ort}, ${z.zug}${z.ausfall ? ' (fällt aus)' : ''}`);
    const u = v.umstiege[i];
    if (u?.stufe === 'hotel') { const { stadt, naechte } = v.uebernachtung; fahrt.push(naechte ? `Unterbruch in ${stadt}: ${naechte} ${naechte === 1 ? 'Nacht' : 'Nächte'}` : `Übernachtung in ${stadt}`); fahrt.push(...zubringer('Nacht')); }
    if (u?.stufe === 'halt') fahrt.push(`Unterbruch in ${v.unterbruch.stadt}: ${dauer(u.minuten)}`);
    if (v.offen?.vorZug === i + 1) fahrt.push(...selbst('Mitte'));
    if (u?.stufe === 'nacht') fahrt.push(`Achtung: In ${u.ort} brauchst du eine Übernachtung.`);
    if (u?.stufe === 'kritisch') fahrt.push(`Achtung: Nur ${dauer(u.minuten)} zum Umsteigen in ${u.ort}, das ist zu knapp.`);
  });
  fahrt.push(...zubringer('Ziel'), ...selbst('Ziel'));
  const tickets = v.kaeufe.map((k) => {
    const strecke = `${k.von} – ${k.nach}, ${k.zuege.join(' + ')}`;
    if (k.frei) return `${k.nr}. ${strecke}: mit GA nicht nötig`;
    const p = preisVon(k);
    const url = k.link?.url ?? k.shop?.url ?? (/^https?:\/\//.test(k.betreiberUrl ?? '') ? k.betreiberUrl : null);
    return [`${k.nr}. ${k.shop?.name ?? 'Betreiber direkt'}: ${strecke}`, p && `Gesehener Preis: ${betragText(p.betrag, p.waehrung)}${k.personen > 1 ? ` für ${k.personen} Personen` : ''}`, url].filter(Boolean).join('\n');
  });
  const umstiege = v.umstiege.filter((u) => u.stufe !== 'hotel' && u.stufe !== 'halt').length;
  return [
    `${frage.von.name} – ${frage.nach.name}${frage.via ? ` über ${frage.via.ort.name}` : ''}, ${datumText(v.ab.datum)}`,
    `${v.ab.zeit} – ${v.an.zeit}${spaeter(v.ab.datum, v.an.datum)}, ${v.dauer}, ${umstiege ? `${umstiege} ${umstiege === 1 ? 'Umstieg' : 'Umstiege'}` : 'direkt'}`,
    '', 'So fährst du', ...fahrt,
    '', 'So kaufst du', v.plan, ...tickets,
    ...(gesamt ? ['', `Zusammen ${gesamt}`] : []),
    '', v.geschaetzt || v.zuege.some((z) => z.vom) ? `Der Fahrplan ist geschätzt (Stand ${datumText(stand)}). Zeiten und Zugnummern können abweichen.` : `Fahrplan vom ${datumText(stand)}. Kontrollier Zeiten und Preise vor dem Kauf im Shop.`,
  ].join('\n');
}
