import { describe, expect, it } from 'vitest';
import { buildEvTypesRdw, type RdwFuel, type RdwGroup, rdwMake, rdwName, stripMake } from './rdw';

describe('Namen aus den RDW-Daten', () => {
  it.each([
    ['MODEL Y', 'Model Y'],
    ['KONA, KAUAI', 'Kona'],
    ['IX1 EDRIVE20', 'iX1 eDrive20'],
    ['I4 XDRIVE40', 'i4 xDrive40'],
    ['Q4 E-TRON', 'Q4 e-tron'],
    ['MUSTANG MACH-E', 'Mustang Mach-E'],
    ['ID.3', 'ID.3'],
    ['ENYAQ  85', 'Enyaq 85'],
    ['EQA 250+', 'EQA 250+'],
    ['iX3 50 xDrive', 'iX3 50 xDrive'],
  ])('%s → %s', (raw, name) => {
    expect(rdwName(raw)).toBe(name);
  });

  it('Marken-Schreibweisen zusammengeführt', () => {
    expect(rdwMake('VW')).toBe('Volkswagen');
    expect(rdwMake('VOLKSWAGEN')).toBe('Volkswagen');
    expect(rdwMake('BMW I')).toBe('BMW');
    expect(rdwMake('DS AUTOMOBILES')).toBe('DS');
    expect(rdwMake('KIA')).toBe('Kia');
  });

  it('Marke im Handelsnamen nur weglassen, wenn ein Name übrig bleibt', () => {
    expect(stripMake('BYD Dolphin Surf', 'BYD')).toBe('Dolphin Surf');
    expect(stripMake('Lexus RZ350E', 'Lexus')).toBe('RZ350E');
    expect(stripMake('Polestar 3', 'Polestar')).toBe('Polestar 3');
    expect(stripMake('DS 3 Crossback', 'DS')).toBe('DS 3 Crossback');
    expect(stripMake('Born', 'Cupra')).toBe('Born');
  });
});

describe('buildEvTypesRdw', () => {
  const g = (k: string, over: Partial<RdwGroup> = {}): RdwGroup => ({
    merk: 'TESLA',
    handelsbenaming: 'MODEL Y',
    typegoedkeuringsnummer: 'e4*2018/858*00135*13',
    mmin: '1992',
    mmax: '1992',
    k,
    d0: '20250113',
    d1: '20261127',
    n: '100',
    ...over,
  });
  const ev = (kenteken: string, rated: string, max: string, wh = '140.00'): RdwFuel[] => [
    {
      kenteken,
      brandstof_omschrijving: 'Elektriciteit',
      nominaal_continu_maximumvermogen: rated,
      netto_max_vermogen_elektrisch: max,
      elektrisch_verbruik_enkel_elektrisch_wltp: wh,
    },
  ];

  it('gleiche Leistungen = ein Typ, Spannen und Zeitraum zusammengefasst', () => {
    const fuel = new Map([
      ['A', ev('A', '114.00', '220.00', '127.00')],
      ['B', ev('B', '114.00', '220.00', '148.00')],
      ['C', ev('C', '88.00', '220.00', '157.00')],
    ]);
    const types = buildEvTypesRdw(
      [
        g('A', { mmin: '1953', typegoedkeuringsnummer: 'e4*2018/858*00135*12' }),
        g('B', { mmax: '2003', d0: '20250301', d1: '20261231' }),
        g('C', { d0: '20220131', d1: '20250408', mmin: '1984', mmax: '2054' }),
      ],
      fuel,
    );
    expect(types).toHaveLength(2);
    const [old, cur] = types;
    expect(old).toMatchObject({ ratedPowerKw: 88, maxPowerKw: 220, registered: ['2022-01', '2025-04'] });
    expect(cur).toMatchObject({
      id: 'tesla-model-y-220-114',
      make: 'Tesla',
      name: 'Model Y',
      massEuKg: [1953, 2003],
      consumptionWltp: [12.7, 14.8],
      approvals: ['e4*2018/858*00135'],
      registrations: 200,
      registered: ['2025-01', '2026-12'],
    });
  });

  it('nur reine E-Autos mit 30-min-Leistung, genug Fahrzeugen und Masse', () => {
    const fuel = new Map<string, RdwFuel[]>([
      ['PHEV', [{ kenteken: 'PHEV', brandstof_omschrijving: 'Benzine' }, ...ev('PHEV', '50', '80')]],
      ['H2', [{ kenteken: 'H2', brandstof_omschrijving: 'Waterstof' }]],
      ['NORATED', ev('NORATED', '', '150')],
      ['FEW', ev('FEW', '100', '200')],
      ['NOMASS', ev('NOMASS', '100', '200')],
      ['SWAP', ev('SWAP', '300', '200')],
    ]);
    const types = buildEvTypesRdw(
      [g('PHEV'), g('H2'), g('NORATED'), g('FEW', { n: '2' }), g('NOMASS', { mmin: undefined, mmax: undefined }), g('SWAP'), g('MISSING')],
      fuel,
    );
    expect(types).toEqual([]);
  });
});
