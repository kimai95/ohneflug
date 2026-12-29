// Zeiten: Eingabe in Ortszeit am Abfahrtsort, Ausgabe in Ortszeit je Bahnhof.

function teile(date, tz) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  return Object.fromEntries(f.formatToParts(date).map((p) => [p.type, p.value]));
}

export function ortszeitNachUtc(datum, zeit, tz) {
  const soll = Date.parse(`${datum}T${zeit}:00Z`);
  if (Number.isNaN(soll)) throw new RangeError('Datum oder Zeit ungültig');
  let utc = soll;
  for (let i = 0; i < 2; i += 1) {
    const t = teile(new Date(utc), tz);
    const ist = Date.parse(`${t.year}-${t.month}-${t.day}T${t.hour}:${t.minute}:${t.second}Z`);
    utc += soll - ist;
  }
  return new Date(utc);
}

export function ortszeit(iso, tz) {
  const t = teile(new Date(iso), tz || 'Europe/Zurich');
  return { datum: `${t.year}-${t.month}-${t.day}`, zeit: `${t.hour}:${t.minute}` };
}

export const minutenZwischen = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 60000);

export function tageZwischen(vonDatum, bisDatum) {
  return Math.round((Date.parse(`${bisDatum}T00:00:00Z`) - Date.parse(`${vonDatum}T00:00:00Z`)) / 86400000);
}

export function datumPlus(datum, tage) {
  return new Date(Date.parse(`${datum}T00:00:00Z`) + tage * 86400000).toISOString().slice(0, 10);
}

/** Liegt zwischen zwei Tagen ein Fahrplanwechsel? In Europa ist er am Tag nach dem zweiten Samstag im Dezember. */
export function fahrplanwechsel(von, bis) {
  for (let j = Number(von.slice(0, 4)); j <= Number(bis.slice(0, 4)); j += 1) {
    const wechsel = `${j}-12-${String(15 - new Date(`${j}-12-01T00:00:00Z`).getUTCDay()).padStart(2, '0')}`;
    if (von < wechsel && wechsel <= bis) return true;
  }
  return false;
}

export function datumText(datum) {
  const [j, m, t] = datum.split('-').map(Number);
  return `${t}.${m}.${j}`;
}

export function dauerText(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h >= 48) return [`${Math.floor(h / 24)} Tage`, h % 24 && `${h % 24} Std.`].filter(Boolean).join(' ');
  if (!h) return `${m} Min.`;
  return m ? `${h} Std. ${m} Min.` : `${h} Std.`;
}
