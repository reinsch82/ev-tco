import type { Scenario } from '../model/types';
import { normalizeScenario, scenarioKey } from './scenario';

export interface HistoryEntry {
  id: string;
  savedAt: number;
  label: string | null;
  pinned: boolean;
  scenario: Scenario;
  /** Vorteil E-Auto zum Zeitpunkt des Speicherns – nur für die Listenanzeige */
  advantageEv: number;
}

export const HISTORY_KEY = 'ev-tco:history:v1';
export const CURRENT_KEY = 'ev-tco:current:v1';
/** maximale Anzahl nicht angehefteter Einträge */
export const MAX_UNPINNED = 50;

/** Minimales Storage-Interface – erlaubt Tests ohne Browser. */
export type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function safeParse(text: string | null): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function safeSet(store: KV, key: string, value: string): void {
  try {
    store.setItem(key, value);
  } catch {
    // Quota überschritten oder Storage deaktiviert – Historie ist Komfort, kein Muss
  }
}

export function loadHistory(store: KV): HistoryEntry[] {
  const raw = safeParse(store.getItem(HISTORY_KEY));
  if (!Array.isArray(raw)) return [];
  const out: HistoryEntry[] = [];
  for (const e of raw) {
    if (typeof e !== 'object' || e === null) continue;
    const r = e as Record<string, unknown>;
    const scenario = normalizeScenario(r.scenario);
    if (!scenario || typeof r.id !== 'string' || typeof r.savedAt !== 'number') continue;
    out.push({
      id: r.id,
      savedAt: r.savedAt,
      label: typeof r.label === 'string' ? r.label : null,
      pinned: r.pinned === true,
      scenario,
      advantageEv: typeof r.advantageEv === 'number' ? r.advantageEv : 0,
    });
  }
  return out.sort((a, b) => b.savedAt - a.savedAt);
}

export function saveHistory(store: KV, entries: HistoryEntry[]): void {
  safeSet(store, HISTORY_KEY, JSON.stringify(entries));
}

/** Ältere nicht angeheftete Einträge über dem Limit entfernen. */
export function trim(entries: HistoryEntry[], max = MAX_UNPINNED): HistoryEntry[] {
  let unpinned = 0;
  return entries.filter((e) => e.pinned || ++unpinned <= max);
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/**
 * Snapshot hinzufügen. Ist das Szenario identisch mit dem neuesten Eintrag,
 * wird nichts gespeichert.
 */
export function addSnapshot(
  entries: HistoryEntry[],
  scenario: Scenario,
  advantageEv: number,
  now = Date.now(),
): HistoryEntry[] {
  const key = scenarioKey(scenario);
  if (entries.some((e) => scenarioKey(e.scenario) === key)) {
    // gleiche Rechnung existiert schon → nur nach vorne holen
    return entries
      .map((e) => (scenarioKey(e.scenario) === key ? { ...e, savedAt: now } : e))
      .sort((a, b) => b.savedAt - a.savedAt);
  }
  const entry: HistoryEntry = {
    id: newId(),
    savedAt: now,
    label: null,
    pinned: false,
    scenario: structuredClone(scenario),
    advantageEv,
  };
  return trim([entry, ...entries]);
}

export function loadCurrent(store: KV): Scenario | null {
  return normalizeScenario(safeParse(store.getItem(CURRENT_KEY)));
}

export function saveCurrent(store: KV, s: Scenario): void {
  safeSet(store, CURRENT_KEY, JSON.stringify(s));
}
