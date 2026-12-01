import { describe, expect, it } from 'vitest';
import { evMotorTax } from './motorTax';
import { CATALOG, DEFAULT_SCENARIO, PRESETS } from './presets';
import { computeTco } from './tco';
import { applyEvType, applyVehicle, priceAgeMonths, type Catalog, type CatalogEv, type CatalogIce, DRIVER_KG, type EvType, mid, validateCatalog } from './vehicles';

const ev: CatalogEv = {
  id: 'test-ev',
  kind: 'ev',
  brand: 'Test',
  model: 'E',
  variant: 'Basis',
  priceEur: 40_000,
  consumptionWltp: [15, 16],
  maxPowerKw: 150,
  ratedPowerKw: 60,
  massEuKg: [1_800, 1_900],
  sources: [{ title: 'Preisliste', url: 'https://example.at/p.pdf', date: '2026-11-01' }],
};
const ice: CatalogIce = {
  id: 'test-ice',
  kind: 'ice',
  brand: 'Test',
  model: 'V',
  variant: '1.5',
  fuel: 'super',
  priceEur: 32_000,
  consumptionWltp: [6.1, 6.6],
  co2GPerKm: [138, 149],
  powerKw: 100,
  massEuKg: 1_450,
  sources: [{ title: 'Preisliste', url: 'https://example.at/p.pdf', date: '2026-11-01' }],
};

describe('Fahrzeugkatalog (src/data/vehicles.json)', () => {
  it('ist gültig', () => {
    expect(validateCatalog(CATALOG)).toEqual([]);
  });

  it('jeder Vergleich ergibt eine Vorlage mit berechneter Steuer', () => {
    const cmp = PRESETS.filter((p) => p.group === 'models');
    expect(cmp).toHaveLength(CATALOG.comparisons.length);
    for (const p of cmp) {
      expect(p.scenario.ice.motorTax.mode).toBe('computed');
      expect(p.scenario.ev.motorTax.mode).toBe('computed');
      expect(Number.isFinite(computeTco(p.scenario).advantageEv)).toBe(true);
    }
  });
});

describe('validateCatalog', () => {
  const ok: Catalog = { vehicles: [ev, ice], comparisons: [{ id: 'x', label: 'X', ice: 'test-ice', ev: 'test-ev' }] };

  it('akzeptiert gültige Daten', () => {
    expect(validateCatalog(ok)).toEqual([]);
  });

  it('findet doppelte IDs, falsche Referenzen und unplausible Werte', () => {
    const bad: Catalog = {
      vehicles: [ev, { ...ev, consumptionWltp: 6.1 }, { ...ice, co2GPerKm: [150, 140], sources: [] }],
      comparisons: [{ id: 'x', label: 'X', ice: 'test-ev', ev: 'fehlt' }],
    };
    const errors = validateCatalog(bad).join('\n');
    expect(errors).toContain('test-ev: id doppelt');
    expect(errors).toContain('consumptionWltp (kWh/100 km) = 6.1');
    expect(errors).toContain('co2GPerKm muss [min, max] sein');
    expect(errors).toContain('test-ice: mindestens eine Quelle');
    expect(errors).toContain('"test-ev" ist kein Verbrenner');
    expect(errors).toContain('"fehlt" ist kein E-Auto');
  });

  it('30-min-Leistung darf nicht über der Spitzenleistung liegen', () => {
    expect(validateCatalog({ vehicles: [{ ...ev, ratedPowerKw: 200 }], comparisons: [] })).toEqual([
      'test-ev: ratedPowerKw (30 min) größer als maxPowerKw',
    ]);
  });
});

describe('applyVehicle', () => {
  it('E-Auto: Mittelwerte, Nenndauerleistung, Eigengewicht ohne Fahrer', () => {
    const s = applyVehicle(DEFAULT_SCENARIO, ev);
    expect(s.ev.name).toBe('Test E Basis');
    expect(s.ev.purchasePrice).toBe(40_000);
    expect(s.ev.consumptionWltp).toBe(15.5);
    expect(s.ev.powerKw).toBe(60);
    expect(s.ev.curbWeightKg).toBe(1_850 - DRIVER_KG);
    expect(s.ev.motorTax).toEqual({ mode: 'computed' });
    expect(computeTco(s).ev.motorTaxPerYear).toBe(evMotorTax(60, 1_775).perYear);
  });

  it('Verbrenner: Kraftstoff, CO₂-Mittelwert, Verbrauch auf 0,1 gerundet', () => {
    const s = applyVehicle({ ...DEFAULT_SCENARIO, ice: { ...DEFAULT_SCENARIO.ice, fuel: 'diesel' } }, ice);
    expect(s.ice.fuel).toBe('super');
    expect(s.ice.co2GPerKm).toBe(Math.round(mid([138, 149])));
    expect(s.ice.consumptionWltp).toBe(6.4);
    expect(s.ice.powerKw).toBe(100);
  });

  it('lässt Nutzungsannahmen und die andere Seite unverändert', () => {
    const base = structuredClone(DEFAULT_SCENARIO);
    base.ev.residualValuePct = 35;
    const s = applyVehicle(base, ev);
    expect(s.ev.residualValuePct).toBe(35);
    expect(s.ev.insurancePerYear).toBe(base.ev.insurancePerYear);
    expect(s.ice).toEqual(base.ice);
    expect(base.ev.name).not.toBe(s.ev.name);
  });
});

describe('applyEvType (Typenliste)', () => {
  const t: EvType = {
    id: 'bmw-ix1-edrive20-150-68',
    make: 'BMW',
    name: 'iX1 eDrive20',
    maxPowerKw: 150,
    ratedPowerKw: 68,
    ratedSummed: false,
    massEuKg: [1940, 2080],
    consumptionWltp: [17.3, 17.5],
    approvals: ['ABC559'],
  };

  it('übernimmt 30-min-Leistung und Eigengewicht, Preis und Verbrauch bleiben', () => {
    const s = applyEvType(DEFAULT_SCENARIO, t);
    expect(s.ev.name).toBe('BMW iX1 eDrive20 (150 kW, 30 min 68 kW)');
    expect(s.ev.powerKw).toBe(68);
    expect(s.ev.curbWeightKg).toBe(2010 - DRIVER_KG);
    expect(s.ev.motorTax).toEqual({ mode: 'computed' });
    expect(s.ev.purchasePrice).toBe(DEFAULT_SCENARIO.ev.purchasePrice);
    expect(s.ev.consumptionWltp).toBe(DEFAULT_SCENARIO.ev.consumptionWltp);
  });

  it('Verbrauch nur auf Wunsch', () => {
    expect(applyEvType(DEFAULT_SCENARIO, t, true).ev.consumptionWltp).toBe(17.4);
  });
});

describe('priceAgeMonths', () => {
  it('zählt Monate seit dem Stand der ersten Quelle', () => {
    expect(priceAgeMonths(ev, new Date('2026-11-30'))).toBe(0);
    expect(priceAgeMonths(ev, new Date('2027-05-02'))).toBe(6);
    expect(priceAgeMonths({ ...ev, sources: [{ ...ev.sources[0]!, date: '2025-01-01' }] }, new Date('2026-11-30'))).toBe(22);
  });
});
