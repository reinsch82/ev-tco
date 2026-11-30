import { useEffect, useState } from 'preact/hooks';
import { GOATCOUNTER_URL } from './links';

/** Seitenaufrufe insgesamt laut GoatCounter; bleibt leer, wenn der Dienst nicht erreichbar ist. */
export function VisitorCounter() {
  const [count, setCount] = useState<string | null>(null);
  useEffect(() => {
    fetch(`${GOATCOUNTER_URL}/counter/TOTAL.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { count?: string } | null) => d?.count && setCount(d.count))
      .catch(() => {});
  }, []);
  if (!count) return null;
  return (
    <p>
      {count} Seitenaufrufe, gezählt mit <a href={GOATCOUNTER_URL}>GoatCounter</a> (ohne Cookies, ohne personenbezogene Daten; dein
      Szenario wird nicht übertragen).
    </p>
  );
}
