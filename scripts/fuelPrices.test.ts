import { describe, expect, it } from 'vitest';
import { appendHistoryCsv, type ApiRegion, type ApiStation, collectPrices, districts, stats } from './fuelPrices';

const regions: ApiRegion[] = [
  {
    code: 4,
    type: 'BL',
    name: 'Oberösterreich',
    subRegions: [
      { code: 416, type: 'PB', name: 'Urfahr-Umgebung' },
      { code: 401, type: 'PB', name: 'Linz' },
    ],
  },
  { code: 9, type: 'BL', name: 'Wien', subRegions: [{ code: 900, type: 'PB', name: 'Wien' }] },
];

const station = (id: number, die?: number, sup?: number): ApiStation => ({
  id,
  prices: [
    ...(die !== undefined ? [{ fuelType: 'DIE', amount: die }] : []),
    ...(sup !== undefined ? [{ fuelType: 'SUP', amount: sup }] : []),
  ],
});

describe('Spritpreis-Aufbereitung', () => {
  it('findet alle politischen Bezirke', () => {
    expect(districts(regions).map((r) => r.code)).toEqual([416, 401, 900]);
  });

  it('dedupliziert Tankstellen über Regionen und filtert Ausreißer', () => {
    const prices = collectPrices([[station(1, 1.8), station(2, 1.9)], [station(2, 1.9), station(3, 0), { id: 4 }]], 'DIE');
    expect([...prices.entries()]).toEqual([
      [1, 1.8],
      [2, 1.9],
    ]);
  });

  it('berechnet Median und Quartile', () => {
    expect(stats([1.7, 1.8, 1.9, 2.0])).toEqual({ median: 1.85, mean: 1.85, p25: 1.775, p75: 1.925, stations: 4 });
  });

  it('Historien-CSV ersetzt Einträge desselben Tages', () => {
    const s = stats([1.8]);
    const first = appendHistoryCsv('', '2026-11-30', [['diesel', s]]);
    const second = appendHistoryCsv(first, '2026-11-30', [['diesel', stats([1.9])]]);
    expect(second.trim().split('\n')).toEqual(['date,fuel,median,mean,p25,p75,stations', '2026-11-30,diesel,1.9,1.9,1.9,1.9,1']);
  });
});
