import { useEffect, useState } from 'preact/hooks';
import type { EvTypeData } from '../model/vehicles';

/**
 * E-Auto-Typen aus den niederländischen Zulassungsdaten (public/data/ev-types.json, erzeugt
 * von scripts/update-ev-types.ts, ~33 kB gzip). Wird nach dem ersten Rendern im Hintergrund
 * geladen – so blockiert es den Seitenaufbau nicht und die Auswahl ist gefüllt, bevor man sie öffnet.
 */
let cache: Promise<EvTypeData | 'error'> | null = null;

function load(): Promise<EvTypeData | 'error'> {
  cache ??= fetch(`${import.meta.env.BASE_URL}data/ev-types.json`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d: EvTypeData | null) => (d?.types?.length ? d : 'error'))
    .catch(() => 'error' as const);
  return cache;
}

export function useEvTypes(): EvTypeData | null | 'error' {
  const [data, setData] = useState<EvTypeData | null | 'error'>(null);
  useEffect(() => {
    let alive = true;
    const start = () => load().then((d) => alive && setData(d));
    const idle = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(start, { timeout: 2000 });
    else setTimeout(start, 500);
    return () => {
      alive = false;
    };
  }, []);
  return data;
}
