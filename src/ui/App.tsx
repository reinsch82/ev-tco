import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useFuelPrices } from '../data/fuelPrices';
import { DEFAULT_SCENARIO, PRESETS } from '../model/presets';
import { REPO_URL } from './links';
import { computeTco } from '../model/tco';
import type { Scenario } from '../model/types';
import { addSnapshot, type HistoryEntry, loadCurrent, loadHistory, saveCurrent, saveHistory } from '../state/history';
import { scenarioKey } from '../state/scenario';
import { decodeScenarioHash, encodeScenarioHash } from '../state/url';
import { Form } from './Form';
import { History } from './History';
import { Results } from './Results';
import { VisitorCounter } from './VisitorCounter';

const SNAPSHOT_DELAY_MS = 2000;

const storage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

function initialScenario(): Scenario {
  return decodeScenarioHash(location.hash) ?? (storage() && loadCurrent(storage()!)) ?? structuredClone(DEFAULT_SCENARIO);
}

export function App() {
  const [s, setS] = useState<Scenario>(initialScenario);
  const [history, setHistory] = useState<HistoryEntry[]>(() => (storage() ? loadHistory(storage()!) : []));
  const [copied, setCopied] = useState(false);
  const fuel = useFuelPrices();
  const result = useMemo(() => computeTco(s), [s]);
  const key = scenarioKey(s);
  const firstRender = useRef(true);

  const update = (fn: (d: Scenario) => void) =>
    setS((prev) => {
      const next = structuredClone(prev);
      fn(next);
      return next;
    });

  const changeHistory = (entries: HistoryEntry[]) => {
    setHistory(entries);
    const st = storage();
    if (st) saveHistory(st, entries);
  };

  // aktuellen Stand sofort sichern, Historien-Snapshot nach kurzer Pause
  useEffect(() => {
    const st = storage();
    if (st) saveCurrent(st, s);
    if (location.hash) window.history.replaceState(null, '', location.pathname + location.search);
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const t = setTimeout(() => {
      setHistory((h) => {
        const next = addSnapshot(h, s, result.advantageEv);
        if (st) saveHistory(st, next);
        return next;
      });
    }, SNAPSHOT_DELAY_MS);
    return () => clearTimeout(t);
  }, [key]);

  const share = async () => {
    const url = location.origin + location.pathname + encodeScenarioHash(s);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      prompt('Link zum Kopieren', url);
    }
  };

  return (
    <div class="app">
      <header class="top">
        <div>
          <h1>Was kostet ein E-Auto wirklich?</h1>
          <p class="muted">
            Gesamtkosten von Neuwagen im Vergleich, mit allen Annahmen offen gelegt. Ändere jeden Wert und sieh, welcher davon das Ergebnis wirklich bewegt.
          </p>
        </div>
        <div class="toolbar">
          <label class="field inline">
            <span class="field-label">Vorlage</span>
            <select
              onChange={(e) => {
                const p = PRESETS.find((x) => x.id === (e.target as HTMLSelectElement).value);
                if (p) setS(structuredClone(p.scenario));
                (e.target as HTMLSelectElement).value = '';
              }}
            >
              <option value="">Vorlage laden …</option>
              {(
                [
                  ['study', 'Studien'],
                  ['models', 'Modellvergleiche (Listenpreise)'],
                ] as const
              ).map(([group, title]) => (
                <optgroup key={group} label={title}>
                  {PRESETS.filter((p) => p.group === group).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <button type="button" onClick={share}>
            {copied ? 'Link kopiert ✓' : 'Link teilen'}
          </button>
        </div>
      </header>

      <main class="layout">
        <section class="col-inputs" aria-label="Eingaben">
          <Form s={s} update={update} fuel={fuel} />
          <details class="section" open>
            <summary>Verlauf ({history.length})</summary>
            <div class="section-body">
              <History
                entries={history}
                currentKey={key}
                keyOf={(e) => scenarioKey(e.scenario)}
                onLoad={(e) => setS(structuredClone(e.scenario))}
                onChange={changeHistory}
              />
            </div>
          </details>
        </section>
        <section class="col-results" aria-label="Ergebnis">
          <Results s={s} r={result} />
        </section>
      </main>

      <footer class="muted small">
        <p>
          Vorlagen: {PRESETS.filter((p) => p.group === 'study').map((p) => p.description).join(' ')} Modellvergleiche: Listenpreise und
          WLTP-Werte laut Hersteller, Restwert und Haftpflichtprämie geschätzt (ohne Kasko), übrige Annahmen wie AustriaTech-Basis. Motorbezogene Versicherungssteuer nach{' '}
          <a href="https://www.bmf.gv.at/themen/steuern/kraftfahrzeuge/motorbezogene-versicherungsteuer/steuersatz-motorbezogene-vers.html">BMF</a>, Pkw ab
          Erstzulassung 10/2020. Alle Angaben ohne Gewähr. Deine Eingaben bleiben in diesem Browser.
        </p>
        <p>
          Quellcode und Daten auf <a href={REPO_URL}>GitHub</a>. Anregungen, Fehlermeldungen und Pull Requests sind willkommen, besonders für
          fehlende Modelle. Modelle mit Preis bitte immer mit Quelle (Preisliste des Herstellers mit Stand),{' '}
          <a href={`${REPO_URL}#fahrzeugdaten-ergänzen`}>so geht's</a>.
        </p>
        <VisitorCounter />
      </footer>
    </div>
  );
}
