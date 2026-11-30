import { describe, expect, it } from 'vitest';
import { type AstraAuto, buildEvTypes, checkEvTypes, consumptionKwh100, displayMake, parseCsv, parseRatedPower } from './astra';

describe('parseRatedPower (ASTRA chRemarks, Punkt 28)', () => {
  it.each([
    ['09) TG gültig ab …\n\n28) Dreissig-Minuten-Leistung: 68.00 kW\n', 68],
    ['28) Dreissig-Minuten-Leistung 62kW\n', 62],
    ['28) Dreissig-Minuten-Leistung: 53,0 kW bei 5500/min', 53],
    ['28) Dreissig-Minuten-Leistung: 26.3 KW', 26.3],
    ['28) Dreißig-Minuten-Leistung 105 kW', 105],
    ['28) 30-Minuten-Leistung: 85 kW', 85],
    ['28) Dreissig-Minuten-Leistung (Systemleistung): 78kW\n    Spannung: 360V\n\n56) a.W. …', 78],
  ])('%s → %d kW', (text, kw) => {
    expect(parseRatedPower(text)).toMatchObject({ kw, summed: false });
  });

  it('Spitzenleistung vor dem Stichwort wird ignoriert', () => {
    const r = parseRatedPower('28) Leistung: Frontmotor 170.00kW     Spannung: 255V - 470V\n    Dreissig-Minuten-Leistung (Systemleistung Gesamt): 120kW');
    expect(r.kw).toBe(120);
  });

  it('mehrere Motoren ohne Gesamtwert werden summiert und markiert', () => {
    expect(parseRatedPower('28) Dreissig-Minuten-Leistung: EASA= 70kW  /  EAWA= 95kW\n\n34) v= EASA')).toMatchObject({ kw: 165, summed: true });
  });

  it('Angaben nach „Elektromotor“ zählen nicht mehr dazu', () => {
    const r = parseRatedPower('28) Dreissig-Minuten-Leistung:  v= 104 kW, h=  67 kW\n    Elektromotor Antrieb: v= 157 kW, h= 131 kW, gesamt 288 kW');
    expect(r).toMatchObject({ kw: 171, summed: true });
  });

  it('Aufschlüsselung in Klammern wird nicht addiert', () => {
    expect(parseRatedPower('28) Dreissig-Minuten-Leistung: 275 kW (v= 80 kW und h= 195 kW)')).toMatchObject({ kw: 275, summed: false });
    expect(parseRatedPower('28) Dreissig-Minuten-Leistung: 119.0 kW (v= 41 kW  /  h= 78 kW)')).toMatchObject({ kw: 119, summed: false });
  });

  it('bereits angegebene Summe wird nicht nochmals addiert', () => {
    expect(parseRatedPower('28) Dreissig-Minuten-Leistung: v= 105 kW, h= 32.7 kW = 137.7 kW\n\n56) …')).toMatchObject({ kw: 137.7, summed: false });
  });

  it('ohne Stichwort: null', () => {
    expect(parseRatedPower('28) Leistung Elektromotor: v= 98kW / h= 197kW').kw).toBeNull();
  });
});

describe('parseCsv', () => {
  it('Semikolon, Anführungszeichen, Zeilenumbruch im Feld, CRLF', () => {
    const rows = [...parseCsv('"a";"b"\r\n"x;1";"zwei\nZeilen ""zitiert"""\n3;4')];
    expect(rows).toEqual([
      ['a', 'b'],
      ['x;1', 'zwei\nZeilen "zitiert"'],
      ['3', '4'],
    ]);
  });
});

const auto = (o: Partial<AstraAuto>): AstraAuto => ({
  tg: 'ABC559',
  make: 'BMW',
  name: 'iX1 eDrive20',
  category: 'M1',
  fuel: 'E',
  maxPowerKw: '150,00',
  massMin: '1940',
  massMax: '2080',
  remarks: '28) Dreissig-Minuten-Leistung: 68.00 kW',
  dateOfApproval: '2023-05-02',
  cancelationDate: '',
  ...o,
});

describe('buildEvTypes', () => {
  it('fasst Genehmigungen zu Typen zusammen, Masse und Verbrauch als Spanne', () => {
    const types = buildEvTypes(
      [auto({}), auto({ tg: 'ABC560', massMin: '1950', massMax: '2100' })],
      new Map([
        ['ABC559', [14.2]],
        ['ABC560', [16]],
      ]),
    );
    expect(types).toEqual([
      {
        id: 'bmw-ix1-edrive20-150-68',
        make: 'BMW',
        name: 'iX1 eDrive20',
        maxPowerKw: 150,
        ratedPowerKw: 68,
        ratedSummed: false,
        massEuKg: [1940, 2100],
        consumptionWltp: [14.2, 16],
        approvals: ['ABC559', 'ABC560'],
      },
    ]);
  });

  it('filtert Verbrenner, Nicht-Pkw, widerrufene, alte und unlesbare Genehmigungen', () => {
    const types = buildEvTypes(
      [
        auto({ fuel: 'B' }),
        auto({ category: 'N1' }),
        auto({ cancelationDate: '2024-01-01' }),
        auto({ dateOfApproval: '2019-03-01' }),
        auto({ remarks: '28) Leistung Elektromotor: 150 kW' }),
        auto({ massMin: '' }),
      ],
      new Map(),
    );
    expect(types).toEqual([]);
  });

  it('Schreibweise des Namens spielt keine Rolle', () => {
    expect(buildEvTypes([auto({}), auto({ name: 'IX1  EDRIVE20' })], new Map())).toHaveLength(1);
  });

  it('unterschiedliche Leistung = eigener Typ', () => {
    const types = buildEvTypes([auto({}), auto({ name: 'iX1 xDrive30', maxPowerKw: '225,00', remarks: '28) Dreissig-Minuten-Leistung: 104.00 kW' })], new Map());
    expect(types.map((t) => t.id)).toEqual(['bmw-ix1-edrive20-150-68', 'bmw-ix1-xdrive30-225-104']);
  });
});

describe('Hilfsfunktionen', () => {
  it('displayMake', () => {
    expect(['CITROEN', 'VW', 'MERCEDES-BENZ', 'KG MOBILITY', 'BYD'].map(displayMake)).toEqual(['Citroen', 'VW', 'Mercedes-Benz', 'KG Mobility', 'BYD']);
  });

  it('consumptionKwh100: Wh/km → kWh/100 km, kWh-Angaben bleiben, Unsinn → null', () => {
    expect(consumptionKwh100('142')).toBe(14.2);
    expect(consumptionKwh100('25,4')).toBe(25.4);
    expect(consumptionKwh100('0')).toBeNull();
    expect(consumptionKwh100('5')).toBeNull();
  });

  it('checkEvTypes meldet zu wenige Typen und fehlenden Verbrauch', () => {
    const t = buildEvTypes([auto({})], new Map());
    expect(checkEvTypes(t, 1)).toEqual(['nur 0/1 Typen mit WLTP-Verbrauch']);
    expect(checkEvTypes([], 150)[0]).toContain('nur 0 Typen');
  });
});
