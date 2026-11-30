/**
 * Restwert in % des Kaufpreises aus Alter und Kilometerstand.
 *
 *   Restwert = b · e^(−k·Jahre) · e^(−m·km/10.000)
 *
 * Form wie in Roberson et al. 2024 (ERL 19, doi:10.1088/1748-9326/ad3fce) und Burnham et al. 2021
 * (Argonne ANL/ESD-21/4): einmaliger Abschlag b, exponentieller Wertverlust je Jahr k und je km m.
 * b und m sind für beide Antriebe gleich (die Daten zeigen keinen belastbaren Unterschied),
 * k ist je Antrieb kalibriert. Stand der Quellen: 30.11.2026.
 *
 * Grenzen:
 *  - Marktdaten gibt es bis 5 Jahre. Längere Haltedauern sind Fortschreibung der Kurve.
 *  - Die Quellen beziehen sich auf den Listenpreis; hier wird auf den eingegebenen Kaufpreis
 *    angewandt (bei hohem Rabatt eher zu niedrig).
 *  - Ein Teil des E-Auto-Abstands kommt von sinkenden Neupreisen und Förderungen, nicht vom
 *    Verschleiß (T&E 2026) – daher die Aussicht „optimistisch“.
 */
import type { EvResidualOutlook, Scenario } from './types';

/** Abschlag bei Zulassung, 0,80–0,90 in Roberson 2024 / Argonne 2021; Mitte der Spanne */
export const FIRST_DROP = 0.85;

/** je 10.000 km: Roberson 2024, −4,6 % (ICE) bzw. −5,1 % (BEV) je 10.000 Meilen → ≈ −2,5 % je 10.000 km */
export const KM_RATE = 0.025;

/** Bis hierher gibt es Marktdaten/Prognosen (ÖAMTC/Eurotax 5 Jahre) */
export const MAX_DATA_YEARS = 5;

/**
 * Jahresrate k, kalibriert mit b und m oben:
 *
 * Verbrenner 0,118: ÖAMTC „TCO Berechnung“ (Eurotax-Prognose, Stand Jän./Feb. 2026,
 *   https://www.oeamtc.at/TCO+Berechnung.pdf/86.399.418), 5 Jahre / 75.000 km, Mittel von
 *   X1 sDrive20i 37,4 %, Kona 1.0 T-GDi 43,3 %, Golf 1.5 TSI 42,0 %, 208 Hybrid 33,8 % = 39 %.
 *   Gegenprobe Autovista Österreich, 3 Jahre / 60.000 km, Benzin 49,8 % (Okt. 2025): Modell 51 %.
 *
 * E-Auto:
 *   base 0,164: dieselbe ÖAMTC-Quelle, iX1 32,9 %, Kona Elektro 35,9 %, ID.3 31,1 %, e-208 25,3 % = 31 %.
 *   pessimistic 0,23: Autovista Österreich, BEV 3 Jahre / 60.000 km 36,7 % (Okt. 2025, realisierte Händler-Einkaufswerte).
 *   optimistic 0,135: T&E 2026 (Autovista-Transaktionsdaten DE/FR/IT/ES): bereinigt um Förderungen und
 *     Neupreisverfall nur 2,6 Prozentpunkte Abstand zum Benziner nach 3 Jahren (hier bei 15.000 km/Jahr).
 */
export const YEAR_RATE = {
  ice: 0.118,
  ev: { pessimistic: 0.23, base: 0.164, optimistic: 0.135 } satisfies Record<EvResidualOutlook, number>,
};

export const RESIDUAL_SOURCES = {
  oeamtc: { title: 'ÖAMTC TCO-Berechnung 2026 (Eurotax-Prognose)', url: 'https://www.oeamtc.at/TCO+Berechnung.pdf/86.399.418' },
  roberson: { title: 'Roberson et al. 2024 (Environ. Res. Lett.)', url: 'https://doi.org/10.1088/1748-9326/ad3fce' },
  autovista: {
    title: 'Autovista24, Gebrauchtwagenmarkt Oktober 2025',
    url: 'https://autovista24.autovistagroup.com/news/mmu-which-trends-defined-european-used-car-markets-in-october',
  },
  te: {
    title: 'T&E 2026, Restwerte gebrauchter E-Autos',
    url: 'https://www.transportenvironment.org/articles/second-hand-evs-retain-their-value-better-than-industry-claims-study',
  },
};

export const EV_OUTLOOK_LABELS: Record<EvResidualOutlook, string> = {
  pessimistic: 'pessimistisch (Marktdaten AT 2025)',
  base: 'mittel (Eurotax-Prognose AT 2026)',
  optimistic: 'optimistisch (Abstand schrumpft, T&E 2026)',
};

/** Restwert in % des Kaufpreises */
export function residualPct(kind: 'ice' | 'ev', years: number, kmTotal: number, outlook: EvResidualOutlook): number {
  const k = kind === 'ice' ? YEAR_RATE.ice : YEAR_RATE.ev[outlook];
  return 100 * FIRST_DROP * Math.exp(-k * years) * Math.exp((-KM_RATE * Math.max(kmTotal, 0)) / 10_000);
}

/** Restwert, mit dem gerechnet wird: berechnet oder manuell eingegeben */
export function effectiveResidualPct(s: Scenario, kind: 'ice' | 'ev'): number {
  if (s.residual.mode === 'manual') return s[kind].residualValuePct;
  const years = Math.max(1, Math.round(s.years));
  return residualPct(kind, years, s.kmPerYear * years, s.residual.evOutlook);
}
