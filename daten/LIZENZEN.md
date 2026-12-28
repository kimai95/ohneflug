# Herkunft und Lizenzen der Daten

Das Programm steht unter der AGPL (Datei `LICENSE`). Für die Daten gelten eigene Lizenzen.

| Datei | Herkunft | Lizenz |
|---|---|---|
| `daten/bahnhoefe.json` | [Trainline «stations»](https://github.com/trainline-eu/stations), gekürzt und umgebaut mit `werkzeuge/bahnhoefe-holen.mjs`. Finnland ergänzt aus [Fintraffic Digitraffic](https://www.digitraffic.fi/en/railway-traffic/) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Teil Fintraffic: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `web/karte.json` | Bahnhöfe aus `daten/bahnhoefe.json`, Küsten von [Natural Earth](https://www.naturalearthdata.com/), gebaut mit `werkzeuge/karte-bauen.mjs` | ODbL 1.0. Küsten: gemeinfrei |
| `daten/preise-frankreich.json` | SNCF: [TGV und Ouigo](https://www.data.gouv.fr/datasets/tarifs-tgv-inoui-et-ouigo), [Intercités](https://www.data.gouv.fr/datasets/tarifs-intercites), Stand 24.12.2026, zusammengefasst mit `werkzeuge/preise-bauen.mjs` | ODbL 1.0 |
| `daten/staedte.json` | Eigene Auswahl. Lage der Bahnhöfe aus dem Fahrplandienst [Transitous](https://transitous.org/sources/), Ortsdaten © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright) | ODbL 1.0 |
| `daten/ziele.txt`, `daten/ziele.json`, `daten/weitere-orte.json` | Eigene Auswahl und eigene Texte. Lage der Bahnhöfe aus `daten/bahnhoefe.json` | ODbL 1.0 |
| `daten/faehren.json`, `daten/faehren-roh/`, `daten/anschluesse.json` | Eigene Tabelle, von Hand aus den Fahrplänen der Reedereien und Busbetriebe gelesen. Bei jeder Linie stehen Quelle und Datum | CC BY 4.0, soweit daran eigene Rechte bestehen |
| `test/muster-*.json` | Vier gespeicherte Antworten von [Transitous](https://transitous.org/sources/), nur für die Tests | Lizenzen der dort genannten Quellen |

Wer eine dieser ODbL-Datenbanken ändert und öffentlich benutzt, bietet die geänderte Fassung wieder unter der ODbL an.
