import { describe, expect, it } from 'vitest';
import { effectiveInsurance, liabilityPerYear } from './insurance';
import { DEFAULT_SCENARIO, PRESETS } from './presets';
import { PARAMETERS } from './sensitivity';
import type { EvVehicle, IceVehicle, Scenario } from './types';

const ice = (powerKw: number, co2GPerKm: number): IceVehicle => ({ ...DEFAULT_SCENARIO.ice, powerKw, co2GPerKm });
const ev = (curbWeightKg: number): EvVehicle => ({ ...DEFAULT_SCENARIO.ev, curbWeightKg });

describe('Haftpflicht, kalibriert auf ÖAMTC TCO-Berechnung 2026 (Generali, ohne mot. VersSt)', () => {
  // [Modell, berechnet, ÖAMTC-Wert] – Toleranz 50 € (Unsicherheit beim Herausrechnen der Steuer ±30 €)
  it.each([
    ['X1 sDrive20i, 125 kW, 133 g', liabilityPerYear(ice(125, 133)), 347],
    ['Kona 1.0 T-GDi, 84 kW, 131 g', liabilityPerYear(ice(84, 131)), 295],
    ['Golf 1.5 TSI, 110 kW, 122 g', liabilityPerYear(ice(110, 122)), 335],
    ['208 Hybrid, 81 kW, 102 g', liabilityPerYear(ice(81, 102)), 258],
    ['iX1 eDrive20, 1.865 kg', liabilityPerYear(ev(1865)), 320],
    ['Kona Elektro, ~1.580 kg', liabilityPerYear(ev(1580)), 255],
  ])('%s', (_name, calc, oeamtc) => {
    expect(Math.abs(calc - oeamtc)).toBeLessThan(50);
  });

  it('Umwelt-Bonus unter 121 g CO₂/km', () => {
    expect(liabilityPerYear(ice(100, 120))).toBeCloseTo(liabilityPerYear(ice(100, 121)) * 0.9, 6);
  });

  it('außerhalb der Daten begrenzt', () => {
    expect(liabilityPerYear(ice(500, 250))).toBe(420);
    expect(liabilityPerYear(ev(900))).toBe(200);
  });
});

describe('Versicherung im Szenario', () => {
  const computed = (kasko: Scenario['insurance']['kasko']): Scenario => ({
    ...structuredClone(DEFAULT_SCENARIO),
    insurance: { mode: 'computed', kasko },
  });

  it('manuell (Default, AustriaTech): eingegebener Wert gilt', () => {
    expect(DEFAULT_SCENARIO.insurance.mode).toBe('manual');
    expect(effectiveInsurance(DEFAULT_SCENARIO, 'ice')).toBe(DEFAULT_SCENARIO.ice.insurancePerYear);
  });

  it('Kasko in % des Kaufpreises, für beide Antriebe gleich', () => {
    const s = computed('full');
    const extra = (k: 'ice' | 'ev') => effectiveInsurance(s, k) - liabilityPerYear(s[k]);
    expect(extra('ice')).toBeCloseTo(s.ice.purchasePrice * 0.025, 6);
    expect(extra('ev')).toBeCloseTo(s.ev.purchasePrice * 0.025, 6);
    expect(effectiveInsurance(computed('partial'), 'ice')).toBeLessThan(effectiveInsurance(s, 'ice'));
    expect(effectiveInsurance(computed('none'), 'ice')).toBeCloseTo(liabilityPerYear(s.ice), 6);
  });

  it('Sensitivität stellt auf manuell und hält die andere Seite fest', () => {
    const s = computed('full');
    const p = PARAMETERS.find((x) => x.id === 'ice.insurance')!;
    const n = p.set(s, 999);
    expect(n.insurance.mode).toBe('manual');
    expect(n.ice.insurancePerYear).toBe(999);
    expect(n.ev.insurancePerYear).toBeCloseTo(effectiveInsurance(s, 'ev'), 6);
  });

  it('Modellvergleiche rechnen mit berechneter Haftpflicht ohne Kasko', () => {
    for (const p of PRESETS.filter((x) => x.group === 'models')) expect(p.scenario.insurance).toEqual({ mode: 'computed', kasko: 'none' });
  });
});
