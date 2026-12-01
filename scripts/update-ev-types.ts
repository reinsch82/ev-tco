/**
 * Erzeugt public/data/ev-types.json aus den niederländischen Zulassungsdaten (RDW Open Data, CC0):
 * 30-Minuten-Leistung, Masse und WLTP-Verbrauch aller seit 2021 zugelassenen E-Pkw, ohne Preise.
 *
 * Läuft wöchentlich (samstags) und schont die API: eine gruppierte Abfrage über alle Ausführungen,
 * dann die Leistungsdaten je Ausführung für ein Beispielkennzeichen in Blöcken, nacheinander mit Pause –
 * zusammen etwa 30 Anfragen.
 *
 * Aufruf: npm run data:ev              (lädt von opendata.rdw.nl, speichert die Antworten in .vehicle-data/)
 *         npm run data:ev -- --local   (nimmt die gespeicherten Antworten aus .vehicle-data/)
 * Optional RDW_APP_TOKEN (Socrata-App-Token) für ein eigenes Kontingent.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import type { EvTypeData } from '../src/model/vehicles';
import { checkEvTypes } from './vehicle-data/astra';
import { buildEvTypesRdw, MIN_FIRST_REGISTRATION, type RdwFuel, type RdwGroup } from './vehicle-data/rdw';

const API = 'https://opendata.rdw.nl/resource';
const VEHICLES = 'm9d7-ebf2';
const FUEL = '8ys7-d773';
const OUT = 'public/data/ev-types.json';
const CACHE = '.vehicle-data';
const PAGE = 50_000;
const PLATES_PER_REQUEST = 400;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function query<T>(dataset: string, params: Record<string, string>): Promise<T[]> {
  const url = `${API}/${dataset}.json?${new URLSearchParams(params)}`;
  const headers: Record<string, string> = { 'User-Agent': 'ev-tco (https://github.com/reinsch82/ev-tco)' };
  if (process.env.RDW_APP_TOKEN) headers['X-App-Token'] = process.env.RDW_APP_TOKEN;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(180_000) });
      if (res.ok) return (await res.json()) as T[];
      if (attempt >= 3 || (res.status < 500 && res.status !== 429)) throw new Error(`${res.status} ${res.statusText}: ${(await res.text()).slice(0, 300)}`);
    } catch (e) {
      if (attempt >= 3) throw e;
    }
    await sleep(10_000 * attempt);
  }
}

/** Alle Ausführungen von Pkw ohne Hubraum (E-Autos, Wasserstoff), mit Beispielkennzeichen */
async function fetchGroups(): Promise<RdwGroup[]> {
  const cols = 'merk,handelsbenaming,typegoedkeuringsnummer,variant,uitvoering';
  const out: RdwGroup[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await query<RdwGroup>(VEHICLES, {
      $select: `${cols},min(massa_rijklaar) as mmin,max(massa_rijklaar) as mmax,min(kenteken) as k,min(datum_eerste_toelating) as d0,max(datum_eerste_toelating) as d1,count(*) as n`,
      $where: `voertuigsoort='Personenauto' AND europese_voertuigcategorie='M1' AND cilinderinhoud IS NULL AND datum_eerste_toelating>='${MIN_FIRST_REGISTRATION}'`,
      $group: cols,
      $order: cols,
      $limit: String(PAGE),
      $offset: String(offset),
    });
    out.push(...page);
    if (page.length < PAGE) return out;
    await sleep(2000);
  }
}

async function fetchFuel(plates: string[]): Promise<RdwFuel[]> {
  const out: RdwFuel[] = [];
  for (let i = 0; i < plates.length; i += PLATES_PER_REQUEST) {
    const batch = plates.slice(i, i + PLATES_PER_REQUEST);
    out.push(
      ...(await query<RdwFuel>(FUEL, {
        $select:
          'kenteken,brandstof_omschrijving,nominaal_continu_maximumvermogen,netto_max_vermogen_elektrisch,elektrisch_verbruik_enkel_elektrisch_wltp',
        $where: `kenteken in(${batch.map((k) => `'${k.replace(/[^A-Z0-9]/gi, '')}'`).join(',')})`,
        $limit: String(PLATES_PER_REQUEST * 4),
      })),
    );
    await sleep(1000);
  }
  return out;
}

async function cached<T>(file: string, load: () => Promise<T>): Promise<T> {
  const path = `${CACHE}/${file}`;
  if (process.argv.includes('--local')) return JSON.parse(await readFile(path, 'utf8')) as T;
  const data = await load();
  await mkdir(CACHE, { recursive: true });
  await writeFile(path, JSON.stringify(data));
  return data;
}

async function main() {
  const groups = await cached('rdw-groups.json', fetchGroups);
  const plates = [...new Set(groups.map((g) => g.k))].sort();
  const fuel = await cached('rdw-fuel.json', () => fetchFuel(plates));
  const fuelByPlate = new Map<string, RdwFuel[]>();
  for (const f of fuel) fuelByPlate.set(f.kenteken, [...(fuelByPlate.get(f.kenteken) ?? []), f]);

  const types = buildEvTypesRdw(groups, fuelByPlate);
  const errors = checkEvTypes(types, 500);
  if (errors.length) throw new Error(`Unplausibel, ${OUT} bleibt unverändert:\n${errors.slice(0, 20).join('\n')}`);

  const data: EvTypeData = {
    updatedAt: new Date().toISOString(),
    source: { title: 'RDW Open Data (Zulassungen Niederlande)', url: 'https://opendata.rdw.nl/' },
    note: 'Technische Daten der in den Niederlanden zugelassenen E-Pkw seit 2021 laut EU-Typgenehmigung (CC0). Keine Preise.',
    types,
  };
  // ein Typ pro Zeile – kleine, lesbare Diffs in der Historie
  const { types: _, ...head } = data;
  const json = JSON.stringify(head, null, 2).replace(/\n}$/, `,\n  "types": [\n${types.map((t) => `    ${JSON.stringify(t)}`).join(',\n')}\n  ]\n}\n`);
  await writeFile(OUT, json);
  console.log(`${groups.length} Ausführungen → ${types.length} E-Auto-Typen, ${types.filter((t) => t.consumptionWltp).length} mit WLTP-Verbrauch`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
