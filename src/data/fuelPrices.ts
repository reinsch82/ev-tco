import { useEffect, useState } from 'preact/hooks';

/** Format von public/data/fuel-prices.json (erzeugt von scripts/update-fuel-prices.ts) */
export interface FuelStats {
  median: number;
  mean: number;
  p25: number;
  p75: number;
  stations: number;
}

export interface FuelPriceData {
  updatedAt: string;
  source: { title: string; url: string };
  note: string;
  fuels: { diesel: FuelStats; super: FuelStats };
}

export function useFuelPrices(): FuelPriceData | null {
  const [data, setData] = useState<FuelPriceData | null>(null);
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/fuel-prices.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: FuelPriceData | null) => setData(d?.fuels ? d : null))
      .catch(() => setData(null));
  }, []);
  return data;
}
