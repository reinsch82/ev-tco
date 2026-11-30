import { DEFAULT_SCENARIO } from '../model/presets';
import type { ChargingSource, Scenario } from '../model/types';

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Tief zusammenführen: nur Felder übernehmen, die im Default existieren und denselben Typ haben. */
function mergeShape<T>(base: T, raw: unknown): T {
  if (!isObj(base) || !isObj(raw)) return base;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(base)) {
    const r = raw[k];
    if (r === undefined) continue;
    if (isObj(v)) out[k] = mergeShape(v, r);
    else if (typeof r === typeof v && !(typeof r === 'number' && !Number.isFinite(r))) out[k] = r;
  }
  return out as T;
}

/**
 * Unbekannte Daten (localStorage, URL) in ein gültiges Scenario überführen.
 * Fehlende oder ungültige Felder werden mit Defaults aufgefüllt; null bei falscher Version.
 */
export function normalizeScenario(raw: unknown): Scenario | null {
  if (!isObj(raw) || raw.version !== 1) return null;
  const s = mergeShape(DEFAULT_SCENARIO, raw);

  // motorTax ist eine Union – getrennt behandeln
  for (const k of ['ice', 'ev'] as const) {
    const mt = isObj(raw[k]) ? (raw[k] as Record<string, unknown>).motorTax : undefined;
    if (isObj(mt) && mt.mode === 'computed') s[k].motorTax = { mode: 'computed' };
    else if (isObj(mt) && mt.mode === 'manual' && typeof mt.perYear === 'number')
      s[k].motorTax = { mode: 'manual', perYear: mt.perYear };
    else s[k].motorTax = structuredClone(DEFAULT_SCENARIO[k].motorTax);
  }
  s.ice.kind = 'ice';
  s.ev.kind = 'ev';
  if (s.ice.fuel !== 'diesel' && s.ice.fuel !== 'super') s.ice.fuel = 'super';
  if (s.residual.mode !== 'computed' && s.residual.mode !== 'manual') s.residual.mode = DEFAULT_SCENARIO.residual.mode;
  if (!['pessimistic', 'base', 'optimistic'].includes(s.residual.evOutlook)) s.residual.evOutlook = DEFAULT_SCENARIO.residual.evOutlook;
  if (s.insurance.mode !== 'computed' && s.insurance.mode !== 'manual') s.insurance.mode = DEFAULT_SCENARIO.insurance.mode;
  if (!['none', 'partial', 'full'].includes(s.insurance.kasko)) s.insurance.kasko = DEFAULT_SCENARIO.insurance.kasko;

  // charging: Array mit fixen IDs
  const rawCharging = Array.isArray(raw.charging) ? raw.charging : [];
  s.charging = DEFAULT_SCENARIO.charging.map((d): ChargingSource => {
    const r = rawCharging.find((c) => isObj(c) && c.id === d.id);
    return mergeShape(d, r);
  });
  return s;
}

export const scenarioKey = (s: Scenario): string => JSON.stringify(s);
