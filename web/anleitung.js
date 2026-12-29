// Seite «App und Konto»: klappt die Schritte für das eigene Gerät auf und bietet das Installieren direkt an, wo der Browser es kann.
const $ = (id) => document.getElementById(id);
const text = navigator.userAgent;
const iphone = /iPhone|iPad|iPod/.test(text) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const meines = iphone ? 'iphone' : /Android/.test(text) ? 'android' : 'computer';
for (const d of document.querySelectorAll('.geraet')) d.open = d.id === meines;

const alsApp = matchMedia('(display-mode: standalone)');
function schonDa() {
  $('app-satz').textContent = 'Du benutzt «Ohne Flug» schon als App. So legst du sie auf einem anderen Gerät an:';
  $('installieren').hidden = true;
  $(meines).open = false;
}
if (navigator.standalone === true || alsApp.matches) schonDa();

// Chrome und Edge melden, dass sie die Seite als App anlegen können. Dann genügt ein Tipp.
let angebot = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); angebot = e; $('installieren').hidden = false; });
addEventListener('appinstalled', schonDa);
$('installieren').addEventListener('click', async () => {
  $('installieren').hidden = true; // der Browser fragt je Angebot nur einmal, die Schritte darunter gelten weiter
  await angebot.prompt();
});
