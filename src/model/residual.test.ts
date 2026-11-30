import { describe, expect, it } from 'vitest';
import { DEFAULT_SCENARIO, PRESETS } from './presets';
import { effectiveResidualPct, residualPct } from './residual';
import { PARAMETERS } from './sensitivity';
import { computeTco } from './tco';
import type { Scenario } from './types';

const computed = (patch: Partial<Scenario> = {}): Scenario => ({
  ...structuredClone(DEFAULT_SCENARIO),
  residual: { mode: 'computed', evOutlook: 'base' },
  ...patch,
});

describe('Restwert-Kalibrierung', () => {
  it('trifft ÖAMTC/Eurotax 5 Jahre / 75.000 km: Verbrenner ≈ 39 %, E-Auto ≈ 31 %', () => {
    expect(residualPct('ice', 5, 75_000, 'base')).toBeCloseTo(39, 0);
    expect(residualPct('ev', 5, 75_000, 'base')).toBeCloseTo(31, 0);
  });

  it('pessimistisch trifft Autovista AT 3 Jahre / 60.000 km: E-Auto ≈ 36,7 %', () => {
    expect(residualPct('ev', 3, 60_000, 'pessimistic')).toBeCloseTo(36.7, 0);
  });

  it('optimistisch: nach 3 Jahren / 45.000 km nur ≈ 2,6 Prozentpunkte unter dem Verbrenner (T&E 2026)', () => {
    expect(residualPct('ice', 3, 45_000, 'base') - residualPct('ev', 3, 45_000, 'optimistic')).toBeCloseTo(2.6, 0);
  });

  it('fällt mit Alter und km, Aussichten sind geordnet', () => {
    expect(residualPct('ice', 6, 90_000, 'base')).toBeLessThan(residualPct('ice', 5, 90_000, 'base'));
    expect(residualPct('ice', 5, 100_000, 'base')).toBeLessThan(residualPct('ice', 5, 75_000, 'base'));
    const ev = (o: 'pessimistic' | 'base' | 'optimistic') => residualPct('ev', 5, 75_000, o);
    expect(ev('pessimistic')).toBeLessThan(ev('base'));
    expect(ev('base')).toBeLessThan(ev('optimistic'));
  });
});

describe('Restwert im Szenario', () => {
  it('manuell (Default, AustriaTech): eingegebener Wert gilt', () => {
    expect(DEFAULT_SCENARIO.residual.mode).toBe('manual');
    expect(effectiveResidualPct(DEFAULT_SCENARIO, 'ev')).toBe(DEFAULT_SCENARIO.ev.residualValuePct);
  });

  it('berechnet: hängt von Haltedauer und Fahrleistung ab', () => {
    const s = computed({ years: 5, kmPerYear: 15_000 });
    expect(effectiveResidualPct(s, 'ice')).toBeCloseTo(residualPct('ice', 5, 75_000, 'base'), 10);
    const r = computeTco(s);
    expect(r.rows.at(-1)!.ice.residual).toBeCloseTo((-s.ice.purchasePrice * effectiveResidualPct(s, 'ice')) / 100, 6);
  });

  it('warnt bei Haltedauer über 5 Jahren', () => {
    expect(computeTco(computed({ years: 10 })).warnings.some((w) => w.includes('fortgeschrieben'))).toBe(true);
    expect(computeTco(computed({ years: 5 })).warnings.some((w) => w.includes('fortgeschrieben'))).toBe(false);
  });

  it('Sensitivität: Restwert setzen stellt auf manuell und hält die andere Seite fest', () => {
    const s = computed({ years: 5 });
    const p = PARAMETERS.find((x) => x.id === 'ev.residual')!;
    expect(p.get(s)).toBeCloseTo(effectiveResidualPct(s, 'ev'), 10);
    const n = p.set(s, 50);
    expect(n.residual.mode).toBe('manual');
    expect(n.ev.residualValuePct).toBe(50);
    expect(n.ice.residualValuePct).toBeCloseTo(effectiveResidualPct(s, 'ice'), 10);
  });

  it('Modellvergleiche rechnen mit berechnetem Restwert', () => {
    for (const p of PRESETS.filter((x) => x.group === 'models')) expect(p.scenario.residual.mode).toBe('computed');
  });
});
