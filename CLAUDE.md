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
  - `vehicles.ts`: Katalog aus `src/data/vehicles.json` (von Hand gepflegt, per PR erweiterbar). Spannen → Mittelwert, EV-Eigengewicht = EU-Masse − 75 kg, Steuer auf „berechnen“
  - `sensitivity.ts`: Tornado ±20 % und Schwellenwert per Bisektion (setzt Monotonie im `range()` voraus)
- `src/state/`: localStorage-Historie und URL-Hash (`#s=` base64url-JSON). `normalizeScenario` ist die einzige Eintrittsstelle für fremde Daten. Neue Felder bekommen dort automatisch Defaults.
  Bei inkompatiblen Schemaänderungen `Scenario.version` erhöhen und eine Migration schreiben – gespeicherte Historien der Nutzer dürfen nicht kaputtgehen.
- `src/ui/`: Preact. Diagramme als handgeschriebenes SVG, ohne Chart-Bibliothek.
  Farben: E-Auto `--series-ev` (blau), Verbrenner `--series-ice` (orange), validiertes Paar, Light/Dark getrennt definiert.
- `scripts/`: Datenupdates für GitHub Actions. Reine Logik in eigener Datei mit Tests (`fuelPrices.ts`), Netzwerk-Code dünn halten.
  Bei unplausiblen Ergebnissen abbrechen statt alte Daten zu überschreiben.
- `public/data/`: von Actions erzeugte Daten (JSON + CSV-Historie). Nicht von Hand editieren.

## Befehle

```sh
npm ci
npm run dev
npm test
npm run typecheck
npm run build
npm run data:fuel   # braucht Zugriff auf api.e-control.at
```

Vor jedem Commit müssen `npm run typecheck && npm test` grün sein.

## Konventionen

- UI-Texte und Code-Kommentare auf Deutsch (österreichisch: „Jänner“, „heuer“ ok), Bezeichner auf Englisch.
- Beträge in Euro brutto, Prozent als Zahl (20 = 20 %).
- Zahlen in der UI über `src/ui/format.ts` (de-AT).
- Keine zusätzlichen Runtime-Dependencies ohne guten Grund (Bundle derzeit ~17 kB gzip).

## Offene Punkte / bekannte Lücken

- Erster echter Lauf von `update-data.yml` steht aus: Format der E-Control-Sprit-API ist nur aus Fremd-Doku übernommen
  (`/regions?includeCities=false`, `/search/gas-stations/by-region?code=&type=PB&fuelType=DIE|SUP`).
- Artikel-Szenario „100 % öffentlich“: 4.750 € laut Artikel, nachrechenbar nur ohne THG-Prämie (sonst 5.762 €).
- Nicht modelliert: Plug-in-Hybride, Erstzulassung vor 10/2020, Finanzierung/Leasing, NoVA-Berechnung (Kaufpreis wird inkl. NoVA eingegeben).

## Nächste Schritte (Reihenfolge)

1. Entscheidungsbaum „Wo kann ich laden?“ (Haus/PV, Wohnung mit WEG-Garage, Miete, Laternenparker, Arbeitgeber) → belegt den Lademix vor
2. PLZ-Suche: E-Control-Ladestellenverzeichnis (ladestellen.at) per Action als täglicher Snapshot; vorher API-Zugang, Lizenz, Weiterverwendung klären
3. NoVA-Rechner (netto → brutto inkl. NoVA)
4. Textguide: welche Annahmen dominieren (Restwert, Lademix, km/Jahr), was unsicher ist
