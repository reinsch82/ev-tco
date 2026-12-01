/**
 * Fahrzeugkatalog: Herstellerangaben einzelner Modelle (src/data/vehicles.json)
 * und vorgeschlagene Vergleichspaare. Jedes Modell lässt sich in ein Szenario
 * übernehmen, sodass man beliebig kombinieren kann.
 */
import type { EvVehicle, IceVehicle, Scenario } from './types';

/** Einzelwert oder Spanne [min, max], so wie der Hersteller sie angibt. */
export type ValueOrRange = number | [number, number];

export interface Source {
  title: string;
  url: string;
  /** Abrufdatum bzw. Stand der Preisliste, ISO (JJJJ-MM-TT) */
  date: string;
}

interface CatalogVehicleBase {
  /** eindeutig, kebab-case, z. B. "bmw-ix1-edrive20" */
  id: string;
  brand: string;
  model: string;
  variant: string;
  /** Listenpreis Österreich inkl. NoVA und USt */
  priceEur: number;
  /** WLTP kombiniert: l/100 km bzw. kWh/100 km */
  consumptionWltp: ValueOrRange;
  /** Masse in fahrbereitem Zustand (EU, inkl. 75 kg Fahrer) */
  massEuKg: ValueOrRange;
  sources: Source[];
  note?: string;
}

export interface CatalogIce extends CatalogVehicleBase {
  kind: 'ice';
  fuel: 'super' | 'diesel';
  /** Leistung des Verbrennungsmotors (bei Hybriden nicht die Systemleistung) */
  powerKw: number;
  co2GPerKm: ValueOrRange;
}

export interface CatalogEv extends CatalogVehicleBase {
  kind: 'ev';
  /** Spitzenleistung, nur zur Information */
  maxPowerKw: number;
  /** 30-Minuten-Leistung (Nenndauerleistung) – Basis der mot. VersSt */
  ratedPowerKw: number;
}

export type CatalogVehicle = CatalogIce | CatalogEv;

export interface Comparison {
  id: string;
  label: string;
  ice: string;
  ev: string;
  note?: string;
}

export interface Catalog {
  vehicles: CatalogVehicle[];
  comparisons: Comparison[];
}

/** Fahrer laut EU-Masse (VO (EU) 1230/2012); das Eigengewicht im Zulassungsschein ist ohne Fahrer. */
export const DRIVER_KG = 75;

/** Mittelwert einer Spanne, sonst der Wert selbst. */
export const mid = (v: ValueOrRange): number => (Array.isArray(v) ? (v[0] + v[1]) / 2 : v);

const round = (x: number, digits: number) => Math.round(x * 10 ** digits) / 10 ** digits;

export const vehicleName = (v: CatalogVehicle): string => `${v.brand} ${v.model} ${v.variant}`;

/** Ab diesem Alter gilt ein Listenpreis als möglicherweise veraltet (Preislisten ändern sich mehrmals im Jahr). */
export const PRICE_MAX_AGE_MONTHS = 6;

/** Stand der Preisliste = Datum der ersten Quelle (Konvention: erste Quelle ist die Preisliste). */
export function priceAgeMonths(v: CatalogVehicle, today: Date): number {
  const d = new Date(v.sources[0]!.date);
  return (today.getFullYear() - d.getFullYear()) * 12 + (today.getMonth() - d.getMonth());
}

/**
 * Herstellerdaten eines Katalogmodells in die passende Seite des Szenarios übernehmen.
 * Nutzungsannahmen (Restwert, Wartung, Versicherung, Realaufschlag) bleiben unverändert,
 * die mot. VersSt wird auf „berechnen“ gestellt, weil die Grundlagen jetzt bekannt sind.
 */
export function applyVehicle(s: Scenario, v: CatalogVehicle): Scenario {
  const out = structuredClone(s);
  if (v.kind === 'ice') {
    const d: IceVehicle = out.ice;
    d.fuel = v.fuel;
    d.powerKw = v.powerKw;
    d.co2GPerKm = Math.round(mid(v.co2GPerKm));
    setCommon(d, v);
  } else {
    const d: EvVehicle = out.ev;
    d.powerKw = v.ratedPowerKw;
    d.curbWeightKg = Math.round(mid(v.massEuKg) - DRIVER_KG);
    setCommon(d, v);
  }
  return out;
}

function setCommon(d: IceVehicle | EvVehicle, v: CatalogVehicle) {
  d.name = vehicleName(v);
  d.purchasePrice = v.priceEur;
  d.consumptionWltp = round(mid(v.consumptionWltp), 1);
  d.motorTax = { mode: 'computed' };
}

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Prüft den Katalog; liefert lesbare Fehlermeldungen (leer = ok). Läuft als Test in der CI. */
export function validateCatalog(c: Catalog): string[] {
  const errors: string[] = [];
  const ids = new Map<string, CatalogVehicle>();

  const range = (id: string, field: string, v: ValueOrRange | undefined, lo: number, hi: number) => {
    const vals = Array.isArray(v) ? v : [v];
    if (Array.isArray(v) && (v.length !== 2 || v[0]! > v[1]!)) errors.push(`${id}: ${field} muss [min, max] sein`);
    for (const x of vals)
      if (typeof x !== 'number' || !(x >= lo && x <= hi)) errors.push(`${id}: ${field} = ${String(x)} liegt nicht in ${lo}–${hi}`);
  };

  for (const v of c.vehicles) {
    const id = v.id ?? '(ohne id)';
    if (!ID.test(id)) errors.push(`${id}: id muss kebab-case sein`);
    if (ids.has(id)) errors.push(`${id}: id doppelt`);
    ids.set(id, v);
    for (const f of ['brand', 'model', 'variant'] as const) if (!v[f]?.trim()) errors.push(`${id}: ${f} fehlt`);
    range(id, 'priceEur', v.priceEur, 10_000, 300_000);
    range(id, 'massEuKg', v.massEuKg, 800, 3_500);
    if (!v.sources?.length) errors.push(`${id}: mindestens eine Quelle nötig`);
    for (const s of v.sources ?? []) {
      if (!/^https:\/\//.test(s.url)) errors.push(`${id}: Quelle braucht https-URL`);
      if (!DATE.test(s.date)) errors.push(`${id}: Quellendatum im Format JJJJ-MM-TT`);
      if (!s.title?.trim()) errors.push(`${id}: Quelle ohne Titel`);
    }
    if (v.kind === 'ice') {
      if (v.fuel !== 'super' && v.fuel !== 'diesel') errors.push(`${id}: fuel muss "super" oder "diesel" sein`);
      range(id, 'consumptionWltp (l/100 km)', v.consumptionWltp, 2, 15);
      range(id, 'co2GPerKm', v.co2GPerKm, 40, 350);
      range(id, 'powerKw', v.powerKw, 30, 500);
    } else if (v.kind === 'ev') {
      range(id, 'consumptionWltp (kWh/100 km)', v.consumptionWltp, 10, 30);
      range(id, 'maxPowerKw', v.maxPowerKw, 30, 800);
      range(id, 'ratedPowerKw', v.ratedPowerKw, 10, 300);
      if (v.ratedPowerKw > v.maxPowerKw) errors.push(`${id}: ratedPowerKw (30 min) größer als maxPowerKw`);
    } else {
      errors.push(`${id}: kind muss "ice" oder "ev" sein`);
    }
  }

  const cmpIds = new Set<string>();
  for (const p of c.comparisons) {
    if (!ID.test(p.id)) errors.push(`Vergleich ${p.id}: id muss kebab-case sein`);
    if (cmpIds.has(p.id)) errors.push(`Vergleich ${p.id}: id doppelt`);
    cmpIds.add(p.id);
    if (!p.label?.trim()) errors.push(`Vergleich ${p.id}: label fehlt`);
    if (ids.get(p.ice)?.kind !== 'ice') errors.push(`Vergleich ${p.id}: "${p.ice}" ist kein Verbrenner im Katalog`);
    if (ids.get(p.ev)?.kind !== 'ev') errors.push(`Vergleich ${p.id}: "${p.ev}" ist kein E-Auto im Katalog`);
  }
  return errors;
}

/**
 * E-Auto-Typ aus den niederländischen Zulassungsdaten (RDW), erzeugt von
 * scripts/update-ev-types.ts nach public/data/ev-types.json. Ohne Preis.
 */
export interface EvType {
  id: string;
  make: string;
  name: string;
  /** Spitzenleistung, nur zur Information */
  maxPowerKw: number;
  /** 30-Minuten-Leistung */
  ratedPowerKw: number;
  /** true, wenn die 30-Minuten-Leistung aus Einzelmotoren summiert wurde */
  ratedSummed: boolean;
  /** Masse in fahrbereitem Zustand inkl. Fahrer, Spanne über alle Ausführungen */
  massEuKg: [number, number];
  /**
   * WLTP kWh/100 km der zugelassenen Fahrzeuge, Spanne; null, wenn nicht angegeben.
   * Liegt oft über der Herstellerangabe (Wert einer bestimmten Ausführung mit Extras)
   * – wird deshalb nicht automatisch übernommen.
   */
  consumptionWltp: [number, number] | null;
  /** EU-Typgenehmigungsnummern ohne Nachtrag */
  approvals: string[];
  /** Anzahl zugelassener Fahrzeuge (NL) */
  registrations?: number;
  /** erste und letzte Erstzulassung, JJJJ-MM */
  registered?: [string, string];
}

export interface EvTypeData {
  updatedAt: string;
  source: { title: string; url: string };
  note: string;
  types: EvType[];
}

export const evTypeName = (t: EvType): string => `${t.make} ${t.name} (${t.maxPowerKw} kW, 30 min ${t.ratedPowerKw} kW)`;

/**
 * Steuerdaten eines Typs übernehmen (30-Minuten-Leistung, Eigengewicht). Kaufpreis,
 * Verbrauch und Nutzungsannahmen bleiben – der Verbrauch nur auf ausdrücklichen Wunsch.
 */
export function applyEvType(s: Scenario, t: EvType, withConsumption = false): Scenario {
  const out = structuredClone(s);
  out.ev.name = evTypeName(t);
  out.ev.powerKw = t.ratedPowerKw;
  out.ev.curbWeightKg = Math.round(mid(t.massEuKg) - DRIVER_KG);
  if (withConsumption && t.consumptionWltp) out.ev.consumptionWltp = round(mid(t.consumptionWltp), 1);
  out.ev.motorTax = { mode: 'computed' };
  return out;
}
