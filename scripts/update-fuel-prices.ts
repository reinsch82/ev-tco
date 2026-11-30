/**
 * Holt aktuelle Spritpreise aus dem E-Control-Spritpreisrechner und schreibt
 * public/data/fuel-prices.json sowie public/data/fuel-prices-history.csv.
 *
 * Aufruf: npm run data:fuel
 */
import { readFile, writeFile } from 'node:fs/promises';
import { appendHistoryCsv, type ApiRegion, type ApiStation, collectPrices, districts, type FuelCode, stats } from './fuelPrices';

const BASE = 'https://api.e-control.at/sprit/1.0';
const OUT_JSON = 'public/data/fuel-prices.json';
const OUT_CSV = 'public/data/fuel-prices-history.csv';
/** Unter dieser Anzahl Tankstellen gilt der Lauf als fehlgeschlagen (alte Daten bleiben). */
const MIN_STATIONS = 100;
const CONCURRENCY = 4;

async function getJson<T>(url: string, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText} für ${url}`);
      return (await res.json()) as T;
    } catch (e) {
      lastError = e;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    }
  }
  throw lastError;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]!);
      }
    }),
  );
  return out;
}

async function main() {
  const regions = await getJson<ApiRegion[]>(`${BASE}/regions?includeCities=false`);
  const pbs = districts(regions);
  if (pbs.length < 50) throw new Error(`Nur ${pbs.length} Bezirke gefunden – API-Format geändert?`);

  const fuels: Record<'diesel' | 'super', FuelCode> = { diesel: 'DIE', super: 'SUP' };
  const result: Record<string, ReturnType<typeof stats>> = {};
  for (const [name, code] of Object.entries(fuels)) {
    const responses = await mapLimit(pbs, CONCURRENCY, (pb) =>
      getJson<ApiStation[]>(`${BASE}/search/gas-stations/by-region?code=${pb.code}&type=PB&fuelType=${code}&includeClosed=true`),
    );
    const prices = collectPrices(responses, code);
    if (prices.size < MIN_STATIONS) throw new Error(`Nur ${prices.size} Preise für ${name} – breche ab`);
    result[name] = stats(prices.values());
    console.log(`${name}: ${JSON.stringify(result[name])}`);
  }

  const now = new Date();
  const data = {
    updatedAt: now.toISOString(),
    source: { title: 'E-Control Spritpreisrechner', url: 'https://www.spritpreisrechner.at/' },
    note:
      'Median der Preise, die der E-Control-Spritpreisrechner je Bezirk ausweist. Dort werden nur die günstigsten Tankstellen je Region mit Preis gelistet – der Wert liegt daher eher unter dem österreichweiten Durchschnitt.',
    fuels: result,
  };
  await writeFile(OUT_JSON, JSON.stringify(data, null, 2) + '\n');

  const date = now.toISOString().slice(0, 10);
  const existing = await readFile(OUT_CSV, 'utf8').catch(() => '');
  await writeFile(OUT_CSV, appendHistoryCsv(existing, date, Object.entries(result)));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
