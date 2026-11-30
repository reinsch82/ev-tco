/**
 * Reine Logik für den ASTRA-Typengenehmigungsdatensatz (Schweiz, TAS_Automobil.csv).
 *
 * Bei E-Autos steht in `maximumNetPower` die Spitzenleistung. Die 30-Minuten-Leistung
 * steht nur als Freitext in `chRemarks` unter Punkt „28)“, in wechselnden Schreibweisen:
 *   „Dreissig-Minuten-Leistung: 68.00 kW“, „… (Systemleistung): 101kW“,
 *   „EASA= 70kW  /  EAWA= 95kW“, „v= 104 kW, h=  67 kW“, „26.3 KW“, „53,0 kW bei 5500/min“
 */
import type { EvType } from '../../src/model/vehicles';

export interface RatedPower {
  /** 30-Minuten-Leistung in kW; bei mehreren Motoren ohne Gesamtangabe die Summe */
  kw: number | null;
  /** true, wenn kw aus mehreren Einzelwerten summiert wurde – bitte prüfen */
  summed: boolean;
  /** Originaltext des Abschnitts, zum Gegenlesen */
  text: string;
}

const KEYWORD = /(drei(?:ss|ß)ig|30)[\s-]*min(?:uten|\.)?[\s-]*leistung/i;
const KW = /(\d+(?:[.,]\d+)?)\s*kW/gi;
/** Ab hier beginnt eine andere Angabe (Spitzenleistung, Spannung …) */
const STOP = /(Elektromotor|Spannung|Leistung\s*:|Leistung Elektromotor|\n\s*\n|\n\d{2}\))/i;

const num = (s: string) => Number(s.replace(',', '.'));

export function parseRatedPower(remarks: string): RatedPower {
  const m = KEYWORD.exec(remarks);
  if (!m) return { kw: null, summed: false, text: '' };
  let rest = remarks.slice(m.index + m[0].length);
  const stop = STOP.exec(rest);
  if (stop) rest = rest.slice(0, stop.index);
  const text = (m[0] + rest).replace(/\s+/g, ' ').trim();
  // „275 kW (v= 80 kW und h= 195 kW)“: Aufschlüsselung in Klammern nicht mitzählen
  const outside = rest.replace(/\([^)]*\)/g, ' ');
  const values = [...(/\d\s*kW/i.test(outside) ? outside : rest).matchAll(KW)].map((x) => num(x[1]!));
  if (values.length === 0) return { kw: null, summed: false, text };
  // „Systemleistung Gesamt“ o. ä. mit genau einem Wert: direkt nehmen
  if (values.length === 1) return { kw: values[0]!, summed: false, text };
  const total = /gesamt|total/i.exec(rest);
  if (total) {
    const after = [...rest.slice(total.index).matchAll(KW)];
    if (after.length) return { kw: num(after[0]![1]!), summed: false, text };
  }
  // „v= 105 kW, h= 32.7 kW = 137.7 kW“: letzter Wert ist bereits die Summe
  const last = values.at(-1)!;
  const before = values.slice(0, -1).reduce((a, b) => a + b, 0);
  if (values.length >= 3 && Math.abs(before - last) < 0.5) return { kw: last, summed: false, text };
  return { kw: Math.round(values.reduce((a, b) => a + b, 0) * 10) / 10, summed: true, text };
}

/**
 * Minimaler CSV-Parser für ASTRA-Dateien: Trennzeichen „;“, Felder in "…",
 * Zeilenumbrüche innerhalb von Feldern, "" als escaptes Anführungszeichen.
 */
export function* parseCsv(text: string, sep = ';'): Generator<string[]> {
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      yield row;
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    yield row;
  }
}

/** Die Felder aus TAS_Automobil.csv, die für E-Auto-Typen gebraucht werden. */
export interface AstraAuto {
  tg: string;
  make: string;
  name: string;
  category: string;
  fuel: string;
  maxPowerKw: string;
  massMin: string;
  massMax: string;
  remarks: string;
  dateOfApproval: string;
  cancelationDate: string;
}

/** Genehmigungen vor diesem Datum gelten als Altbestand (Projekt rechnet nur Neuwagen). */
export const MIN_APPROVAL_DATE = '2021-01-01';

const num2 = (s: string) => Number(s.trim().replace(',', '.'));

/** Markennamen lesbar machen: „CITROEN“ → „Citroen“, Kürzel (VW, BMW, MG, DS) bleiben. */
export function displayMake(make: string): string {
  return make
    .trim()
    .split(/([\s-])/)
    .map((w) => (w.length <= 3 ? w : w[0]! + w.slice(1).toLowerCase()))
    .join('');
}

/**
 * WLTP-Stromverbrauch aus TAS_Emission.csv in kWh/100 km. Angegeben ist Wh/km;
 * einzelne Einträge stehen offensichtlich schon in kWh/100 km (< 60).
 */
export function consumptionKwh100(raw: string): number | null {
  const v = num2(raw);
  if (!Number.isFinite(v) || v <= 0) return null;
  const kwh = v < 60 ? v : v / 10;
  return kwh >= 10 && kwh <= 40 ? Math.round(kwh * 10) / 10 : null;
}

const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * E-Pkw (M1) aus den ASTRA-Daten zu Typen zusammenfassen: gleiche Marke, Handelsname,
 * Spitzen- und 30-Minuten-Leistung = ein Typ; Masse und Verbrauch als Spanne.
 * Genehmigungen ohne lesbare 30-Minuten-Leistung oder Masse werden übersprungen.
 */
export function buildEvTypes(autos: Iterable<AstraAuto>, consumptionByTg: Map<string, number[]>): EvType[] {
  const groups = new Map<string, EvType>();
  for (const a of autos) {
    if (a.fuel !== 'E' || a.category !== 'M1') continue;
    if (a.cancelationDate.trim() || a.dateOfApproval < MIN_APPROVAL_DATE) continue;
    const rated = parseRatedPower(a.remarks);
    const maxKw = num2(a.maxPowerKw);
    const mMin = num2(a.massMin);
    const mMax = a.massMax.trim() ? num2(a.massMax) : mMin;
    if (rated.kw === null || !(maxKw > 0) || !(mMin > 0) || rated.kw > maxKw) continue;
    const make = displayMake(a.make);
    const name = a.name.trim().replace(/\s+/g, ' ');
    // Schlüssel ohne Groß-/Kleinschreibung: „Astra Electric“ und „Astra electric“ sind derselbe Typ
    const id = slug(`${make} ${name} ${maxKw} ${rated.kw}`);
    let t = groups.get(id);
    if (!t) {
      t = {
        id,
        make,
        name,
        maxPowerKw: maxKw,
        ratedPowerKw: rated.kw,
        ratedSummed: rated.summed,
        massEuKg: [mMin, mMax],
        consumptionWltp: null,
        approvals: [],
      };
      groups.set(id, t);
    }
    t.massEuKg = [Math.min(t.massEuKg[0], mMin), Math.max(t.massEuKg[1], mMax)];
    t.approvals.push(a.tg.trim());
    for (const c of consumptionByTg.get(a.tg.trim()) ?? [])
      t.consumptionWltp = t.consumptionWltp ? [Math.min(t.consumptionWltp[0], c), Math.max(t.consumptionWltp[1], c)] : [c, c];
  }
  return [...groups.values()].sort((a, b) => a.make.localeCompare(b.make, 'de') || a.name.localeCompare(b.name, 'de') || a.maxPowerKw - b.maxPowerKw);
}

/** Plausibilitätsprüfung vor dem Schreiben; Fehler = alte Daten behalten. */
export function checkEvTypes(types: EvType[], minCount = 150): string[] {
  const errors: string[] = [];
  if (types.length < minCount) errors.push(`nur ${types.length} Typen (erwartet ≥ ${minCount}) – Format geändert?`);
  const ids = new Set<string>();
  for (const t of types) {
    if (ids.has(t.id)) errors.push(`${t.id}: id doppelt`);
    ids.add(t.id);
    if (!(t.ratedPowerKw >= 5 && t.ratedPowerKw <= t.maxPowerKw)) errors.push(`${t.id}: 30-min-Leistung ${t.ratedPowerKw} kW unplausibel`);
    if (!(t.massEuKg[0] >= 500 && t.massEuKg[1] <= 4000)) errors.push(`${t.id}: Masse ${t.massEuKg.join('–')} kg unplausibel`);
  }
  const withConsumption = types.filter((t) => t.consumptionWltp).length;
  if (withConsumption < types.length * 0.8) errors.push(`nur ${withConsumption}/${types.length} Typen mit WLTP-Verbrauch`);
  return errors;
}
