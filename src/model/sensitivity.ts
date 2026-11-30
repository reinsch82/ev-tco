import { effectiveInsurance } from './insurance';
import { effectiveResidualPct } from './residual';
import { computeTco } from './tco';
import type { ChargingSourceId, Scenario } from './types';

/** Ein Parameter, der für Sensitivität und Schwellenwerte variiert werden kann. */
export interface Parameter {
  id: string;
  label: string;
  unit: string;
  get(s: Scenario): number;
  set(s: Scenario, value: number): Scenario;
  /** sinnvoller Suchbereich für die Schwellenwertsuche */
  range(s: Scenario): [number, number];
}

const clone = (s: Scenario): Scenario => structuredClone(s);

const chargingPrice = (id: ChargingSourceId, label: string): Parameter => ({
  id: `charging.${id}.price`,
  label,
  unit: '€/kWh',
  get: (s) => s.charging.find((c) => c.id === id)?.pricePerKwh ?? 0,
  set: (s, v) => {
    const n = clone(s);
    const c = n.charging.find((x) => x.id === id);
    if (c) c.pricePerKwh = v;
    return n;
  },
  range: () => [0, 2],
});

/** Alle Strompreise gemeinsam skalieren – „Strom wird X % teurer“. */
const electricityFactor: Parameter = {
  id: 'electricity.factor',
  label: 'Strompreis-Niveau (alle Ladearten)',
  unit: '×',
  get: () => 1,
  set: (s, f) => {
    const n = clone(s);
    for (const c of n.charging) c.pricePerKwh *= f;
    return n;
  },
  range: () => [0, 10],
};

const simple = (
  id: string,
  label: string,
  unit: string,
  path: (s: Scenario) => { obj: Record<string, unknown>; key: string },
  range: (s: Scenario) => [number, number],
): Parameter => ({
  id,
  label,
  unit,
  get: (s) => {
    const { obj, key } = path(s);
    return obj[key] as number;
  },
  set: (s, v) => {
    const n = clone(s);
    const { obj, key } = path(n);
    obj[key] = v;
    return n;
  },
  range,
});

/**
 * Restwert: variiert wird der Wert, mit dem gerechnet wird. Im Modus „berechnen“ wird dafür
 * auf „manuell“ umgestellt und die andere Seite auf ihrem berechneten Wert festgehalten.
 */
const residual = (kind: 'ice' | 'ev', label: string): Parameter => ({
  id: `${kind}.residual`,
  label,
  unit: '%',
  get: (s) => effectiveResidualPct(s, kind),
  set: (s, v) => {
    const n = clone(s);
    if (n.residual.mode === 'computed') {
      n.ice.residualValuePct = effectiveResidualPct(s, 'ice');
      n.ev.residualValuePct = effectiveResidualPct(s, 'ev');
      n.residual.mode = 'manual';
    }
    n[kind].residualValuePct = v;
    return n;
  },
  range: () => [0, 100],
});

/** Versicherung: wie Restwert – im Modus „berechnen“ auf „manuell“ umstellen, andere Seite festhalten. */
const insurance = (kind: 'ice' | 'ev', label: string): Parameter => ({
  id: `${kind}.insurance`,
  label,
  unit: '€/Jahr',
  get: (s) => effectiveInsurance(s, kind),
  set: (s, v) => {
    const n = clone(s);
    if (n.insurance.mode === 'computed') {
      n.ice.insurancePerYear = effectiveInsurance(s, 'ice');
      n.ev.insurancePerYear = effectiveInsurance(s, 'ev');
      n.insurance.mode = 'manual';
    }
    n[kind].insurancePerYear = v;
    return n;
  },
  range: () => [0, 10000],
});

const at = <T extends object>(obj: T, key: keyof T & string) => ({ obj: obj as Record<string, unknown>, key });

export const PARAMETERS: Parameter[] = [
  simple('kmPerYear', 'Fahrleistung', 'km/Jahr', (s) => at(s, 'kmPerYear'), () => [0, 100_000]),
  simple('fuelPrice', 'Treibstoffpreis', '€/l', (s) => at(s, 'fuelPricePerLiter'), () => [0, 6]),
  electricityFactor,
  chargingPrice('publicAc', 'Preis öffentlich AC'),
  chargingPrice('publicDc', 'Preis öffentlich DC'),
  chargingPrice('home', 'Preis Laden zu Hause'),
  simple('ice.purchase', 'Kaufpreis Verbrenner', '€', (s) => at(s.ice, 'purchasePrice'), (s) => [0, s.ice.purchasePrice * 4]),
  simple('ev.purchase', 'Kaufpreis E-Auto', '€', (s) => at(s.ev, 'purchasePrice'), (s) => [0, s.ev.purchasePrice * 4]),
  residual('ice', 'Restwert Verbrenner'),
  residual('ev', 'Restwert E-Auto'),
  simple('ice.consumption', 'Verbrauch Verbrenner (WLTP)', 'l/100 km', (s) => at(s.ice, 'consumptionWltp'), () => [0, 30]),
  simple('ev.consumption', 'Verbrauch E-Auto (WLTP)', 'kWh/100 km', (s) => at(s.ev, 'consumptionWltp'), () => [0, 60]),
  simple('ice.maintenance', 'Wartung Verbrenner', '€/Jahr', (s) => at(s.ice, 'maintenancePerYear'), () => [0, 5000]),
  simple('ev.maintenance', 'Wartung E-Auto', '€/Jahr', (s) => at(s.ev, 'maintenancePerYear'), () => [0, 5000]),
  insurance('ice', 'Versicherung Verbrenner'),
  insurance('ev', 'Versicherung E-Auto'),
  simple('years', 'Haltedauer', 'Jahre', (s) => at(s, 'years'), () => [1, 30]),
];

export interface TornadoBar {
  param: Parameter;
  base: number;
  /** Vorteil E-Auto bei Wert × (1 − delta) bzw. × (1 + delta) */
  low: number;
  high: number;
  span: number;
}

/**
 * Tornado-Analyse: jeden Parameter um ±delta variieren und die Änderung des
 * E-Auto-Vorteils messen. Parameter mit Basiswert 0 werden übersprungen.
 */
export function tornado(s: Scenario, delta = 0.2, params: Parameter[] = PARAMETERS): TornadoBar[] {
  const bars: TornadoBar[] = [];
  for (const p of params) {
    if (p.id === 'years') continue; // ganzzahlig, eigenes Thema
    const base = p.get(s);
    if (base === 0) continue;
    const low = computeTco(p.set(s, base * (1 - delta))).advantageEv;
    const high = computeTco(p.set(s, base * (1 + delta))).advantageEv;
    bars.push({ param: p, base, low, high, span: Math.abs(high - low) });
  }
  return bars.sort((a, b) => b.span - a.span);
}

export interface Threshold {
  param: Parameter;
  current: number;
  /** Wert, bei dem beide Fahrzeuge gleich teuer sind; null = im Suchbereich keiner */
  breakEven: number | null;
}

/**
 * Schwellenwert per Bisektion: bei welchem Wert ist der E-Auto-Vorteil = 0?
 * Setzt Monotonie im Suchbereich voraus (gilt für alle definierten Parameter).
 */
export function threshold(s: Scenario, p: Parameter): Threshold {
  const f = (x: number) => computeTco(p.set(s, x)).advantageEv;
  let [lo, hi] = p.range(s);
  let flo = f(lo);
  const fhi = f(hi);
  const current = p.get(s);
  if (flo === 0) return { param: p, current, breakEven: lo };
  if (Math.sign(flo) === Math.sign(fhi)) return { param: p, current, breakEven: null };
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (Math.abs(fm) < 0.01) return { param: p, current, breakEven: mid };
    if (Math.sign(fm) === Math.sign(flo)) {
      lo = mid;
      flo = fm;
    } else {
      hi = mid;
    }
  }
  return { param: p, current, breakEven: (lo + hi) / 2 };
}

export const THRESHOLD_PARAMS = [
  'electricity.factor',
  'fuelPrice',
  'kmPerYear',
  'ev.residual',
  'ev.purchase',
  'ev.consumption',
].map((id) => PARAMETERS.find((p) => p.id === id)!);
