# Was kostet ein E-Auto wirklich?

Ein transparenter Gesamtkostenvergleich (TCO) von **Neuwagen**: E-Auto vs. Verbrenner, für Österreich.

Die meisten Vergleiche liefern eine einzelne Zahl („10.000 € günstiger“), deren Annahmen man kaum nachprüfen kann. Dieses Projekt macht es umgekehrt:

- **Alle Annahmen sind Eingaben.** Kaufpreis, Restwert, Realverbrauch, Lademix, Versicherung, Steuer.
- **Sensitivität statt Scheingenauigkeit.** Ein Tornado-Diagramm zeigt, welcher Wert das Ergebnis wirklich bewegt.
- **Umkehrfrage.** „Ab welchem Strompreis, Restwert oder welcher Fahrleistung kippt die Rechnung?“
- **Symmetrisch.** Realaufschläge gibt es für beide Antriebe, nicht nur für einen.

## Funktionen

- Vorlagen, darunter die Annahmen der AustriaTech-Studie (Der Standard, 30.11.2026), nachgerechnet und als Test hinterlegt
- Motorbezogene Versicherungssteuer wird aus kW, CO₂ bzw. Eigengewicht berechnet (Pkw ab Erstzulassung 10/2020, E-Autos seit 4/2025)
- Lademix aus fünf Ladearten mit eigenen Preisen
- Restwert, Preissteigerungen, optionaler Kalkulationszins (Barwert)
- Verlauf im `localStorage`: Jede Änderung wird nach 2 Sekunden Pause als Snapshot gespeichert (max. 50, angeheftete Einträge bleiben)
- Teilbarer Link: das gesamte Szenario steckt im URL-Fragment, es wird nichts an einen Server geschickt
- Tägliche Spritpreise aus dem E-Control-Spritpreisrechner per GitHub Action

## Rechenmodell

`src/model/` ist UI-frei und vollständig getestet.

| Datei | Inhalt |
|---|---|
| `types.ts` | Eingaben (`Scenario`) und Ergebnisse |
| `tco.ts` | Jahr 0: Kauf (+ Wallbox); Jahr 1..n: laufende Kosten mit Preissteigerung; Jahr n: Restwert als Erlös |
| `motorTax.ts` | mot. Versicherungssteuer nach VersStG / [BMF](https://www.bmf.gv.at/themen/steuern/kraftfahrzeuge/motorbezogene-versicherungsteuer/steuersatz-motorbezogene-vers.html) |
| `sensitivity.ts` | Tornado (±20 %) und Schwellenwertsuche per Bisektion |
| `presets.ts` | Vorlagen mit Quellenangabe |

Verbrauch: Der WLTP-Wert von E-Autos wird ab Steckdose gemessen und enthält AC-Ladeverluste bereits. Zusätzliche Ladeverluste sind deshalb nur bei Bordcomputer-Werten anzusetzen.

### Nachgerechnet: AustriaTech-Studie

| | Verbrenner | E-Auto |
|---|---|---|
| Kauf | 23.050 | 27.500 |
| Energie (5,8 l × 1,95 € / 13 kWh × 0,33 €) | 13.572 | 5.148 |
| Wartung | 7.000 | 4.000 |
| Versicherung inkl. mot. VersSt | 7.000 | 5.000 |
| THG-Prämie | – | −1.000 |
| **Summe** | **50.622** | **40.648** |

Im Szenario „100 % öffentlich“ kommt man auf die im Artikel genannten 4.750 € nur ohne THG-Prämie. Mit Prämie sind es 5.762 €.

## Datenquellen

| Daten | Quelle | Aktualisierung |
|---|---|---|
| Spritpreise | [E-Control Spritpreisrechner API](https://api.e-control.at/sprit/1.0/doc/index.html?url=https://api.e-control.at/sprit/1.0/api-docs%3Fgroup%3Dpublic-api) | täglich 13:17 UTC (`update-data.yml`) |
| mot. Versicherungssteuer | BMF, im Code hinterlegt | manuell |

Achtung: Die Spritpreis-API liefert je Region nur die günstigsten Tankstellen mit Preis. Der ausgewiesene Median liegt daher eher unter dem Durchschnitt.

Die Historie wird in `public/data/fuel-prices-history.csv` fortgeschrieben.

## Entwicklung

```sh
npm ci
npm run dev        # http://localhost:5173
npm test           # Vitest
npm run typecheck
npm run data:fuel  # Spritpreise lokal holen
```

## Deployment (GitHub Pages)

1. Repository → Settings → Pages → Source: **GitHub Actions**
2. Push auf `main` → `deploy.yml` testet, baut und veröffentlicht
3. `update-data.yml` läuft täglich, committet geänderte Daten und ruft danach `deploy.yml` auf. Pushes mit `GITHUB_TOKEN` lösen keine weiteren Workflows aus, deshalb der direkte Aufruf.

## Roadmap

- [ ] Ladepunkte und Ad-hoc-Preise nach PLZ (E-Control Ladestellenverzeichnis, täglicher Snapshot)
- [ ] Entscheidungsbaum „Wo kann ich laden?“, der den Lademix vorbelegt
- [ ] NoVA-Rechner (Kaufpreis netto → brutto inkl. NoVA)
- [ ] Textguide: welche Annahmen zählen, was niemand weiß
- [ ] Stromtarife (E-Control Tarifkalkulator)
- [ ] Gebrauchtwagen-Modus

## Lizenz

MIT
