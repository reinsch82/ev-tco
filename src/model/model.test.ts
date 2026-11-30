import { describe, expect, it } from 'vitest';
import { evMotorTax, iceMotorTax } from './motorTax';
import { PRESETS } from './presets';
import { PARAMETERS, threshold, tornado } from './sensitivity';
import { blendedElectricityPrice, computeTco, sumBreakdown } from './tco';
import type { Scenario } from './types';

const preset = (id: string): Scenario => structuredClone(PRESETS.find((p) => p.id === id)!.scenario);

describe('motorbezogene Versicherungssteuer', () => {
  it('E-Auto: KPMG-Beispiel 120 kW / 2.200 kg = 57,25 €/Monat', () => {
    // https://kpmg.com/at/de/home/insights/2025/03/in-motorbezogene-versst-auf-e-autos.html
    const r = evMotorTax(120, 2200);
    expect(r.perMonth).toBe(57.25);
    expect(r.perYear).toBe(687);
  });

  it('E-Auto: WKO-Beispiel Leistungskomponente 100 kW = 15,75 €', () => {
    // Gewicht am Minimum (200 kg × 0,015 = 3 €)
    expect(evMotorTax(100, 1000).perMonth).toBe(15.75 + 3);
  });

  it('E-Auto: Mindestwerte 10 kW und 200 kg', () => {
    expect(evMotorTax(20, 800).perMonth).toBe(10 * 0.25 + 200 * 0.015);
  });

  it('Verbrenner: BMF-Beispiel 140 kW, 180 g, Erstzulassung 2025 = 115,20 €/Monat', () => {
    const r = iceMotorTax(140, 180, 2025);
    expect(r.perMonth).toBe(115.2);
    expect(r.perYear).toBe(1382.4);
  });

  it('Verbrenner: Mindestbemessung 5 kW / 5 g', () => {
    expect(iceMotorTax(50, 80, 2026).perMonth).toBe(7.2);
  });

  it('Verbrenner: unbekanntes Jahr wird geklemmt und gewarnt', () => {
    const r = iceMotorTax(100, 120, 2030);
    expect(r.warnings).toHaveLength(1);
    expect(r.perMonth).toBe(iceMotorTax(100, 120, 2027).perMonth);
  });
});

describe('TCO', () => {
  it('reproduziert die AustriaTech-Rechnung (≈ 50.600 vs. 40.600 €)', () => {
    const r = computeTco(preset('austriatech'));
    expect(r.ice.total).toBeCloseTo(50_622, 0);
    expect(r.ev.total).toBeCloseTo(40_648, 0);
    expect(r.advantageEv).toBeCloseTo(9_974, 0);
  });

  it('Szenario „nur öffentlich“ ergibt ≈ 5.760 € (Artikel: 4.750 € – passt nur ohne THG)', () => {
    const s = preset('austriatech-public');
    expect(computeTco(s).advantageEv).toBeCloseTo(5_762, 0);
    expect(computeTco({ ...s, thgBonusPerYear: 0 }).advantageEv).toBeCloseTo(4_762, 0);
  });

  it('gewichteter Strompreis 90/10', () => {
    expect(blendedElectricityPrice(preset('austriatech'))).toBeCloseTo(0.33, 10);
  });

  it('Anteile werden normiert und eine Warnung erzeugt', () => {
    const s = preset('austriatech');
    s.charging.find((c) => c.id === 'home')!.sharePct = 45;
    s.charging.find((c) => c.id === 'publicAc')!.sharePct = 5;
    const r = computeTco(s);
    expect(r.blendedElectricityPrice).toBeCloseTo(0.33, 10);
    expect(r.warnings.some((w) => w.includes('50 %'))).toBe(true);
  });

  it('Restwert reduziert die Kosten im letzten Jahr', () => {
    const s = preset('austriatech');
    s.ev.residualValuePct = 20;
    const r = computeTco(s);
    expect(r.rows.at(-1)!.ev.residual).toBeCloseTo(-5_500, 6);
    expect(r.advantageEv).toBeCloseTo(9_974 + 5_500, 0);
  });

  it('Break-even nach ≈ 3,1 Jahren', () => {
    // Mehrpreis 4.450 €, jährlicher Vorteil ≈ 1.442 € → ca. 3,1 Jahre
    const r = computeTco(preset('austriatech'));
    expect(r.breakEvenYear).toBeGreaterThan(3);
    expect(r.breakEvenYear).toBeLessThan(3.2);
  });

  it('Realverbrauch: +1 kWh/100 km kostet über 120.000 km ≈ 396 €', () => {
    const base = computeTco(preset('austriatech'));
    const s = preset('austriatech');
    s.ev.consumptionWltp = 14;
    expect(base.advantageEv - computeTco(s).advantageEv).toBeCloseTo(396, 6);
  });

  it('entgangene Zinsen: Summe = Endwert der Zahlungen, Reihung wie beim Barwert', () => {
    const plain = computeTco(preset('austriatech'));
    const s = preset('austriatech');
    s.discountRatePct = 3;
    const r = computeTco(s);
    const n = plain.rows.length - 1;
    const endValue = (k: 'ice' | 'ev') =>
      plain.rows.reduce((a, row) => a + sumBreakdown(row[k]) * Math.pow(1.03, n - row.year), 0);
    expect(r.ice.total).toBeGreaterThan(plain.ice.total);
    expect(r.ice.total).toBeCloseTo(endValue('ice'), 6);
    expect(r.ev.total).toBeCloseTo(endValue('ev'), 6);
    expect(r.ice.breakdown.interest).toBeCloseTo(r.ice.total - plain.ice.total, 6);
    expect(r.rows[1]!.ev.interest).toBeCloseTo(0.03 * (s.ev.purchasePrice + s.wallboxCost), 6);
    // E-Auto ist vorne teurer → Break-even später, Vorteil in heutigem Geld kleiner
    expect(r.breakEvenYear!).toBeGreaterThan(plain.breakEvenYear!);
    expect(r.advantageEv / Math.pow(1.03, n)).toBeLessThan(plain.advantageEv);
  });

  it('berechnete mot. VersSt wird jährlich angesetzt', () => {
    const s = preset('austriatech');
    s.ev.motorTax = { mode: 'computed' };
    s.ev.powerKw = 120;
    s.ev.curbWeightKg = 2200;
    expect(computeTco(s).ev.breakdown.motorTax).toBeCloseTo(6_870, 6);
  });
});

describe('Sensitivität', () => {
  it('Tornado ist nach Spannweite sortiert', () => {
    const bars = tornado(preset('austriatech'));
    expect(bars.length).toBeGreaterThan(5);
    for (let i = 1; i < bars.length; i++) expect(bars[i - 1]!.span).toBeGreaterThanOrEqual(bars[i]!.span);
  });

  it('Schwellenwert Treibstoffpreis liegt unter dem aktuellen Preis', () => {
    const p = PARAMETERS.find((x) => x.id === 'fuelPrice')!;
    const t = threshold(preset('austriatech'), p);
    expect(t.breakEven).not.toBeNull();
    expect(t.breakEven!).toBeLessThan(1.95);
    const s = p.set(preset('austriatech'), t.breakEven!);
    expect(Math.abs(computeTco(s).advantageEv)).toBeLessThan(1);
  });

  it('Schwellenwert ohne Vorzeichenwechsel ist null', () => {
    // E-Auto ist schon bei 0 % Restwert günstiger – höherer Restwert ändert das Vorzeichen nie
    const p = PARAMETERS.find((x) => x.id === 'ev.residual')!;
    expect(threshold(preset('austriatech'), p).breakEven).toBeNull();
  });

  it('Schwellenwert Wartung E-Auto = 400 € + Vorteil/Jahre', () => {
    const m = PARAMETERS.find((x) => x.id === 'ev.maintenance')!;
    expect(threshold(preset('austriatech'), m).breakEven).toBeCloseTo(400 + 9_974.2 / 10, 0);
  });
});
