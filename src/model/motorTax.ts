/**
 * Motorbezogene Versicherungssteuer für Pkw (Klasse M1), § 6 Abs. 3 VersStG.
 *
 * Quelle: BMF, "Steuersatz motorbezogene Versicherungssteuer"
 * https://www.bmf.gv.at/themen/steuern/kraftfahrzeuge/motorbezogene-versicherungsteuer/steuersatz-motorbezogene-vers.html
 * (Stand 1.1.2026)
 *
 * Nicht abgedeckt: Erstzulassung vor 1.10.2020, Plug-in-Hybride, Wechselkennzeichen,
 * Befreiungen.
 */

export interface MotorTaxResult {
  perMonth: number;
  perYear: number;
  warnings: string[];
}

/** Abzugsbeträge [kW, g CO2/km] nach Jahr der Erstzulassung (Verbrenner, Pkw ab 1.10.2020). */
export const ICE_DEDUCTIONS: Readonly<Record<number, readonly [number, number]>> = {
  2020: [65, 115],
  2021: [64, 112],
  2022: [63, 109],
  2023: [62, 106],
  2024: [61, 103],
  2025: [60, 100],
  2026: [59, 97],
  2027: [58, 94],
};

const ICE_RATE = 0.72;
const ICE_MIN_KW = 5;
const ICE_MIN_CO2 = 5;

const round2 = (x: number) => Math.round(x * 100) / 100;

export function iceMotorTax(powerKw: number, co2GPerKm: number, firstRegistrationYear: number): MotorTaxResult {
  const warnings: string[] = [];
  const years = Object.keys(ICE_DEDUCTIONS).map(Number);
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);
  let year = firstRegistrationYear;
  if (year < minYear) {
    warnings.push(`Erstzulassung vor Oktober 2020 wird nicht unterstützt – gerechnet mit Werten für ${minYear}.`);
    year = minYear;
  } else if (year > maxYear) {
    warnings.push(`Abzugsbeträge für ${firstRegistrationYear} nicht hinterlegt – gerechnet mit Werten für ${maxYear}.`);
    year = maxYear;
  }
  const [kwDeduction, co2Deduction] = ICE_DEDUCTIONS[year]!;
  const kwBase = Math.max(powerKw - kwDeduction, ICE_MIN_KW);
  const co2Base = Math.max(co2GPerKm - co2Deduction, ICE_MIN_CO2);
  const perMonth = round2(kwBase * ICE_RATE + co2Base * ICE_RATE);
  return { perMonth, perYear: round2(perMonth * 12), warnings };
}

/** Stufentarif: [Breite der Stufe, Satz]; letzte Stufe mit Infinity. */
type Tiers = readonly (readonly [number, number])[];

function tiered(base: number, tiers: Tiers): number {
  let rest = base;
  let sum = 0;
  for (const [width, rate] of tiers) {
    const portion = Math.min(rest, width);
    if (portion <= 0) break;
    sum += portion * rate;
    rest -= portion;
  }
  return sum;
}

const EV_POWER_TIERS: Tiers = [
  [35, 0.25],
  [25, 0.35],
  [Infinity, 0.45],
];
const EV_WEIGHT_TIERS: Tiers = [
  [500, 0.015],
  [700, 0.03],
  [Infinity, 0.045],
];

/** Rein elektrische Pkw, seit 1.4.2025 steuerpflichtig. */
export function evMotorTax(ratedPowerKw: number, curbWeightKg: number): MotorTaxResult {
  const kwBase = Math.max(ratedPowerKw - 45, 10);
  const kgBase = Math.max(curbWeightKg - 900, 200);
  const perMonth = round2(tiered(kwBase, EV_POWER_TIERS) + tiered(kgBase, EV_WEIGHT_TIERS));
  return { perMonth, perYear: round2(perMonth * 12), warnings: [] };
}
