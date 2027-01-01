# Ohne Flug

Mit Zug, Fernbus und Schiff durch Europa, ab der Schweiz. Das Programm heisst innen `zugsuche`: An diesem Namen hängen gespeicherte Reisen und Geräte, darum bleibt er.

Sucht Verbindungen mit Zug, Fernbus und Fähre in Europa und sagt, wo man welches Ticket kauft. Tagespreise kennt nur der Shop: Man trägt sie beim Ticket ein, das Tool zählt sie in Franken zusammen. Für Züge innerhalb von Frankreich zeigt es die Preisspanne der SNCF.

Dazu kommen zwei Hilfen vor und nach dem Kauf: die Karte «Wohin?» für alle, die noch kein Ziel haben, und der Reisetag mit echten Zeiten und Plan B.

## Starten

    npm start          # http://127.0.0.1:4391
    npm test

Es braucht Node 22 oder neuer und keine weiteren Pakete. Auf dem eigenen Rechner läuft es ohne Anmeldung und ist nur von dort erreichbar.

Vor dem regelmässigen Gebrauch: `ZUGSUCHE_KONTAKT` setzen (E-Mail oder Website). Der Fahrplandienst Transitous verlangt eine Kontaktangabe, siehe [Bedingungen](#bedingungen-des-fahrplandienstes).

## Bei Cloudflare

Der gleiche Code läuft als Worker `zugsuche` (`src/dienst.mjs`, `wrangler.json`), mit einer Datenbank (SQLite im Durable Object, EU).

| Wer | Adresse | Was der Dienst speichert |
|---|---|---|
| Besuch, ohne Konto | Hauptadresse | nichts zur Person. Gemerkte Reisen liegen im Browser (`web/ablage.js`) und kommen mit der Anfrage |
| Konto, selbst eingerichtet | Hauptadresse, Anmeldung unter `/anmelden` | Passkey, Reisen, Tag der Einrichtung und der letzten Benutzung. Kein Name |
| Eingeladene Person | Hauptadresse. Solange sie geschlossen ist: `GASTHAUS` | Name, Passkey, Reisen, Geräte für Meldungen |
| Betreiber | Hauptadresse, Anmeldung unter `/betreiber` | Reisen, Geräte für Meldungen |

**Besuch.** Alle Suchen teilen sich eine Schlange beim Fahrplandienst. Darum laufen ohne Anmeldung höchstens sechs Suchen gleichzeitig, zwei davon aus dem gleichen Netz (`GRENZE` in `src/anwendung.mjs`). Dazu kommt eine Bremse je Netz und Minute (`BESUCHSGRENZE`, `SUCHGRENZE` in `wrangler.json`).

**Notbremse.** Damit niemand den Fahrplandienst überlastet, auch kein Programm, gehen für Besuche und Konten am Tag höchstens 600 Verbindungsabfragen hinaus (`BESUCH_TAG` in `wrangler.json`), alle zusammen, und je Netz höchstens 100 in der Stunde (`BESUCH_STUNDE`). Das letzte Sechstel des Tages bleibt für Plan B am Reisetag frei. Abfragen nach Zeiten und Orten sind leichter, davon gehen fünfmal so viele. Was schon gespeichert ist, kommt weiterhin. Betreiber und Eingeladene kennen keine Grenze.

**Konto.** Wer Reisen auf allen Geräten haben will, richtet unter `/anmelden?neu` selbst einen Passkey ein, ohne Namen und E-Mail-Adresse. Die Reisen aus dem Browser ziehen dabei um (`zieheUm` in `web/ablage.js`). Ein Konto speichert höchstens 30 Reisen und bekommt keine Meldungen. Beim Suchen gelten die Grenzen für Besuche. Neue Konten gibt es höchstens `KONTEN_TAG` am Tag (`wrangler.json`, 0 schaltet sie aus), fünf je Netz und Stunde und 2000 im Ganzen. Die Person löscht ihr Konto selbst unter «Zugang». Nach einem Jahr ohne Benutzung löscht es der Dienst.

**Eingeladene.** Der Betreiber erzeugt unter «Zugang» einen Link (einmal gültig, sieben Tage). Die Person richtet damit einen Passkey ein (Face ID, Fingerabdruck oder Gerätecode) und ist danach 90 Tage ab dem letzten Besuch angemeldet (`src/zugang.mjs`, `web/anmelden.*`). Gespeichert sind nur Prüfsummen von Einladung und Sitzung. Auf der Adresse `GASTHAUS` gibt es ohne Anmeldung nur die Dateien aus der Liste `OFFEN` in `src/dienst.mjs`, dazu Kontakt und Datenschutz. Ist die Hauptadresse öffentlich, führt `GASTHAUS` dorthin, auch mit einem alten Einladungslink. Ein Passkey gilt nur auf der Adresse, auf der er entstanden ist: Wer sich schon auf `GASTHAUS` eingerichtet hat, braucht dann eine neue Einladung und behält die Reisen.

**Betreiber.** Er weist sich bei Cloudflare Access aus. Der Dienst prüft die Marke (`src/anmeldung.mjs`) und gibt ihm eine Sitzung für 30 Tage. Nötig sind `ACCESS_TEAM` (Name des Zero-Trust-Teams) und `ACCESS_AUD` (Application Audience Tag der Access-Anwendung).

### Einstellungen

Die Angaben zum Betrieb stehen nicht im Code: `wrangler secret put <Name>`.

| Name | Wofür |
|---|---|
| `ACCESS_TEAM`, `ACCESS_AUD` | Anmeldung des Betreibers |
| `KONTAKT_NAME`, `KONTAKT_ADRESSE`, `KONTAKT_MAIL` | Seiten «Kontakt» und «Datenschutz». Die Zeilen der Adresse trennt ein `|` |
| `QUELLCODE` | Adresse des öffentlichen Repositorys, steht auf der Seite «Kontakt» |
| `ZUGSUCHE_KONTAKT` | Kontakt im User-Agent für Transitous, zum Beispiel die Adresse der Seite «Kontakt» |

### Öffentlich oder geschlossen

Mit `OEFFENTLICH` auf `nein` (`wrangler.json`) sieht niemand ohne Anmeldung etwas: Access steht vor der ganzen Hauptadresse. Mit `ja` ist die Suche offen, aber nur, wenn auch Kontakt und Quellcode angegeben sind. Fehlt etwas davon, bleibt sie geschlossen.

Reihenfolge beim Öffnen:

1. Einstellungen setzen, `OEFFENTLICH` auf `ja`, hochladen. Solange Access vor allem steht, ändert sich für Fremde nichts.
2. Als Betreiber `/betreiber` öffnen und prüfen, dass die eigenen Reisen da sind.
3. In Cloudflare die Access-Anwendung der Hauptadresse auf den Pfad `/betreiber` beschränken.
4. Ohne Anmeldung prüfen: Suche geht, `/api/gemerkt` antwortet mit 401, `/betreiber` führt zur Anmeldung.

Zurück geht es umgekehrt: zuerst Access wieder vor die ganze Adresse, dann `OEFFENTLICH` auf `nein`.

Protokolle sind ausgeschaltet (`observability`), weil sie Adressen und Aufrufe enthalten können. Zur Fehlersuche genügt `wrangler tail`: Es zeigt mit und speichert nichts.

Vor dem Veröffentlichen prüfen, dann hochladen. `wrangler` muss nicht hier installiert sein.

    npm test
    WRANGLER=<Pfad zu wrangler> node werkzeuge/dienst-pruefen.mjs
    WRANGLER=<Pfad zu wrangler> node werkzeuge/oeffentlich-pruefen.mjs
    wrangler deploy -c wrangler.json

## Aufbau

| Datei | Aufgabe |
|---|---|
| `src/fahrplan.mjs` | Abfragen beim Fahrplandienst Transitous, gedrosselt und zwischengespeichert |
| `src/regeln.mjs` | Kaufregeln je Bahn und Land, mit Quelle und Stand |
| `src/empfehlung.mjs` | Aufteilung in Tickets, Umsteigerisiko, Bewertung, Kaufplan |
| `src/suche.mjs` | Ablauf einer Suche, sucht bei zu knappen Umstiegen Züge früher und später |
| `src/anwendung.mjs` | Schnittstelle `/api/…`, gleich für beide Umgebungen |
| `src/auftrag.mjs` | Lange Suchen im Hintergrund: Stand melden, Ergebnis zehn Minuten behalten, verworfene Suchen beenden |
| `server.mjs`, `src/platte.mjs` | Eigener Rechner: Webserver, Ablage in Dateien |
| `src/dienst.mjs`, `src/anmeldung.mjs`, `src/datenbank.mjs` | Cloudflare: Dienst, Anmeldung, Ablage in der Datenbank |
| `src/speicher.mjs` | Antworten des Fahrplandiensts 24 Stunden behalten |
| `src/zaehler.mjs` | Abfragen pro Tag zählen, 30 Tage lang. Nur Zahlen, keine Angaben zu Personen oder Suchen |
| `src/bremse.mjs` | Notbremse für Besuche und Konten |
| `src/zugang.mjs`, `web/anmelden.*`, `web/zugang.*` | Einladungen, Konten, Passkeys und Sitzungen |
| `src/merkliste.mjs` | Gemerkte Reisen, Verkaufsstand von heute, Kalendereintrag |
| `src/wohin.mjs`, `web/wohin.js` | Karte «Wohin?»: Antwort lesen und verkleinern, Ziele nach Reisezeit ordnen |
| `daten/ziele.txt`, `daten/ziele.json` | 217 Reiseziele mit Merkmalen und einem Satz, gebaut mit `node werkzeuge/ziele-bauen.mjs daten/ziele.txt` |
| `src/unterwegs.mjs`, `web/unterwegs.js` | Reisetag: echte Zeiten, Stand der Anschlüsse, Plan B, Ticketregeln bei Verspätung |
| `src/waechter.mjs` | Wächter: schaut nach gemerkten Reisen und meldet nur, was sich geändert hat |
| `src/melder.mjs`, `src/push.mjs` | Geräte für Meldungen, verschlüsselter Versand |
| `web/meldungen.js`, `web/sw.js`, `web/app.webmanifest` | Meldungen einschalten, anzeigen, App-Symbol |
| `src/filter.mjs` | Filter der Suche: erlaubte Werte, Verkehrsmittel für die Abfrage, Prüfung jeder Verbindung |
| `src/uebernachtung.mjs` | Städte für eine Nacht unterwegs wählen und zwei Tagesreisen verbinden |
| `src/reisende.mjs` | Personenzahl, Halbtax und GA: welches Ticket es braucht und wo das Abo hilft |
| `src/faehren.mjs` | Fährlinien wählen und mit Zug, Hafenweg und Check-in verketten |
| `src/faehrtabelle.mjs` | Neue Fährzeiten im Betrieb holen, prüfen und einsetzen |
| `src/shoplinks.mjs` | Links in die Shops mit Strecke und Datum |
| `src/preise.mjs`, `daten/preise-frankreich.json` | Preisspannen der SNCF und Wechselkurse der Europäischen Zentralbank |
| `web/preise.js`, `web/teilen.js` | Eingetragene Preise lesen, umrechnen und zusammenzählen, Reise als Text zum Verschicken |
| `src/land.mjs`, `src/zeit.mjs`, `src/orte.mjs`, `src/bahnhoefe.mjs` | Land und Gebiet, Ortszeiten, Ortsvorschläge, Bahnhofsnummern |
| `daten/faehren.json` | Fährfahrpläne, von Hand gelesen, nachgeführt nach [werkzeuge/FAEHREN.md](werkzeuge/FAEHREN.md) |
| `daten/anschluesse.json` | Bus und Metro ab Häfen, die der Fahrplandienst nicht kennt (Griechenland, Albanien) |
| `daten/weitere-orte.json` | Ziele ohne Bahnhof, etwa Santorini oder Dubrovnik, und andere Namen dafür: «Nordkap» führt nach Honningsvåg. `"bus"` am Schluss heisst: Dorthin sucht das Tool auch mit Linienbus |
| `daten/bahnhoefe.json` | 31'296 Bahnhöfe, erzeugt mit `werkzeuge/bahnhoefe-holen.mjs` aus der Liste von Trainline (ODbL) und Fintraffic (CC BY 4.0) |
| `daten/staedte.json` | Städteliste, erzeugt mit `npm run staedte` |
| `web/` | Oberfläche, `rueckplan.js` rät zur Kaufreihenfolge für Hin- und Rückfahrt |
| `web/szene.js` | Gezeichnete Bilder als SVG: die Szene mit Zug und Schiff und zehn Städte. `bildFuer(ort)` sagt, ob es zu einem Ort ein Bild gibt |
| `web/stil.css` | Aussehen. Hell ist es ein Reiseplakat, dunkel ein Nachtzug, je nach Einstellung des Geräts. Alle Farben stehen oben als Variablen, auch die der Karte und der Bilder. Schriften sind die des Geräts (Futura und Didot bei Apple, sonst ein Ersatz) |
| `web/ueber.html` | Seite «Über das Tool»: was es kann, was fehlt, Quellen |
| `web/anleitung.*` | Seite «App und Konto»: Schritte je Gerät. Die Bezeichnungen der Menüs stammen aus den Hilfeseiten von [Apple](https://support.apple.com/de-de/guide/iphone/iphea86e5236/ios) und [Google](https://support.google.com/chrome/answer/9658361?hl=de) (Stand 29.12.2026) und ändern sich mit neuen Versionen |
| `web/kontakt.html`, `web/datenschutz.html`, `src/kontakt.mjs` | Kontakt und Datenschutz. Die Angaben setzt der Dienst beim Ausliefern ein |
| `web/ablage.js` | Wo die gemerkten Reisen liegen: beim Dienst oder nur im Browser |
| `web/karte.js`, `web/karte.json` | Karte mit der gewählten Reise in den Ticketfarben. Die Daten baut `werkzeuge/karte-bauen.mjs` aus der Bahnhofsliste und den Küsten von Natural Earth (gemeinfrei) |
| `werkzeuge/strecken-zeigen.mjs` | Mehrere Strecken als Text prüfen |

## Bedingungen des Fahrplandienstes

Transitous (https://transitous.org/api/) ist frei, aber mit Regeln:

- keine kommerzielle Nutzung, auch keine Werbung
- Quellcode der ganzen Anwendung unter einer offenen Lizenz veröffentlichen
- sichtbarer Link auf die Quellen, steht im Seitenfuss
- Kontaktangabe im User-Agent: vor regelmässigem Gebrauch `ZUGSUCHE_KONTAKT` setzen (E-Mail oder Website)
- bei mehr als 720 Verbindungsabfragen pro Tag vorher absprechen. Das Tool zählt mit (`src/zaehler.mjs`) und zeigt dem Betreiber die Zahlen der letzten Tage unter «Zugang». Eine Grenze gibt es nur für Besuche ohne Anmeldung, siehe «Notbremse» unter [Bei Cloudflare](#bei-cloudflare). Eine Suche braucht 2 bis 6, mit Fähre oder Übernachtung bis etwa 18. Mit Rückfahrt ist es das Doppelte. Genau gleiche Suchen kosten 24 Stunden lang nichts, auch nach einem Neustart. «Wohin?» braucht eine Abfrage, der Reisetag je Zug eine pro Minute rund um Abfahrt und Ankunft, sonst alle fünf Minuten, und nur solange die Seite offen und sichtbar ist.

## Lange Suchen

Nach gut einem Dutzend Abfragen kurz nacheinander bremst der Fahrplandienst auf rund 2,7 Sekunden je Abfrage (gemessen am 27.12.2026). Eine Suche mit Übernachtung dauert dann bis zu einer Minute. Ein Handy bricht eine einzelne Anfrage vorher ab.

- `POST /api/suche` und `POST /api/wohin` antworten nach höchstens 2,5 Sekunden: mit dem Ergebnis oder mit 202, Auftragsnummer und Stand. Danach fragt die Seite unter `GET /api/auftrag/<nummer>` nach.
- Die Suche läuft beim Dienst weiter, wenn die Verbindung abreisst, der Bildschirm sperrt oder die Seite neu lädt. Nach dem Neuladen nimmt die Seite sie einmal von selbst wieder auf.
- Sucht die Seite etwas anderes, beendet `DELETE /api/auftrag/<nummer>` die alte Suche vor der nächsten Abfrage.
- Die Aufträge liegen nur im Arbeitsspeicher. Nach einem Neustart beginnt die Suche neu, die schon geholten Antworten kommen aus der Ablage.

## Orte ohne Bahnhof

- `src/orte.mjs` schaut zuerst in die eigenen Listen. Ist noch unklar, was gemeint ist, fragt es den Fahrplandienst nach Ortschaften (OpenStreetMap). Das ist eine leichte Abfrage. Bei bekannten Städten fällt sie weg.
- Solche Orte tragen `linienbus: true`. Die Suche nimmt dann Linienbus, Seilbahn und kleine Fähre von Anfang an dazu, bis 40 Minuten zu Fuss zur Haltestelle. Findet sie mit der Bahn allein nichts, tut sie das auch bei Bahnhöfen.
- In einer solchen Reise zählt der Bus aufs Land als eigene Fahrt mit genauer Zeit, sonst wäre er nur Nahverkehr. Mehrere Linienbusse des gleichen Betreibers sind ein Ticket.
- In Island fahren die Überlandbusse nur an einzelnen Tagen, darum sucht das Tool dort bis zu drei Tage weit.
- Findet es nichts, sagt `luecke` in der Antwort, warum: `pause` (das Schiff fährt erst später wieder), `vorbei`, `ohne` (Linie ohne Fahrplan), `keins` (keine Fähre in der Tabelle) oder `ort` mit einer Stadt in der Nähe.

## In den Shops nachgeprüft

Eigene Suche am 26.12.2026, eine erwachsene Person ohne Ermässigung, 2. Klasse, bis zum Preis und ohne Kauf:

| Empfehlung | Ergebnis im Shop |
|---|---|
| Bern–Amsterdam, 20.1.2027, Deutsche Bahn | stimmt: 07:04–15:29, ICE 374 + ICE 126, ein Preis ab 79.99 € |
| Zürich–Barcelona, 20.1.2027, SNCF Connect | stimmt: 09:34–21:35, Lyria 9210 + TGV 9715, ein Preis von 152 € |
| Genf–Lyon, 20.1.2027, SNCF Connect | stimmt: 11:24–13:26, TER, 35.10 € |
| Lyon–Madrid, 20.1.2027, Renfe | nur einzeln: Lyon–Barcelona ab 55 €, Barcelona–Madrid ab 31.15 € |
| Lyon–Madrid, 27.1.2027, Renfe | durchgehend: 14:35–23:44, 79.44 € |
| Paris–London, 20.1.2027, Eurostar | stimmt: 07:07–08:30, ab 49.50 £ |
| Mailand–Rom, 20.1.2027, Trenitalia | wird verkauft, ab 37.90 € (Suche ab 12 Uhr) |
| Warschau–Krakau, 20.1.2027, PKP Intercity | stimmt: 07:35–09:59, ab 47 Zloty |
| London–Edinburgh, 20.1.2027, National Rail | stimmt: 07:30–11:38, ab 70.70 £ |
| Stockholm–Göteborg, 20.1.2027, SJ | wird verkauft, ab 245 Kronen |
| Oslo–Bergen, 20.1.2027, Vy | wird verkauft, ab 759 Kronen |
| Travemünde–Helsinki, 21.1.2027, Finnlines | stimmt: 02:00 bis 22.1., 10:00, 340 € mit Innenkabine |
| Bari–Patras, 21.1.2027, Superfast Ferries | stimmt: 19:00 bis 22.1., 12:30, ab 74.20 € |

Alle übrigen Empfehlungen sind nicht in den Shops geprüft.

## Links in die Shops

Am 26.12.2026 im Browser ausprobiert:

- Zeigen direkt Verbindungen: Deutsche Bahn, SBB, SNCF Connect, Eurostar, SJ, Vy, PKP Intercity, National Rail
- Füllen nur die Suche aus: Renfe, VR
- Nicht möglich: Trenitalia (verschlüsselter Link), ČD (Zufallsnummer je Suche)
- Nicht geprüft: ÖBB (Schutz gegen automatische Zugriffe)

Fähren (`faehrlink` in `src/shoplinks.mjs`, je Linie ein Kürzel, alle im Shop abgelesen, ohne Kauf):

- Zeigen direkt die Abfahrt: Tallink und Silja, GNV, Ventouris, Tirrenia (nur Civitavecchia–Olbia), DFDS (ohne Algeciras–Tanger Med; Kiel–Klaipėda und Tage ohne Schiff zeigen nur das Formular)
- Füllen Strecke und Datum aus: Finnlines, Stena Line, Grimaldi, TT-Line, Color Line
- Nicht möglich, dort öffnet sich nur die Buchungsseite: Brittany Ferries, Irish Ferries, Corsica Ferries, Adria Ferries, Baleària, Trasmed, Superfast, Moby, Tirrenia Genua–Porto Torres
- Nicht geprüft: Viking Line (Schutz gegen automatische Zugriffe) und die kleineren Reedereien

Zu beachten:

- DFDS zeigt bei einem unbekannten Kürzel ohne Meldung Calais–Dover. Kürzel darum nie raten.
- Tallink braucht `voyageType=ONE_WAY`. Sonst erscheint bei Nachtschiffen eine Minikreuzfahrt mit Rückfahrt.
- Fährt an dem Tag kein Schiff, springt Tallink zum nächsten, und Tirrenia öffnet die Startseite.

## Filter

Nachtzug (nur mit, ohne), höchstens 0 bis 3 Umstiege, Umsteigezeit ab 20 bis 60 Minuten, höchstens 1 oder 2 Tickets, nur Regionalzüge.

- Die Filter ändern schon die Abfrage und blenden nicht nur Treffer aus: 12 Stunden statt 6 und mehr Treffer. «Nur mit Nachtzug» sucht bis 1 Uhr nachts, dazu ab 15 Uhr ein zweites Mal ohne Schnellzüge.
- Passt nichts, sagt das Tool es. Es sucht nicht heimlich ohne Filter oder mit Fernbus weiter.
- Der Fahrplandienst kennzeichnet nicht jeden Nachtzug. Als Nachtzug gilt darum auch ein Zug, der spätestens um 1 Uhr losfährt, frühestens um 4 Uhr ankommt und mindestens 5 Stunden braucht, ausser Hochgeschwindigkeitszüge. Dort steht «fährt über Nacht», weil offen ist, ob es Betten gibt.
- In den deutschen Daten heisst der Nightjet nach seiner Linie, etwa «43N». Das Tool macht daraus die Zugnummer, etwa NJ 402.

## Via und Unterbruch

Der Knopf «Via» öffnet ein Feld zwischen «Von» und «Nach» (`src/via.mjs`, Angabe `via: { ort, stunden, naechte, ab }` bei `POST /api/suche`).

- Das Tool sucht die beiden Teile einzeln und setzt sie zusammen, auch mit Fähre. Das braucht etwa doppelt so viele Abfragen wie eine gewöhnliche Suche.
- Ohne Unterbruch ist es ein Umstieg. Hält ein Zug am Via-Ort, bleibt man sitzen. Beim Ticket steht, dass man im Shop «über …» eingeben soll.
- Mit Unterbruch gibt es bis zu vier Reisen und immer zwei Tickets. Die Zeit am Via-Ort zählt beim Vergleichen nicht, nur die Fahrzeit.
- Stunden zählen als Mindestdauer. Bei Nächten gilt «Weiter ab». Fährt an diesem Tag danach nichts mehr, sucht das Tool ab 05:00. Fährt gar nichts, werden es mehr Nächte, und das steht dabei.
- Bei «Ankunft bis» rechnet es vom Ziel her. Auf der Rückfahrt gilt der Via-Ort nur mit dem Häkchen «Auch auf der Rückfahrt».
- Grenzen: ein Via-Ort, höchstens 12 Stunden oder 14 Nächte.

## Übernachtung unterwegs

Das Häkchen «Stadt für eine Übernachtung vorschlagen» teilt die Reise auf zwei Tage auf, mit einer Nacht im Hotel.

- Das Tool wählt bis zu fünf grosse Städte auf dem Weg und zeigt die besten bis zu drei. Wer die Stadt schon kennt, gibt sie unter «Via» ein.
- Ankunft am ersten Tag bis 23:30, Weiterfahrt ab 06:00, dazwischen mindestens 8 Stunden.
- Ein Fernbus kommt nur dort dazu, wo die Bahn fehlt. Bern–Porto geht darum mit dem Zug bis Vigo und von dort mit dem Bus.
- Bei «Ankunft bis» gilt das Datum für den zweiten Tag.
- Geht es ab einer Stadt nicht mit der Bahn weiter, fragt das Tool das für weiter entfernte Städte nicht nochmals. Kommt man von zwei Städten nicht ans Ziel, hört es auf.
- Gibt es in zwei Tagen nichts, zeigt es die Reise ohne Hotel und sagt das, etwa Bern–Istanbul.
- Grenzen: nur eine Nacht. Für Reisen mit Fähre muss man den Ort unter «Via» selbst angeben. Mit dem Filter «nur mit Nachtzug» geht es nicht zusammen.

## Wohin?

«Noch kein Ziel?» braucht nur Startort, Datum und Zeit. Eine einzige Abfrage (`/v1/one-to-all`) liefert alle Halte, die man in 14 Stunden mit der Bahn erreicht.

- Die Antwort ist rund 45 MB gross. `leseHalte` liest sie Stück für Stück und behält je Feld von rund 5 km nur die kürzeste Zeit. An die Seite gehen rund 200 KB.
- Ein Ziel gilt als erreicht, wenn der Zug höchstens 2,2 km vom Bahnhof des Ziels entfernt hält, bei Grossstädten 6 km.
- Die Zeit zählt ab der eingegebenen Abfahrtszeit, samt Warten. Umsteigezeiten sind die des Fahrplandiensts und können knapp sein. Erst die Suche danach prüft sie.
- Schieberegler und Merkmale brauchen keine neue Abfrage.
- Grenzen: ohne Fähren und Fernbusse, höchstens 14 Stunden. Die Merkmale und Sätze in `daten/ziele.txt` sind von Hand geschrieben.

## Reisetag

Der Knopf «Reisetag und Plan B» steht bei jeder gemerkten Reise. Am Tag der Reise öffnet sich die Ansicht von selbst.

- Ab 24 Stunden vor der Abfahrt sucht das Tool jeden Zug an seinem Bahnhof (`/v5/stoptimes`) und liest dann seinen Lauf (`/v5/trip`): Verspätung, Gleis, Ausfall. Kommt der Zug aus zwei Quellen, gilt die mit echten Zeiten.
- Ein Anschluss gilt am gleichen Bahnhof als knapp unter 8 Minuten und als verpasst unter 4 Minuten. Bei Bahnhofswechsel, Check-in und Hafen zählen die Zeiten aus der Suche. Das sind eigene Richtwerte.
- «Was, wenn ich … verpasse?» geht auch lange vor der Reise. Es zeigt bis zu drei nächste Verbindungen und was mit dem Ticket gilt.
- «Damit weiterreisen» merkt die neue Verbindung und zeigt ihren Reisetag. Gekauft wird nichts.
- Die Regeln stehen in `ticketregel`, je mit Quelle: EU-Recht (Your Europe), Abkommen zur Weiterreise (CIT, 1.8.2026), Zugbindung der DB. Die Regeln in der Schweiz sind nicht geprüft.
- Nicht jede Bahn liefert echte Zeiten. Geprüft in der Nacht auf den 27.12.2026: Es kamen welche von DB, ÖBB, NS, Eurostar, Trenitalia, SBB (ein Zug ab Basel) und Flytoget. Am Tag ist es noch nicht gemessen.
- Grenzen: Ohne Empfang bleibt der letzte Stand stehen.

## Meldungen aufs Handy

Unter «Gemerkte Reisen» lassen sich Meldungen je Gerät einschalten und mit einer Probemeldung prüfen. Je Reise lassen sie sich abwählen. Auf dem iPhone geht es nur in der App. Wie man sie anlegt, steht auf der Seite `/anleitung`.

- **Was gemeldet wird:** Ausfall, Verspätung der nächsten Abfahrt ab 5 Minuten und dann bei je 10 Minuten Änderung, neues Gleis, knapper oder verpasster Anschluss mit Plan B, Entwarnung, nach der Ankunft der Hinweis auf Geld zurück ab 60 Minuten. Dazu der Verkaufsstart um 9 Uhr.
- **Wann der Wächter schaut:** ab 24 Stunden vor der Abfahrt stündlich, ab 3 Stunden alle 10 Minuten, rund um Abfahrt und Ankunft alle 5 Minuten. Nachts ruht er, ausser es steht in den nächsten 3 Stunden etwas an.
- **Bei Cloudflare** weckt sich der Dienst selbst (`alarm` im Durable Object). Auf dem eigenen Rechner läuft der Wächter nur, solange das Programm läuft.
- **Datenschutz:** Der Inhalt ist für das Gerät verschlüsselt (RFC 8291, mit dem Beispiel der Norm geprüft). Apple, Google oder Mozilla sehen nur, dass etwas kommt. Als Kontakt steht eine neutrale Adresse im Ausweis. Der Dienst schickt nur an die Meldedienste der Browser.
- Das Schlüsselpaar erzeugt der Dienst selbst und behält es in der Datenbank, auf dem eigenen Rechner in `daten/meldungen.json` (nicht im Git). Geht es verloren, muss man die Meldungen neu einschalten.
- Kommt eine Meldung nicht an, versucht es der Wächter nach 5 Minuten nochmals. Meldet der Dienst das Gerät als abgemeldet, fällt es weg.
- Geprüft am 27.12.2026: echte Meldung in Firefox auf dem Mac. Auf dem iPhone kam die Probemeldung an.
- Grenzen: Ohne echte Zeiten der Bahn bleibt es still, auch bei Verspätung.

## Rückfahrt, Personen und Abos

- Die Rückfahrt ist eine zweite Suche mit eigenem Abschnitt. Das Tool sagt, ob man mit dem Kauf warten soll, bis auch sie im Verkauf ist.
- Beim Eurostar von und nach London und bei National Rail kann die Rückfahrkarte günstiger sein (Seat61). Diese beiden Shops öffnen sich mit beiden Daten.
- 1 bis 9 Erwachsene, je Abo gezählt. Kinder und Jugendliche fehlen, weil jede Bahn andere Altersgrenzen hat.
- Die Personenzahl geht mit an Deutsche Bahn, Eurostar, National Rail, DFDS und Ventouris (am 26.12.2026 mit 2 Personen ausprobiert). Bei den anderen Shops steht der Hinweis, sie dort einzustellen.
- GA und Halbtax nach den Angaben der SBB (`QUELLEN.sbbbed` und `sbbga`). Reisen alle mit GA, beginnt das Ticket ins Ausland erst beim letzten Schweizer Bahnhof. Reist nur ein Teil mit GA, gibt es dafür einen eigenen Link.
- Nicht amtlich belegt: dass das GA auch in den durchfahrenden Zügen ohne Platzpflicht, etwa nach Deutschland und Österreich, bis zum letzten Schweizer Halt gilt. Dafür fand sich nur eine private Seite. In Nachtzügen und Zügen mit Platzpflicht nimmt das Tool es nicht an.

## Gemerkte Reisen

«Reise merken» speichert eine Verbindung mit Tickets, Shop-Links und der Suche dahinter. Die Liste öffnet sich beim Start und über den Knopf «Gemerkte Reisen» oben rechts.

- Mit Zugang liegen sie in der Datenbank des Dienstes, auf dem eigenen Rechner in `daten/gemerkt.json` (steht nicht im Git). Ist die Datei beschädigt, meldet es das Tool und ändert sie nicht.
- Ohne Zugang liegen sie nur im Browser. Safari löscht sie nach sieben Tagen Gebrauch ohne Besuch auf der Seite, ausser in der App auf dem Home-Bildschirm ([WebKit](https://webkit.org/tracking-prevention/)). Meldungen aufs Handy gibt es dann nicht, weil der Dienst die Reise nicht kennt.
- Der Verkaufsstand gilt immer für heute. Das Tool rechnet ihn bei jedem Öffnen aus den gespeicherten Vorverkaufsfristen neu.
- Solange der Verkauf nicht sicher offen ist, gibt es einen Kalendereintrag (`.ics`): ganztägig am Verkaufsstart, Erinnerung um 9 Uhr, mit Tickets und Links. Bei mehreren Tickets zählt der späteste Verkaufsstart.
- Die Zeiten in der Liste bleiben auf dem Stand des Merkens, echte Zeiten zeigt der Reisetag. «Neu suchen» startet die gleiche Suche nochmals. Eine Rückfahrt wird als eigene Reise gemerkt.
- Andere Websites können die Liste nicht lesen oder ändern (`eigeneSeite` in `src/anwendung.mjs`).
- Für Versuche eine andere Datei nehmen: `ZUGSUCHE_MERKLISTE=<Datei>`, für die Geräte `ZUGSUCHE_MELDUNGEN=<Datei>`.

## Preise

- **Eingetragene Preise:** gelten für alle Reisenden zusammen und für dasselbe Ticket in jeder Verbindung. Sie liegen im Browser, bei gemerkten Reisen auch in der Merkliste. Nach dem Reisetag fallen sie aus dem Browser weg.
- **Wechselkurse:** Referenzkurse der Europäischen Zentralbank, höchstens einmal am Tag geholt. Fehlen sie, steht jede Währung einzeln da.
- **Frankreich:** tiefster und höchster Preis je Strecke, 2. Klasse, Normaltarif, für TGV INOUI, Ouigo und Intercités, Stand 24.12.2026. Züge ins Ausland und Regionalzüge stehen nicht in den Listen. Neu bauen: die Listen [TGV und Ouigo](https://www.data.gouv.fr/datasets/tarifs-tgv-inoui-et-ouigo) und [Intercités](https://www.data.gouv.fr/datasets/tarifs-intercites) (ODbL) als CSV laden, dann `node werkzeuge/preise-bauen.mjs <TGV-Liste> <Intercités-Liste> <Stand>`. Den Stand auch im Seitenfuss von `web/index.html` anpassen.

## Tagespreise

Die Preise eines Tags holt das Tool nicht selbst, sondern führt zur Ansicht im Shop (`tagespreise` in `src/shoplinks.mjs`). Angeschaut am 26.12.2026, ohne Kauf.

| Shop | Was du dort siehst | Im Tool |
|---|---|---|
| Deutsche Bahn | günstigster Preis in sechs Zeitfenstern des Tags, Pfeile zum nächsten Tag, nur Angebote der DB (`&bp=true` am Shop-Link) | Knopf |
| Eurostar | Preiskalender je Monat, 25 Strecken | Knopf |
| SNCF Connect, Renfe, GNV | Preise der Tage davor und danach | Hinweis, der Shop-Link führt schon dorthin |
| Tallink und Silja | Preis jeder Abfahrt unter «Reisedetails», «Bearbeiten» | Hinweis |
| ÖBB | Häkchen «Bester Preis», laut Website der ÖBB, im Shop nicht geprüft | Hinweis |

- Keine Tagespreise gefunden: SJ, Vy. DFDS zeigt nur einen Tag, mit Pfeilen. Nicht beurteilt: Nightjet und PKP (Seite lud nicht fertig), SBB, VR, National Rail, Color Line und alle Shops ohne eigenen Link.
- Eurostar zeigt bei einer unbekannten Strecke ohne Meldung Paris–London. Darum nur Strecken aus `EUROSTAR_KALENDER`.
- Der Knopf fehlt bei festen Preisen, vor Verkaufsbeginn und bei der Deutschen Bahn am Reisetag selbst.
- Links zur Deutschen Bahn von Hand prüfen.
- Echte Preise im Tool selbst gehen nur mit einem Anbieter und seiner Zustimmung (geprüft am 27.12.2026):
  - [All Aboard](https://allaboard.eu/docs/intro/getting-started): 30 Bahnen in der Schweiz, dazu DB, SNCF, Trenitalia, ÖBB, Renfe, Eurostar. Der [Vertrag](https://allaboard.eu/trust/services-agreement) lässt auch Personen zu, das Formular fragt nach einer Firma. Abfragen nur für echte Reisen. Kosten und Halbtax nicht angegeben.
  - [Tictactrip](https://developers.tictactrip.eu/): nur mit Vertrag, Einrichtungsgebühr und Jahreslizenz.
  - [OJP Fare](https://opentransportdata.swiss/en/cookbook/ojp-fare/): nur Schweiz, mit Halbtax und Spartickets, aber erst als Testsystem und unverbindlich.

## Fähren

762 Linien je Richtung und Reederei, 742 davon mit Fahrplan (erstmals gelesen am 26.12.2026, Quellen stehen bei jeder Linie, das Datum der letzten Lesung im Feld `gelesen`).

- Ohne Landweg (Finnland, Irland, Griechenland, Sardinien, Korsika, Balearen, Marokko, Algerien, Tunesien und andere) sucht das Tool die Fähre von selbst. Sonst mit dem Häkchen «Fähren zeigen».
- Für viele Linien sind erst die Fahrten bis Anfang Januar 2027 belegt. Danach nimmt das Tool den gleichen Wochentag der letzten belegten Woche und nennt die Zeit «nur Richtwert». Ein schon bekannter Sommerfahrplan steht daneben im Feld `spaeter`.
- Saisonlinien zeigt es nur in ihrer Saison.
- Einzelne Tage ohne Schiff stehen im Feld `ausfall` (bisher Stockholm–Turku von Silja im Januar 2027 und Kiel–Oslo von Color Line vom 10.01. bis 05.02.2027, dort fährt nur jeden zweiten Tag ein Schiff).
- Ein Schiff, das den grössten Teil des Wegs abdeckt, etwa Kiel–Oslo, fällt bei der Vorauswahl nie weg.
- Korsika und Sardinien: alle Strecken von Corsica Ferries, dazu Bonifacio–Santa Teresa mit Ichnusa Lines. Dort ist jede Abfahrt einzeln belegt (Feld `lueckenlos`): Vor der ersten und nach der letzten zeigt das Tool nichts.
- Kleine Inseln stehen in `src/land.mjs` (`INSELN`) als eigenes Gebiet, sobald sie eine Linie in der Tabelle haben. Alle anderen zählen zum Festland, dort kennt der Fahrplandienst das Schiff (Schottland, Dänemark, Norwegen, Åland).
- Griechenland: Die Zeiten stammen vom Fährportal GTP, nicht von den Reedereien (zwei Stichproben am 29.12.2026: je sieben Strecken, alle richtig). Wo der Sommer 2027 noch nicht veröffentlicht war, etwa für Samos, Chios, Lesbos, die Sporaden und Thasos, sind die Zeiten im Sommer Richtwerte. Fähren von Insel zu Insel fehlen.
- Kroatien: amtliche Jahresfahrpläne 2027 der Agentur für Küstenlinien und der Jadrolinija. Die Katamarane von Krilo waren noch nicht veröffentlicht.
- Liparische und Ägadische Inseln: Liberty Lines nennt nur Abfahrten, die Ankunft ist aus der Fahrzeit bei Fährportalen berechnet. Nach Panarea ist es die längste belegte Fahrzeit.
- Marokko und Tunesien: Von den meisten Linien sind nur die nächsten rund zehn Abfahrten belegt (traghetti.com, am 29.12.2026 alle mit der Seite verglichen). Bei GNV ab Genua und Sète ist die Ankunft aus der längsten Fahrzeit berechnet, die die Reederei nennt. Marokko gilt seit 20.09.2026 dauerhaft als UTC+0.
- Algerien: nur Corsica Linea im Februar und März 2027. Von Algérie Ferries waren keine Abfahrten mit Datum zu finden, darum fehlen Oran und Alicante–Algier.
- Ceuta und Melilla zählen zum Gebiet Marokko: Von dort geht es über Land weiter.
- Türkei: Bodrum, Çeşme, Ayvalık, Marmaris und Kaş ab den griechischen Inseln, belegt bis Ende Januar 2027, die Ankunft aus der üblichen Fahrzeit berechnet. Türkische Häfen sind in den Ketten ein eigenes Gebiet. So führt keine Reise nach Westeuropa über die Türkei.
- Bis zu drei Schiffe nacheinander, wenn es mit weniger nicht geht (Kastellorizo, Bodrum). Alle fahren so spät, wie es für das letzte noch reicht.
- Den Landweg zwischen zwei Häfen, etwa Patras–Piräus, kennt der Fahrplandienst nicht. Das Tool rechnet ihn mit einer festen Dauer aus `daten/anschluesse.json` ein, sonst mit einer Schätzung nach Distanz, und sagt, dass man ihn selbst plant. Fehlen in einer Reise zwei Teilstücke, zeigt es sie nicht.
- Kanalinseln, Isle of Man und Scilly: Jahresfahrpläne 2027 der Reedereien. Beim Steam Packet ist die Ankunft aus der Fahrzeit im älteren Fahrplan berechnet, Dublin und Larne fehlen.
- Kanaren: ab Huelva (Fred. Olsen, belegt bis Mai 2027) und ab Cádiz (Baleària, nur Hinweg, ein Wochenmuster ohne Enddatum).
- Absichtlich nicht dabei: Fromentine–Île d’Yeu, dort hängen die Zeiten von den Gezeiten ab, das gibt je Richtung über 600 Zeilen.
- Absichtlich nicht dabei: Taşucu–Girne. Die Republik Zypern anerkennt die Häfen im Norden nicht als Einreiseort.
- Kein Fahrplan gefunden: Ċirkewwa–Gozo (nur als Bild), Piräus–Limassol, Split–Dubrovnik (Krilo), Roscoff–Cork, Bari–Dubrovnik, Bari–Bar, Ancona–Zadar, Samos–Kuşadası, Santa Pola–Tabarca, Marseille–Frioul, Anzio–Ponza, Terracina–Ponza, Genua–Olbia (Moby), Dover–Calais zu Fuss und weitere. Die Gründe stehen im Feld `bemerkung`.
- Die Tabelle veraltet. Darum liest ein geplanter Lauf von Claude jeden Montag die 50 dringendsten Linien neu und sucht bei sechs Reedereien nach dem Sommerfahrplan. Corsica Ferries und Ichnusa Lines gehören nicht dazu, ihre Website weist den Lauf ab. Sie liest man am eigenen Rechner nach, siehe [werkzeuge/FAEHREN.md](werkzeuge/FAEHREN.md).

So kommen die neuen Zeiten auf die Seite, ohne dass jemand etwas hochlädt:

1. Der Lauf legt eine einzige Datei in einen Zweig `claude/fahrplan-…`: `daten/faehren-aenderungen.json`.
2. GitHub prüft sie mit dem Programm aus `main` (`.github/workflows/faehren.yml`, `werkzeuge/faehren-annehmen.mjs`), lässt alle Tests laufen und übernimmt nur `daten/faehren.json`. Stimmt etwas nicht, bleibt der alte Stand, der Zweig heisst danach `gestoppt/<Datum>`, und GitHub schickt eine Mail. Kommt neun Tage lang nichts, ebenso.
3. Der Dienst holt die Tabelle höchstens alle sechs Stunden (`FAEHREN_QUELLE`, `src/faehrtabelle.mjs`), sobald jemand die Seite benutzt, und prüft sie nochmals. Er übernimmt nur Fahrzeiten, Hinweise und Quellen auf bekannten Websites. Linien, Häfen, Reedereien und Buchungsadressen kommen immer aus dem hochgeladenen Programm. `GET /api/faehren` zeigt den Stand.

Falsche Zeiten nimmt man mit `git revert` in `main` zurück oder korrigiert sie mit einer Lieferung. Ältere Zeiten als die im hochgeladenen Programm nimmt der Dienst nicht an.

## Grenzen

- SNCF, Renfe und PKP sind im Fahrplandienst nur rund vier Wochen voraus vollständig, die übrigen Bahnen rund elf Wochen (gemessen am 26.12.2026). Für spätere Daten zeigt das Tool die Züge vom gleichen Wochentag der spätesten Woche, die geladen ist, und kennzeichnet sie als geschätzt. Bei Reisen mit Schiff gilt das je Teilstück (`src/woche.mjs`): Die Anreise nach Dänemark kommt aus der elften Woche, die Busse in Island aus der vierten. So verfälscht eine Baustelle in den nächsten Wochen möglichst wenig. Weiter als elf Wochen voraus oder über den Fahrplanwechsel im Dezember hinweg heissen sie «nur Richtwert», und das Tool nennt den Tag, ab dem es die echten Zeiten etwa gibt. Fähren ohne belegten Fahrplan für den Tag tragen den gleichen Vermerk.
- Kaufregeln: Stand 26.12.2026. Nicht belegte Angaben sind im Tool gekennzeichnet.
- Lange Wege zum Schiff und zurück (`src/naechte.mjs`): Niemand soll die Nacht auf Bahnsteigen verbringen oder länger als 17 Stunden am Stück reisen. Das Tool sucht dann einen Nachtzug oder eine Nacht in einer Stadt auf dem Weg, das braucht bis zu fünf zusätzliche Abfragen. Geht beides nicht, zeigt es die Reise durch die Nacht.
- Zum Schiff bleibt nach dem Zug mindestens eine halbe Stunde Reserve, sonst nimmt das Tool die nächste Abfahrt. Fährt die mehr als sechs Stunden später, zeigt es auch die knappe Reise, mit Warnung. Hat jede Anreise einen zu knappen Umstieg, sucht es eine sichere mit einem späteren Schiff dazu (nur bei «Abfahrt ab»).
- Weggelassen werden Vorschläge mit einer Nacht auf dem Bahnhof, wenn es ruhig höchstens sechs Stunden länger dauert, mit demselben letzten Schiff wie ein besserer und solche, die mehr als einen Tag und um die Hälfte länger dauern. Am Reisetag selbst zeigt das Tool alles.
- Umsteigezeiten sind eigene Richtwerte, ausser beim Bahnhofswechsel in Paris (Seat61).
- Findet das Tool keine reine Zugverbindung, sucht es von selbst mit Fernbus weiter, etwa nach Lissabon, Tallinn oder Zadar.
- Lücken im Fahrplandienst, gemessen am 26.12.2026 an den Abfahrtstafeln von über 70 Bahnhöfen in 38 Ländern:
  - keine Züge in Albanien und Belarus, in Serbien nur Belgrad–Bar
  - Italo (Italien) und Iryo (Spanien) fehlen ganz
  - Griechenland und die Türkei sind nur bis 31.12.2026 geladen. Für spätere Daten nimmt das Tool dort den gleichen Wochentag der laufenden Woche, solange es ihn gibt.
- Istanbul liegt beim Fernbusbahnhof Esenler. Am alten Bahnhof Sirkeci hält kein Fernzug, und ab Halkalı fand das Tool für Januar 2027 nichts.
- Je Suche höchstens sechs Verbindungen aus einem Zeitfenster. Weitere über «Frühere» und «Spätere Verbindungen».

## Lizenz

Copyright 2026 kimai95 und Mitwirkende. Das Programm ist freie Software unter der [GNU Affero General Public License](LICENSE), Version 3 oder neuer. Wer eine geänderte Fassung im Netz anbietet, legt ihren Quellcode offen. Es kommt ohne jede Gewähr.

Für die Daten gelten eigene Lizenzen: [daten/LIZENZEN.md](daten/LIZENZEN.md).
