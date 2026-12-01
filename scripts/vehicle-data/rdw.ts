/**
 * E-Pkw-Typen aus den niederländischen Zulassungsdaten (RDW Open Data, CC0).
 *
 * Zwei Datensätze, verknüpft über das Kennzeichen:
 *  - Gekentekende_voertuigen (m9d7-ebf2): Marke, Handelsname, EU-Typgenehmigung/Variante/Version,
 *    Masse fahrbereit (inkl. 75 kg Fahrer, entspricht der EU-Masse), Datum der Erstzulassung.
 *    Abgefragt gruppiert je Ausführung, mit einem Beispielkennzeichen.
 *  - Gekentekende_voertuigen_brandstof (8ys7-d773): Kraftstoff, Nenndauerleistung (30 min),
 *    Spitzenleistung, WLTP-Verbrauch – für die Beispielkennzeichen.
 *
 * Reine Logik, Netzwerk in scripts/update-ev-types.ts.
 */
import type { EvType } from '../../src/model/vehicles';
import { displayMake } from './astra';

/** Zeile der gruppierten Abfrage (Spaltennamen wie im $select von update-ev-types.ts) */
export interface RdwGroup {
  merk: string;
  handelsbenaming?: string;
  typegoedkeuringsnummer?: string;
  /** Masse fahrbereit, kleinster/größter Wert der Ausführung */
  mmin?: string;
  mmax?: string;
  /** Beispielkennzeichen */
  k: string;
  /** erste/letzte Erstzulassung JJJJMMTT */
  d0: string;
  d1: string;
  /** Anzahl Fahrzeuge */
  n: string;
}

export interface RdwFuel {
  kenteken: string;
  brandstof_omschrijving?: string;
  nominaal_continu_maximumvermogen?: string;
  netto_max_vermogen_elektrisch?: string;
  elektrisch_verbruik_enkel_elektrisch_wltp?: string;
}

/** Ausführungen mit weniger Fahrzeugen sind meist Einzelimporte oder Erfassungsfehler. */
export const MIN_REGISTRATIONS = 3;

/** Erstzulassungen ab diesem Tag (wie bisher bei ASTRA: nur aktuelle Typen) */
export const MIN_FIRST_REGISTRATION = '20210101';

/** RDW-Schreibweisen derselben Marke */
const MAKE_ALIASES: Record<string, string> = {
  VW: 'VOLKSWAGEN',
  'BMW I': 'BMW',
  'DS AUTOMOBILES': 'DS',
  'LUCID MOTORS': 'LUCID',
  'TESLA MOTORS': 'TESLA',
  'ROLLS ROYCE': 'ROLLS-ROYCE',
  'LYNK&CO': 'LYNK & CO',
};

export function rdwMake(merk: string): string {
  const m = merk.trim().replace(/\s+/g, ' ').toUpperCase();
  const d = displayMake(MAKE_ALIASES[m] ?? m);
  return d === 'KIA' ? 'Kia' : d;
}

/** Marke am Anfang des Handelsnamens weglassen („BYD Dolphin Surf“ → „Dolphin Surf“), außer der Rest ist nur eine Zahl („Polestar 3“). */
export function stripMake(name: string, make: string): string {
  const rest = name.slice(make.length).trim();
  return name.toLowerCase().startsWith(`${make.toLowerCase()} `) && /^[A-Za-z]/.test(rest) ? rest : name;
}

/** Bekannte Schreibweisen, die die Großbuchstaben der RDW nicht hergeben */
const WORD_CASE: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^I(X\d*|\d)$/, (m) => `i${m[1]}`],
  [/^([EXS])DRIVE(\d*)$/, (m) => `${m[1]!.toLowerCase()}Drive${m[2]}`],
];

/**
 * Handelsname lesbar machen: „KONA, KAUAI“ → „Kona“, „IX1 EDRIVE20“ → „iX1 eDrive20“,
 * „Q4 E-TRON“ → „Q4 e-tron“. Gemischte Schreibweise der RDW bleibt unverändert.
 */
export function rdwName(raw: string): string {
  const first = raw
    .split(',')[0]!
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\bE-TRON\b/g, 'e-tron');
  return first
    .split(/([\s-])/)
    .map((w) => {
      if (w !== w.toUpperCase()) return w;
      for (const [re, fn] of WORD_CASE) {
        const m = w.match(re);
        if (m) return fn(m);
      }
      return /^[A-Z]{4,}$/.test(w) ? w[0] + w.slice(1).toLowerCase() : w;
    })
    .join('');
}

const num = (s: string | undefined) => (s === undefined || s.trim() === '' ? NaN : Number(s));
const month = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}`;

const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Reines E-Auto: genau ein Kraftstoffeintrag, und der ist Strom (schließt Plug-in-Hybride und Wasserstoff aus). */
function bevFuel(rows: RdwFuel[] | undefined): RdwFuel | null {
  return rows?.length === 1 && rows[0]!.brandstof_omschrijving === 'Elektriciteit' ? rows[0]! : null;
}

/**
 * Ausführungen zu Typen zusammenfassen: gleiche Marke, Handelsname, Spitzen- und 30-Minuten-Leistung
 * = ein Typ; Masse und Verbrauch als Spanne, Zulassungszeitraum und Anzahl summiert.
 */
export function buildEvTypesRdw(groups: Iterable<RdwGroup>, fuelByPlate: Map<string, RdwFuel[]>, minRegistrations = MIN_REGISTRATIONS): EvType[] {
  const types = new Map<string, EvType>();
  // Anzahl Fahrzeuge je Typ, nur für den Filter
  const counts = new Map<string, number>();
  for (const g of groups) {
    const f = bevFuel(fuelByPlate.get(g.k));
    if (!f || !g.handelsbenaming?.trim()) continue;
    const rated = num(f.nominaal_continu_maximumvermogen);
    const maxKw = num(f.netto_max_vermogen_elektrisch);
    const mMin = num(g.mmin);
    const mMax = Number.isFinite(num(g.mmax)) ? num(g.mmax) : mMin;
    if (!(rated > 0) || !(maxKw > 0) || rated > maxKw || !(mMin > 0)) continue;
    const make = rdwMake(g.merk);
    const name = stripMake(rdwName(g.handelsbenaming), make);
    const id = slug(`${make} ${name} ${maxKw} ${rated}`);
    let t = types.get(id);
    if (!t) {
      t = {
        id,
        make,
        name,
        maxPowerKw: maxKw,
        ratedPowerKw: rated,
        ratedSummed: false,
        massEuKg: [mMin, mMax],
        consumptionWltp: null,
        approvals: [],
        registered: [month(g.d0), month(g.d1)],
      };
      types.set(id, t);
    }
    t.massEuKg = [Math.min(t.massEuKg[0], mMin), Math.max(t.massEuKg[1], mMax)];
    counts.set(id, (counts.get(id) ?? 0) + (Number(g.n) || 0));
    t.registered = [month(g.d0) < t.registered![0] ? month(g.d0) : t.registered![0], month(g.d1) > t.registered![1] ? month(g.d1) : t.registered![1]];
    // Genehmigungsnummer ohne Nachtragsnummer: e4*2018/858*00168*02 → e4*2018/858*00168
    const tg = g.typegoedkeuringsnummer?.trim().replace(/\*\d+$/, '');
    if (tg && !t.approvals.includes(tg)) t.approvals.push(tg);
    // WLTP in Wh/km → kWh/100 km
    const c = num(f.elektrisch_verbruik_enkel_elektrisch_wltp) / 10;
    if (c >= 10 && c <= 40) {
      const r = Math.round(c * 10) / 10;
      t.consumptionWltp = t.consumptionWltp ? [Math.min(t.consumptionWltp[0], r), Math.max(t.consumptionWltp[1], r)] : [r, r];
    }
  }
  return [...types.values()]
    .filter((t) => counts.get(t.id)! >= minRegistrations)
    .sort((a, b) => a.make.localeCompare(b.make, 'de') || a.name.localeCompare(b.name, 'de') || a.maxPowerKw - b.maxPowerKw || a.ratedPowerKw - b.ratedPowerKw);
}
