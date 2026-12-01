# Was kostet ein E-Auto wirklich?

Ein transparenter Gesamtkostenvergleich (TCO) von **Neuwagen**: E-Auto vs. Verbrenner, für Österreich.

**➜ Zum Rechner: https://reinsch82.github.io/ev-tco/**

Die meisten Vergleiche liefern eine einzelne Zahl („10.000 € günstiger“), deren Annahmen man kaum nachprüfen kann. Dieses Projekt macht es umgekehrt:

- **Alle Annahmen sind Eingaben.** Kaufpreis, Restwert, Realverbrauch, Lademix, Versicherung, Steuer.
- **Sensitivität statt Scheingenauigkeit.** Ein Tornado-Diagramm zeigt, welcher Wert das Ergebnis wirklich bewegt.
- **Umkehrfrage.** „Ab welchem Strompreis, Restwert oder welcher Fahrleistung kippt die Rechnung?“
- **Symmetrisch.** Realaufschläge gibt es für beide Antriebe, nicht nur für einen.

## Funktionen

- Vorlagen, darunter die Annahmen der AustriaTech-Studie (Der Standard, 30.11.2026), nachgerechnet und als Test hinterlegt
- Motorbezogene Versicherungssteuer wird aus kW, CO₂ bzw. Eigengewicht berechnet (Pkw ab Erstzulassung 10/2020, E-Autos seit 4/2025)
- Lademix aus fünf Ladearten mit eigenen Preisen
- Restwert aus Haltedauer und Fahrleistung berechnet (mit Quellen, drei Aussichten fürs E-Auto) oder je Fahrzeug eingegeben
- Preissteigerungen, optional entgangene Zinsen auf das gebundene Geld (Opportunitätskosten)
- Verlauf im `localStorage`: Jede Änderung wird nach 2 Sekunden Pause als Snapshot gespeichert (max. 50, angeheftete Einträge bleiben)
- Teilbarer Link: das gesamte Szenario steckt im URL-Fragment, es wird nichts an einen Server geschickt
- Tägliche Spritpreise aus dem E-Control-Spritpreisrechner per GitHub Action
- Besucherzähler im Fuß der Seite mit [GoatCounter](https://ev-tco.goatcounter.com): ohne Cookies, erfasst nur den Pfad (nicht das Szenario im `#`-Fragment)
- Fahrzeugkatalog mit Listenpreisen; beim E-Auto zusätzlich alle seit 2021 in den Niederlanden zugelassenen Modelle (RDW, EU-Typgenehmigung: 30-Minuten-Leistung und Gewicht für die Steuer, Preis selbst eintragen)

## Rechenmodell

`src/model/` ist UI-frei und vollständig getestet.

| Datei | Inhalt |
|---|---|
| `types.ts` | Eingaben (`Scenario`) und Ergebnisse |
| `tco.ts` | Jahr 0: Kauf (+ Wallbox); Jahr 1..n: laufende Kosten mit Preissteigerung; Jahr n: Restwert als Erlös |
| `motorTax.ts` | mot. Versicherungssteuer nach VersStG / [BMF](https://www.bmf.gv.at/themen/steuern/kraftfahrzeuge/motorbezogene-versicherungsteuer/steuersatz-motorbezogene-vers.html) |
| `residual.ts` | Restwert = b · e^(−k·Jahre) · e^(−m·km/10.000), kalibriert auf ÖAMTC/Eurotax (AT, 5 Jahre), drei Aussichten fürs E-Auto |
| `insurance.ts` | typische Prämie: Haftpflicht nach kW (Verbrenner) bzw. Eigengewicht (E-Auto), optional Kasko in % des Kaufpreises |
| `sensitivity.ts` | Tornado (±20 %) und Schwellenwertsuche per Bisektion |
| `presets.ts` | Vorlagen mit Quellenangabe, Modellvergleiche aus dem Katalog |
| `vehicles.ts` | Fahrzeugkatalog: Validierung, Übernahme ins Szenario |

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

## Fahrzeugdaten ergänzen

Modelle und Vergleichspaare stehen in [`src/data/vehicles.json`](src/data/vehicles.json). Jedes Modell lässt sich in der UI einzeln für die Verbrenner- oder E-Auto-Seite wählen. Die Einträge unter `comparisons` erscheinen zusätzlich als fertige Vorlagen.

Anregungen und Fehlermeldungen gerne als [Issue](https://github.com/reinsch82/ev-tco/issues), fehlende Modelle am liebsten als Pull Request.
Modelle **mit Preis** brauchen eine nachprüfbare Quelle: die österreichische Preisliste des Herstellers mit Stand-Datum (keine Aktionspreise).
Wer nur die Steuerdaten eines E-Autos braucht, findet sie meist schon unter „Modell aus Liste“ (Zulassungsdaten, ohne Preis).

Ein neues Modell per Pull Request:

| Feld | Inhalt |
|---|---|
| `id` | eindeutig, kebab-case, z. B. `bmw-ix1-edrive20` |
| `kind` | `"ev"` oder `"ice"` (auch Mild-/Vollhybride ohne Stecker) |
| `brand`, `model`, `variant` | ergibt den Anzeigenamen |
| `priceEur` | Listenpreis Österreich inkl. NoVA und USt, **keine Aktionspreise** |
| `consumptionWltp` | WLTP kombiniert, l/100 km bzw. kWh/100 km |
| `massEuKg` | Masse in fahrbereitem Zustand (EU, inkl. 75 kg Fahrer). Für das Eigengewicht werden 75 kg abgezogen |
| `fuel`, `powerKw`, `co2GPerKm` | nur Verbrenner: `"super"`/`"diesel"`, Leistung des **Verbrennungsmotors**, CO₂ WLTP |
| `maxPowerKw`, `ratedPowerKw` | nur E-Auto: Spitzenleistung und **30-Minuten-Leistung** (Basis der mot. VersSt) |
| `sources` | mindestens eine Quelle mit `title`, `url`, `date` (Stand der Preisliste bzw. Abrufdatum). **Die erste Quelle ist die Preisliste**: Ist sie älter als 6 Monate, zeigt der Rechner „Preis möglicherweise veraltet“ |
| `note` | optional: Abweichungen, Unklarheiten |

Hilfen zum Laden und Auswerten der Preislisten-PDFs: `npm run vehicle:fetch | vehicle:text | vehicle:render`, siehe `scripts/vehicle-data/`.

Gibt der Hersteller eine Spanne an, trägt man sie als `[min, max]` ein. Gerechnet wird mit dem Mittelwert.
`npm test` prüft den Katalog: eindeutige IDs, gültige Referenzen, plausible Wertebereiche und Quellen.

### Restwert

Es gibt keine offenen Gebrauchtwagendaten, an die man rechtlich sauber ein eigenes Modell anpassen könnte (Börsen verbieten Scraping, Eurotax ist kostenpflichtig). Deshalb übernimmt `residual.ts` eine in Studien übliche Form und kalibriert sie auf veröffentlichte Zahlen:

| Parameter | Wert | Quelle |
|---|---|---|
| Abschlag bei Zulassung b | 0,85 | Roberson et al. 2024 (ERL), Argonne 2021: 0,80–0,90 |
| km-Einfluss m | 2,5 % je 10.000 km | Roberson et al. 2024 |
| Jahresrate Verbrenner k | 0,118 | ÖAMTC-TCO-Berechnung 2026 (Eurotax-Prognose, 5 J./75.000 km): Ø 39 % |
| E-Auto mittel | 0,164 | dieselbe Quelle: Ø 31 % |
| E-Auto pessimistisch | 0,23 | Autovista Österreich 10/2025, 3 J./60.000 km: 36,7 % |
| E-Auto optimistisch | 0,135 | T&E 2026: bereinigt nur 2,6 Prozentpunkte Abstand zum Benziner |

Über 5 Jahre ist das eine Fortschreibung ohne Marktdaten; der Rechner weist darauf hin.

### Versicherung

Typische Jahresprämie für einen Neuwagen (inkl. 11 % Versicherungssteuer, ohne motorbezogene Steuer), `insurance.ts`:

| Teil | Formel | Quelle |
|---|---|---|
| Haftpflicht Verbrenner | 300 € × (1 + 0,4 % je kW über 100), −10 % unter 121 g CO₂/km | kalibriert auf 4 Verbrenner im ÖAMTC-TCO-Vergleich 2026 (Generali-Tarif), Einstufung nach kW laut ÖAMTC-Folder 03/2026 |
| Haftpflicht E-Auto | 250 € + 0,20 € je kg Eigengewicht über 1.500 kg | 4 E-Autos aus derselben Quelle; ÖAMTC/Generali stuft E-Autos nach Eigengewicht ein |
| Vollkasko | 2,5 % des Kaufpreises pro Jahr | VKI/durchblicker 2024: Ø der 5 günstigsten Angebote 2,2–3,3 % |
| Teilkasko | ≈ 0,9 % des Kaufpreises | grob aus Ab-Preisen |

Gegenprobe: VVO 2025 Ø 293 € Haftpflicht je Fahrzeug. Die eigene Prämie streut stark (Bonus-Malus, Wohnort, Versicherer).

## Datenquellen

| Daten | Quelle | Aktualisierung |
|---|---|---|
| Spritpreise | [E-Control Spritpreisrechner API](https://api.e-control.at/sprit/1.0/doc/index.html?url=https://api.e-control.at/sprit/1.0/api-docs%3Fgroup%3Dpublic-api) | täglich 13:17 UTC (`update-data.yml`) |
| mot. Versicherungssteuer | BMF, im Code hinterlegt | manuell |
| E-Auto-Typen (30-min-Leistung, Masse) | [RDW Open Data](https://opendata.rdw.nl/) (Zulassungen Niederlande, EU-Typgenehmigung, CC0): `nominaal_continu_maximumvermogen`, `massa_rijklaar` | samstags (`update-data.yml`) |
| Fahrzeuge (Preis, WLTP, Leistung, Gewicht) | Preislisten und technische Daten der Hersteller (Österreich), je Modell in `vehicles.json` | manuell per PR |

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
