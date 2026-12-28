// Wer das Tool betreibt und wo der Quellcode liegt, steht nicht im Code, sondern in den Einstellungen des Dienstes:
// KONTAKT_NAME, KONTAKT_ADRESSE (Zeilen mit | getrennt), KONTAKT_MAIL und QUELLCODE (Adresse des Repositorys).
const sicher = (t) => t.replace(/[&<>"']/g, (z) => `&#${z.charCodeAt(0)};`);

/** null, solange eine Angabe fehlt. Ohne sie wird der Dienst nicht öffentlich (dienst.mjs). */
export function kontaktAus(env) {
  const [name, adresse, mail, quellcode] = [env.KONTAKT_NAME, env.KONTAKT_ADRESSE, env.KONTAKT_MAIL, env.QUELLCODE].map((t) => String(t ?? '').trim());
  const zeilen = adresse.split('|').map((z) => z.trim()).filter(Boolean);
  const gut = name && zeilen.length > 1 && /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(mail) && /^https:\/\/[^\s"<>]+$/.test(quellcode);
  return gut ? { name, zeilen, mail, quellcode } : null;
}

/** Setzt die Angaben in eine Seite ein, wo <!--KONTAKT--> und <!--QUELLCODE--> stehen. */
export function mitKontakt(html, k) {
  const teile = {
    KONTAKT: k ? `<address>${[k.name, ...k.zeilen].map(sicher).join('<br>')}<br><a href="mailto:${sicher(k.mail)}">${sicher(k.mail)}</a></address>`
      : '<p>Dieses Exemplar läuft auf einem eigenen Rechner. Es ist kein Kontakt eingetragen.</p>',
    QUELLCODE: k ? `<a href="${sicher(k.quellcode)}" target="_blank" rel="noopener">Quellcode auf ${sicher(new URL(k.quellcode).hostname)}</a>` : 'Quellcode',
  };
  return html.replace(/<!--(KONTAKT|QUELLCODE)-->/g, (_, n) => teile[n]);
}
