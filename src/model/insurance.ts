/**
 * Typische jährliche Versicherungsprämie (inkl. 11 % Versicherungssteuer, ohne motorbezogene
 * Versicherungssteuer – die rechnet motorTax.ts) für Neuwagen, Bonus-Malus-Stufe niedrig.
 *
 * Haftpflicht:
 *  - Verbrenner nach kW: ÖAMTC/Generali stuft in kW-Klassen ein (Folder Kfz-Versicherungen 03/2026,
 *    https://www.oeamtc.at/Folder_Kfz-Versicherungen_03.2026.pdf/85.819.636), −10 % „Umwelt-Bonus“ unter 121 g CO₂/km.
 *  - E-Auto nach Eigengewicht: „Bei reinen Elektrofahrzeugen erfolgt die Prämieneinstufung nach Eigengewicht“ (dieselbe Quelle).
 *  - Höhe kalibriert auf die Haftpflicht laut ÖAMTC „TCO Berechnung“ 2026 (Generali-Tarif, ohne mot. VersSt
 *    herausgerechnet): X1 sDrive20i ~347 €, Kona 1.0 ~295 €, Golf 1.5 TSI ~313–356 €, 208 Hybrid ~258 €;
 *    iX1 ~320 €, Kona Elektro ~255 €, ID.3 ~280 €, e-208 ~230 €. Gegenprobe VVO 2025: Ø 293 € je Risiko
 *    ohne 11 % Steuer (alle Fahrzeuge und Baujahre).
 *  - Die E-Auto-Formel ist an nur vier Punkte angepasst; außerhalb der Daten begrenzt (CLAMP).
 *
 * Kasko (optional): VKI/durchblicker-Vergleich 2/2024 (https://konsument.at/autoversicherung), Vollkasko
 * Ø der fünf günstigsten Angebote 2,2–3,3 % des Listenpreises pro Jahr. Teilkasko grob 35 % davon
 * (Ab-Preise durchblicker). Für beide Antriebe gleich – für einen E-Auto-Aufschlag gibt es nur einen Datenpunkt.
 *
 * Die persönliche Prämie streut stark (Bonus-Malus, Wohnort, Versicherer: etwa Faktor 0,6–2).
 */
import type { EvVehicle, IceVehicle, KaskoType, Scenario } from './types';

export const ICE_LIABILITY = { base: 300, perKwAbove100: 0.004, ecoCo2Below: 121, ecoDiscount: 0.1, clamp: [240, 420] as const };
export const EV_LIABILITY = { base: 250, perKgAbove1500: 0.2, clamp: [200, 420] as const };
export const KASKO_PCT_OF_PRICE: Record<KaskoType, number> = { none: 0, partial: 2.5 * 0.35, full: 2.5 };

export const INSURANCE_SOURCES = {
  oeamtcTco: { title: 'ÖAMTC TCO-Berechnung 2026', url: 'https://www.oeamtc.at/TCO+Berechnung.pdf/86.399.418' },
  oeamtcTariff: { title: 'ÖAMTC Kfz-Versicherungen 03/2026', url: 'https://www.oeamtc.at/Folder_Kfz-Versicherungen_03.2026.pdf/85.819.636' },
  vki: { title: 'VKI Konsument, Autoversicherung 2024', url: 'https://konsument.at/autoversicherung' },
  vvo: {
    title: 'VVO Jahresbericht 2025',
    url: 'https://vvonet.vvo.at/vvo/vvonet_website.nsf/sysPages/Jahresbericht_2025_Daten.html/$file/VVO_Jahresbericht_2025_Datenteil.pdf',
  },
};

export const KASKO_LABELS: Record<KaskoType, string> = {
  none: 'nur Haftpflicht',
  partial: 'Haftpflicht + Teilkasko',
  full: 'Haftpflicht + Vollkasko',
};

const clamp = (x: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, x));

export function liabilityPerYear(v: IceVehicle | EvVehicle): number {
  if (v.kind === 'ice') {
    const raw = ICE_LIABILITY.base * (1 + ICE_LIABILITY.perKwAbove100 * (v.powerKw - 100));
    const eco = v.co2GPerKm < ICE_LIABILITY.ecoCo2Below ? 1 - ICE_LIABILITY.ecoDiscount : 1;
    return clamp(raw, ICE_LIABILITY.clamp) * eco;
  }
  return clamp(EV_LIABILITY.base + EV_LIABILITY.perKgAbove1500 * (v.curbWeightKg - 1500), EV_LIABILITY.clamp);
}

export function kaskoPerYear(v: IceVehicle | EvVehicle, kasko: KaskoType): number {
  return (v.purchasePrice * KASKO_PCT_OF_PRICE[kasko]) / 100;
}

/** Prämie, mit der gerechnet wird: berechnet oder manuell eingegeben */
export function effectiveInsurance(s: Scenario, kind: 'ice' | 'ev'): number {
  const v = s[kind];
  if (s.insurance.mode === 'manual') return v.insurancePerYear;
  return liabilityPerYear(v) + kaskoPerYear(v, s.insurance.kasko);
}
