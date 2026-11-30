/**
 * Reine Funktionen für die Aufbereitung der E-Control-Spritpreisdaten (ohne Netzwerk, testbar).
 *
 * API: https://api.e-control.at/sprit/1.0 (Swagger: /sprit/1.0/doc/index.html)
 * Hinweis: Die API liefert je Abfrage nur Preise der günstigsten Tankstellen einer Region.
 * Die Statistik ist daher ein Preisniveau „günstiger Tankstellen“, kein Durchschnitt aller.
 */

export type FuelCode = 'DIE' | 'SUP';

export interface ApiRegion {
  code: number;
  type: string;
  name: string;
  subRegions?: ApiRegion[];
}

export interface ApiStation {
  id: number;
  name?: string;
  location?: { postalCode?: string; city?: string };
  prices?: { fuelType: string; amount: number }[];
}

export interface Stats {
  median: number;
  mean: number;
  p25: number;
  p75: number;
  stations: number;
}

/** Politische Bezirke (type "PB") aus dem Regionsbaum. */
export function districts(regions: ApiRegion[]): ApiRegion[] {
  return regions.flatMap((r) => (r.type === 'PB' ? [r] : districts(r.subRegions ?? [])));
}

/** Preise je Tankstelle (dedupliziert über die Station-ID). */
export function collectPrices(responses: ApiStation[][], fuel: FuelCode): Map<number, number> {
  const byStation = new Map<number, number>();
  for (const stations of responses) {
    for (const st of stations) {
      const p = st.prices?.find((x) => x.fuelType === fuel);
      if (p && Number.isFinite(p.amount) && p.amount > 0.5 && p.amount < 5) byStation.set(st.id, p.amount);
    }
  }
  return byStation;
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

export function stats(values: Iterable<number>): Stats {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) throw new Error('keine Preise');
  return {
    median: r3(quantile(sorted, 0.5)),
    mean: r3(sorted.reduce((a, b) => a + b, 0) / sorted.length),
    p25: r3(quantile(sorted, 0.25)),
    p75: r3(quantile(sorted, 0.75)),
    stations: sorted.length,
  };
}

/** Eine CSV-Zeile je Tag und Kraftstoff an die Historie anhängen (idempotent pro Tag). */
export function appendHistoryCsv(existing: string, date: string, rows: [string, Stats][]): string {
  const header = 'date,fuel,median,mean,p25,p75,stations';
  const lines = existing.trim() ? existing.trim().split('\n') : [header];
  const kept = lines.filter((l, i) => i === 0 || !l.startsWith(`${date},`));
  for (const [fuel, s] of rows) kept.push([date, fuel, s.median, s.mean, s.p25, s.p75, s.stations].join(','));
  return kept.join('\n') + '\n';
}
