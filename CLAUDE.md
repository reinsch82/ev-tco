# CLAUDE.md

Kontext für Claude Code. Projektbeschreibung, Datenquellen und Roadmap: siehe README.md.

## Ziel

Transparenter Gesamtkostenvergleich E-Auto vs. Verbrenner für Österreich, als statische GitHub Page.
Nicht „die eine Zahl“ liefern, sondern Annahmen offenlegen und zeigen, welche das Ergebnis bewegen.

Grundsätze:
- **Symmetrisch rechnen:** Realaufschläge, Unsicherheiten usw. immer für beide Antriebe.
- **Jeder Default braucht Quelle und Stand-Datum** (Kommentar im Code oder `source` im Datenfile).
- **Ehrlich über Datenqualität:** z. B. liefert die Spritpreis-API nur die günstigsten Tankstellen → so in der UI benennen.
- Aktuell nur **Neuwagen**. Gebrauchtwagen kommen später als eigener Modus.

## Architektur

- `src/model/`: reines TypeScript, keine UI- oder Browser-Abhängigkeiten. Jede Logikänderung braucht Tests.
  - `tco.ts`: Jahr 0 Kauf (+ Wallbox), Jahr 1..n laufende Kosten, Jahr n Restwert als negativer Betrag
  - `motorTax.ts`: mot. VersSt nach BMF. Abzugstabelle Verbrenner nur 2020–2027 hinterlegt, spätere Jahre werden mit Warnung geklemmt
  - `residual.ts`: Restwert = b·e^(−k·J)·e^(−m·km/10.000), Parameter mit Quellen im Kommentar. Default-Szenario (AustriaTech) bleibt `manual` mit 0 %,
    Modellvergleiche `computed`. Sensitivität stellt beim Variieren auf `manual` um und hält die andere Seite fest
  - `insurance.ts`: typische Prämie (Haftpflicht + optional Kasko), gleiches Muster wie `residual.ts`: Default `manual`, Modellvergleiche `computed`
  - `vehicles.ts`: Katalog aus `src/data/vehicles.json` (von Hand gepflegt, per PR erweiterbar). Spannen → Mittelwert, EV-Eigengewicht = EU-Masse − 75 kg, Steuer auf „berechnen“
  - `sensitivity.ts`: Tornado ±20 % und Schwellenwert per Bisektion (setzt Monotonie im `range()` voraus)
- `src/state/`: localStorage-Historie und URL-Hash (`#s=` base64url-JSON). `normalizeScenario` ist die einzige Eintrittsstelle für fremde Daten. Neue Felder bekommen dort automatisch Defaults.
  Bei inkompatiblen Schemaänderungen `Scenario.version` erhöhen und eine Migration schreiben – gespeicherte Historien der Nutzer dürfen nicht kaputtgehen.
- `src/ui/`: Preact. Diagramme als handgeschriebenes SVG, ohne Chart-Bibliothek.
  Farben: E-Auto `--series-ev` (blau), Verbrenner `--series-ice` (orange), validiertes Paar, Light/Dark getrennt definiert.
- `scripts/`: Datenupdates für GitHub Actions. Reine Logik in eigener Datei mit Tests (`fuelPrices.ts`), Netzwerk-Code dünn halten.
  Bei unplausiblen Ergebnissen abbrechen statt alte Daten zu überschreiben.
- `public/data/`: von Actions erzeugte Daten (JSON + CSV-Historie). Nicht von Hand editieren.
  - `ev-types.json`: alle seit 2021 in NL zugelassenen E-Pkw aus RDW Open Data (samstags, `update-ev-types.ts`, ~30 API-Anfragen: eine gruppierte
    Abfrage je Ausführung, dann Leistung je Beispielkennzeichen; Logik in `scripts/vehicle-data/rdw.ts`). Typ = Marke + Handelsname + Spitzen- + 30-min-Leistung,
    mit Zulassungszeitraum, ab 3 Fahrzeugen. Wird nach dem ersten Rendern im
    Hintergrund geladen und erscheint beim E-Auto in „Modell aus Liste“ (je Marke eine Gruppe, ohne Preis). Übernimmt nur 30-min-Leistung und Gewicht; der WLTP-Verbrauch der zugelassenen Fahrzeuge liegt oft über der Herstellerangabe
    (Wert einer bestimmten Ausführung) und wird nur auf Klick übernommen – sonst wäre der Vergleich nicht symmetrisch.

## Befehle

```sh
npm ci
npm run dev
npm test
npm run typecheck
npm run build
npm run data:fuel   # braucht Zugriff auf api.e-control.at
npm run data:ev     # E-Auto-Typen aus RDW (~1 min; speichert Antworten in .vehicle-data/, -- --local nimmt diese)
```

Vor jedem Commit müssen `npm run typecheck && npm test` grün sein.

## Konventionen

- UI-Texte und Code-Kommentare auf Deutsch (österreichisch: „Jänner“, „heuer“ ok), Bezeichner auf Englisch.
- Beträge in Euro brutto, Prozent als Zahl (20 = 20 %).
- Zahlen in der UI über `src/ui/format.ts` (de-AT).
- Keine zusätzlichen Runtime-Dependencies ohne guten Grund (Bundle derzeit ~22 kB gzip, davon Fahrzeugkatalog ~4 kB).

## Fahrzeugdaten beschaffen (`src/data/vehicles.json`)

Stand der Erfahrungen vom 30.11.2026.

**Grundregeln**
- Nur österreichische **Listenpreise** inkl. NoVA und USt aus der Preisliste des Herstellers. Keine „ab“-Aktionspreise von der Website.
  Die Website-Preise weichen teils ab, z. B. iX1: Website 48.588 €, Preisliste 46.788 €.
- Für Preis, WLTP, CO₂ und Gewicht immer die Preisliste mit dem Technik-Teil hinten nehmen. Den Preisstand übernimmst du als `date`.
- Spannen als `[min, max]` eintragen. In der Preistabelle steht oft nur der günstigste Wert, die Spanne steht im Technik-Teil.
- **Verbrenner-kW = Verbrennungsmotor**, nicht die Systemleistung. Bei Mildhybriden zeigt die Preistabelle teils die Systemleistung,
  z. B. 520i 153 kW. Maßgeblich ist „Nennleistung“ unter „Verbrennungsmotor“ im Technik-Teil, beim 520i 140 kW.
- **E-Auto: 30-Minuten-Leistung.** Beste Quelle sind die RDW-Zulassungsdaten (NL, CC0, EU-Typgenehmigungen wie in AT):
  in `public/data/ev-types.json` nachsehen (je Typ mit Zulassungszeitraum), oder direkt per API
  `opendata.rdw.nl/resource/8ys7-d773.json?kenteken=…` (Feld `nominaal_continu_maximumvermogen`; Kennzeichen über `m9d7-ebf2.json?merk=…&handelsbenaming=…`).
  Gleicher Handelsname hat oft mehrere 30-min-Werte je Baujahr/Batterie (Model Y RWD: 88 kW bis 2025, 114 kW ab 2025) – Zeitraum beachten.
  Zweite Quelle ASTRA (Schweiz): `npm run vehicle:astra -- <Marke> <Modell-Regex>`. Der Wert steht dort nicht in `maximumContinuousRatedPower` (fast immer leer),
  sondern als Freitext in `chRemarks` unter „28)“ („Dreissig-Minuten-Leistung …“), das parst `scripts/vehicle-data/astra.ts`.
  `maximumNetPower` ist bei E-Autos die Spitzenleistung. Ganz neue Modelle fehlen dort oft (Stand 11/2026: i3/iX3 Neue Klasse, iX5, Puma Gen-E).
  Danach: österreichische Preisliste (Stellantis, Hyundai, Ford, Volvo; BMW nicht), dann ADAC-Autokatalog, Feld „Nennleistung in kW“.
  ASTRA enthält nur die in der Schweiz genehmigten Ausführungen und hinkt bei neuen Baujahren nach. In der UI immer auf den Zulassungsschein verweisen.
  Weichen Quellen ab, in `note` vermerken. Fehlt sie überall (iX5: BMW nennt „425/–“), Modell weglassen statt Spitzenleistung einzutragen.
- Gewicht: „Leergewicht EG/EU“ enthält 75 kg Fahrer. Ist das unklar (Hyundai „Eigengewicht“, Fiat „Masse minimal“), in `note` vermerken.

**Werkzeuge** (`scripts/vehicle-data/`, Ablage in `.vehicle-data/`, gitignored; braucht installiertes Google Chrome):
```sh
npm run vehicle:fetch -- --bmw                 # aktuelle BMW-Preislisten auflisten
npm run vehicle:fetch -- --bmw X1 i4           # BMW_X1.pdf, BMW_i4.pdf laden
npm run vehicle:fetch -- <pdf-url> [datei]     # beliebige PDF über Chrome laden
npm run vehicle:text -- <datei.pdf> > x.txt    # Text zeilenweise, mit „--- Seite n“ und Preisstand
npm run vehicle:render -- <datei.pdf> <seite>  # Seite als PNG zum Ansehen
npm run vehicle:astra -- BMW "^iX1"            # ASTRA: kW max, 30-min-Leistung, Masse (lädt ~350 MB beim ersten Mal)
```

**Abruf: was funktioniert hat**
- **curl/WebFetch werden blockiert** bei bmw.at (Timeout), citroen.at, fiat.at, peugeot.at, opel.at und jeep.at (403).
- **bmw.at klappt mit echtem Chrome im Headless-Modus** (`vehicle:fetch`): Zuerst eine Seite der Domain laden, dann
  `context.request.get(pdfUrl)`. Die aktuellen PDF-Links mit Asset-Suffix stehen auf https://www.bmw.at/de/topics/details/pricelist-brochure-download.html
  (`a[href*="pricelists"]`). Die URLs ändern sich mit jeder Preisliste.
- **Opel:** mit `vehicle:fetch` (Chrome) direkt von opel.at; alle aktuellen Preislisten unter https://www.opel.at/info/kataloge.html.
  Andere Stellantis-Marken (Citroën, Fiat, Jeep, Peugeot) bisher nur über die Wayback Machine, oft Monate alt.
- **VW:** keine PDF mit Preisstand, die Online-Preisliste `volkswagen.at/<modell>/<modell>/preisliste` ist die offizielle (Datum = Abruf);
  Technik inkl. 30-min-Leistung unter `/technische-daten/...`, Gewicht inkl. Fahrer in der „Verkaufsunterlage“ (PDF).
- **Audi:** PDF unter `gpt-binbox.porsche.co.at/binbox/pub/at/A/published-pricelist/<uuid>.pdf`, verlinkt von `audi.at/<modell>/.../preisliste`.
- **Škoda:** PDFs unter skoda.at (`/dam/files/...Preisliste.pdf`); bei „Preisliste in Bearbeitung“ die Preisübersicht der Website nehmen.
- **Cupra/Seat:** Gesamt-Preisliste `CUPRA-Preisliste_MM_JJJJ.pdf` bzw. `SEAT-Preisliste_...` ohne Technik-Teil (Masse aus ADAC), 30-min-Leistung steht in der Spalte Motor.
- **Kia:** `kia.com/content/dam/kwcms/kme/at/de/assets/contents/utility/Pricelist/aktuell/`; **Renault:** https://www.renault.at/downloadcenter.html;
  **BYD:** Preislisten auf bydauto.at (Listenpreis vor Boni, zzgl. „Ö-Paket“ 690 €); **Leapmotor:** leapmotor.net/de-at.
- **Tesla:** keine Preisliste, tesla.com/de_at blockt auch Chrome (Akamai) – nicht umgehen, den Nutzer bitten, Preise im Browser nachzusehen.
- **Gewicht prüfen:** Mehrere Preislisten (Opel, Kia, Hyundai i20/Inster, Renault Clio) nennen das Gewicht *ohne* Fahrer, teils trotz
  „inkl. Fahrer“. Immer gegen RDW `massa_rijklaar` oder ASTRA „Masse fahrbereit“ prüfen (beide inkl. Fahrer); liegt die Liste genau 75 kg darunter, diese nehmen.
- **Direkt abrufbar:** Hyundai (`hyundai.azureedge.net/media/...pdf`), Ford (`ford.at/content/dam/guxeu/at/de_at/documents/price-list/cars/...pdf`),
  Volvo (`pricelists.volvocars.com/austria/<modell>/`).
- Nicht gefunden: aktuelle AT-Preise für Peugeot 208, Fiat 500, Mercedes (403), Kia Niro (keine Liste), Tesla (siehe oben).

**PDFs auswerten**
- `vehicle:text` (pdf.js, Zeilen nach y-Koordinate gruppiert, Logik getestet in `pdfRows.ts`).
- Manche BMW-Preistabellen (i4, X5, iX4) nutzen eine Symbolschrift, die Zahlen kommen als Müll heraus. Dann die Seite mit
  `vehicle:render` als Bild ausgeben und lesen. Mehrspaltige Technik-Tabellen immer gegen die Spaltenköpfe prüfen.
- Nach dem Eintragen die Steuer für ein Modell von Hand nachrechnen und alle Vergleiche auf Plausibilität durchsehen (Vorteil, Break-even).

## Offene Punkte / bekannte Lücken

- Erster echter Lauf von `update-data.yml` steht aus: Format der E-Control-Sprit-API ist nur aus Fremd-Doku übernommen
  (`/regions?includeCities=false`, `/search/gas-stations/by-region?code=&type=PB&fuelType=DIE|SUP`).
- Artikel-Szenario „100 % öffentlich“: 4.750 € laut Artikel, nachrechenbar nur ohne THG-Prämie (sonst 5.762 €).
- RDW-Typenliste: Leistung kommt von einem Beispielkennzeichen je Ausführung; Masse ist der eingetragene Wert der Fahrzeuge (oft nur die
  Basisausführung, Spanne kleiner als in der Typgenehmigung). Handelsnamen so, wie die Händler sie erfassen (teils mit Leistung im Namen).
  ASTRA nur noch für `vehicle:astra` (Nutzungsbedingungen ungeklärt, für die Website nicht mehr verwendet).
- Fahrzeugkatalog: iX5 fehlt (keine 30-Minuten-Leistung), Fiat-/Jeep-Preise aus Listen von 2025, Abweichung iX1 Website vs. Preisliste ungeklärt.
  Laut RDW geklärt: i7 50 xDrive 172 kW, i4 eDrive35 85 kW ab 2025 (vorher 80), Kona 48,6 kWh 33 kW ab 2025 (vorher 26,3) – im Katalog noch nachziehen.
  Versicherung/Wartung/Restwert in den Modellvergleichen sind nicht modellabhängig (AustriaTech-Basis).
- Nicht modelliert: Plug-in-Hybride, Erstzulassung vor 10/2020, Finanzierung/Leasing, NoVA-Berechnung (Kaufpreis wird inkl. NoVA eingegeben).

## Nächste Schritte (Reihenfolge)

1. Entscheidungsbaum „Wo kann ich laden?“ (Haus/PV, Wohnung mit WEG-Garage, Miete, Laternenparker, Arbeitgeber) → belegt den Lademix vor
2. PLZ-Suche: E-Control-Ladestellenverzeichnis (ladestellen.at) per Action als täglicher Snapshot; vorher API-Zugang, Lizenz, Weiterverwendung klären
3. NoVA-Rechner (netto → brutto inkl. NoVA)
4. Textguide: welche Annahmen dominieren (Restwert, Lademix, km/Jahr), was unsicher ist
