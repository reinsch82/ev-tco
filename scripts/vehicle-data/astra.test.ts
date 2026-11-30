import { describe, expect, it } from 'vitest';
import { parseCsv, parseRatedPower } from './astra';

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
