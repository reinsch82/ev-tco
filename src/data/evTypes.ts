import { useEffect, useState } from 'preact/hooks';
import type { EvTypeData } from '../model/vehicles';

/**
 * E-Auto-Typen aus der Schweizer Typengenehmigung (public/data/ev-types.json, erzeugt
 * von scripts/update-ev-types.ts). Erst laden, wenn jemand die Auswahl benutzt (~25 kB gzip).
 */
export function useEvTypes(enabled: boolean): EvTypeData | null | 'error' {
  const [data, setData] = useState<EvTypeData | null | 'error'>(null);
  useEffect(() => {
    if (!enabled || data) return;
    fetch(`${import.meta.env.BASE_URL}data/ev-types.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: EvTypeData | null) => setData(d?.types?.length ? d : 'error'))
      .catch(() => setData('error'));
  }, [enabled]);
  return data;
}
