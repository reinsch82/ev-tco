import type { ChargingSource, Scenario } from './types';

export interface Preset {
  id: string;
  label: string;
  description: string;
  source?: { title: string; url: string };
  scenario: Scenario;
}

const charging = (shares: Partial<Record<ChargingSource['id'], [number, number]>>): ChargingSource[] =>
  (['home', 'homePv', 'work', 'publicAc', 'publicDc'] as const).map((id) => ({
    id,
    sharePct: shares[id]?.[0] ?? 0,
    pricePerKwh: shares[id]?.[1] ?? DEFAULT_PRICES[id],
  }));

/** Startwerte für Ladearten ohne Anteil – nur damit das Feld nicht leer ist. */
const DEFAULT_PRICES: Record<ChargingSource['id'], number> = {
  home: 0.3,
  homePv: 0.08,
  work: 0,
  publicAc: 0.6,
  publicDc: 0.6,
};

const ARTICLE = {
  title: 'Der Standard, 30.11.2026: Um wie viel ein E-Auto in zehn Jahren günstiger ist als ein Verbrenner (AustriaTech im Auftrag des BMIMI)',
  url: 'https://www.derstandard.at/',
};

/**
 * Annahmen der AustriaTech-Vergleichsrechnung (Kleinwagen, 12.000 km/Jahr, 10 Jahre).
 * Versicherung inkl. motorbezogener Versicherungssteuer, daher mot. VersSt = 0 manuell.
 * kW/CO2/Gewicht sind Platzhalter und nur relevant, wenn die Steuer berechnet wird.
 */
const austriaTech: Scenario = {
  version: 1,
  kmPerYear: 12_000,
  years: 10,
  firstRegistrationYear: 2026,
  fuelPricePerLiter: 1.95,
  fuelPriceGrowthPct: 0,
  electricityPriceGrowthPct: 0,
  charging: charging({ home: [90, 0.3], publicAc: [10, 0.6] }),
  wallboxCost: 0,
  thgBonusPerYear: 100,
  discountRatePct: 0,
  ice: {
    kind: 'ice',
    name: 'Kleinwagen Benzin (Clio/Polo)',
    fuel: 'super',
    purchasePrice: 23_050,
    residualValuePct: 0,
    maintenancePerYear: 700,
    tyresPerYear: 0,
    insurancePerYear: 700,
    motorTax: { mode: 'manual', perYear: 0 },
    powerKw: 67,
    co2GPerKm: 130,
    consumptionWltp: 5.8,
    realWorldSurchargePct: 0,
  },
  ev: {
    kind: 'ev',
    name: 'Kleinwagen elektrisch (Inster/R5)',
    purchasePrice: 27_500,
    residualValuePct: 0,
    maintenancePerYear: 400,
    tyresPerYear: 0,
    insurancePerYear: 500,
    motorTax: { mode: 'manual', perYear: 0 },
    powerKw: 50,
    curbWeightKg: 1400,
    consumptionWltp: 13,
    realWorldSurchargePct: 0,
    extraChargingLossPct: 0,
  },
};

export const PRESETS: Preset[] = [
  {
    id: 'austriatech',
    label: 'AustriaTech-Studie (Basis)',
    description:
      '90 % zu Hause (0,30 €/kWh), 10 % öffentlich (0,60 €/kWh), WLTP-Verbrauch, kein Restwert. Ergebnis laut Artikel: rund 10.000 € Vorteil E-Auto.',
    source: ARTICLE,
    scenario: austriaTech,
  },
  {
    id: 'austriatech-public',
    label: 'AustriaTech-Studie (nur öffentlich)',
    description:
      '100 % öffentlich zu 0,60 €/kWh. Laut Artikel rund 4.750 € Vorteil – nachrechenbar nur ohne THG-Prämie; mit Prämie sind es rund 5.760 €.',
    source: ARTICLE,
    scenario: { ...structuredClone(austriaTech), charging: charging({ publicAc: [100, 0.6] }) },
  },
];

export const DEFAULT_SCENARIO: Scenario = structuredClone(austriaTech);
