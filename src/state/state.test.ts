import { describe, expect, it } from 'vitest';
import { DEFAULT_SCENARIO } from '../model/presets';
import { addSnapshot, HISTORY_KEY, type KV, loadHistory, saveHistory, trim } from './history';
import { normalizeScenario } from './scenario';
import { decodeScenarioHash, encodeScenarioHash } from './url';

const memory = (): KV & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
};

describe('normalizeScenario', () => {
  it('lehnt falsche Version ab', () => {
    expect(normalizeScenario({ version: 2 })).toBeNull();
    expect(normalizeScenario('kaputt')).toBeNull();
  });

  it('alte Szenarien ohne Restwert-Modus bleiben manuell, ungültige Werte werden ersetzt', () => {
    expect(normalizeScenario({ version: 1, ev: { residualValuePct: 30 } })!.residual).toEqual({ mode: 'manual', evOutlook: 'base' });
    expect(normalizeScenario({ version: 1, residual: { mode: 'raten', evOutlook: 'super' } })!.residual).toEqual({ mode: 'manual', evOutlook: 'base' });
    expect(normalizeScenario({ version: 1, residual: { mode: 'computed', evOutlook: 'optimistic' } })!.residual).toEqual({
      mode: 'computed',
      evOutlook: 'optimistic',
    });
  });

  it('alte Szenarien ohne Versicherungs-Modus bleiben manuell', () => {
    expect(normalizeScenario({ version: 1 })!.insurance).toEqual({ mode: 'manual', kasko: 'none' });
    expect(normalizeScenario({ version: 1, insurance: { mode: 'computed', kasko: 'gold' } })!.insurance).toEqual({ mode: 'computed', kasko: 'none' });
  });

  it('füllt fehlende Felder auf und verwirft falsche Typen', () => {
    const s = normalizeScenario({ version: 1, kmPerYear: 20000, years: 'zehn', ev: { purchasePrice: 35000 } })!;
    expect(s.kmPerYear).toBe(20000);
    expect(s.years).toBe(DEFAULT_SCENARIO.years);
    expect(s.ev.purchasePrice).toBe(35000);
    expect(s.ev.consumptionWltp).toBe(DEFAULT_SCENARIO.ev.consumptionWltp);
    expect(s.charging.map((c) => c.id)).toEqual(['home', 'homePv', 'work', 'publicAc', 'publicDc']);
  });

  it('übernimmt motorTax-Varianten', () => {
    const s = normalizeScenario({ ...DEFAULT_SCENARIO, ev: { ...DEFAULT_SCENARIO.ev, motorTax: { mode: 'computed' } } })!;
    expect(s.ev.motorTax).toEqual({ mode: 'computed' });
  });
});

describe('Historie', () => {
  it('speichert, lädt und dedupliziert', () => {
    const store = memory();
    let h = addSnapshot([], DEFAULT_SCENARIO, 1, 1000);
    h = addSnapshot(h, DEFAULT_SCENARIO, 1, 2000);
    expect(h).toHaveLength(1);
    expect(h[0]!.savedAt).toBe(2000);
    h = addSnapshot(h, { ...DEFAULT_SCENARIO, kmPerYear: 15000 }, 2, 3000);
    saveHistory(store, h);
    const loaded = loadHistory(store);
    expect(loaded.map((e) => e.scenario.kmPerYear)).toEqual([15000, 12000]);
  });

  it('behält angeheftete Einträge beim Kürzen', () => {
    const entries = Array.from({ length: 5 }, (_, i) => ({
      id: String(i),
      savedAt: 10 - i,
      label: null,
      pinned: i === 4,
      scenario: DEFAULT_SCENARIO,
      advantageEv: 0,
    }));
    expect(trim(entries, 2).map((e) => e.id)).toEqual(['0', '1', '4']);
  });

  it('ignoriert kaputten Storage-Inhalt', () => {
    const store = memory();
    store.setItem(HISTORY_KEY, '{nicht json');
    expect(loadHistory(store)).toEqual([]);
  });
});

describe('URL', () => {
  it('Roundtrip mit Umlauten', () => {
    const s = { ...structuredClone(DEFAULT_SCENARIO), ev: { ...DEFAULT_SCENARIO.ev, name: 'Škoda Elroq – Größe M' } };
    expect(decodeScenarioHash(encodeScenarioHash(s))).toEqual(s);
  });

  it('ungültiger Hash ergibt null', () => {
    expect(decodeScenarioHash('#s=%%%')).toBeNull();
    expect(decodeScenarioHash('#foo')).toBeNull();
  });
});
