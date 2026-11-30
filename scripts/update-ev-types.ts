/**
 * Erzeugt public/data/ev-types.json aus den Schweizer Typengenehmigungen (ASTRA, Open Data):
 * 30-Minuten-Leistung, Masse und WLTP-Verbrauch aller E-Pkw, ohne Preise.
 *
 * Aufruf: npm run data:ev              (lädt ~450 MB von opendata.astra.admin.ch)
 *         npm run data:ev -- --local   (nimmt .vehicle-data/TAS_Automobil.csv und TAS_Emission.csv)
 */
import { readFile, writeFile } from 'node:fs/promises';
import type { EvTypeData } from '../src/model/vehicles';
import { type AstraAuto, buildEvTypes, checkEvTypes, consumptionKwh100, parseCsv } from './vehicle-data/astra';

const BASE = 'https://opendata.astra.admin.ch/ivzod/4000-Typengenehmigungen_TAS/4300-Datensaetze';
const OUT = 'public/data/ev-types.json';

async function load(file: string): Promise<string> {
  if (process.argv.includes('--local')) return readFile(`.vehicle-data/${file}`, 'utf8');
  const res = await fetch(`${BASE}/${file}`, { signal: AbortSignal.timeout(600_000) });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} für ${file}`);
  return res.text();
}

/** CSV-Zeilen als Objekte mit Spaltennamen; prüft, dass alle benötigten Spalten da sind. */
function* records(text: string, needed: string[]): Generator<Record<string, string>> {
  const rows = parseCsv(text.replace(/^﻿/, ''));
  const header = rows.next().value as string[];
  const missing = needed.filter((n) => !header.includes(n));
  if (missing.length) throw new Error(`Spalten fehlen: ${missing.join(', ')} – Format geändert?`);
  const idx = needed.map((n) => [n, header.indexOf(n)] as const);
  for (const r of rows) yield Object.fromEntries(idx.map(([n, i]) => [n, r[i] ?? '']));
}

async function main() {
  const consumption = new Map<string, number[]>();
  for (const r of records(await load('TAS_Emission.csv'), ['chTypeApprovalNumber', 'electricEnergyConsumptionWltp'])) {
    const c = consumptionKwh100(r.electricEnergyConsumptionWltp!);
    if (c !== null) consumption.set(r.chTypeApprovalNumber!.trim(), [...(consumption.get(r.chTypeApprovalNumber!.trim()) ?? []), c]);
  }

  const cols = {
    tg: 'chTypeApprovalNumber',
    make: 'makeName',
    name: 'commercialName',
    category: 'vehicleCategoryCode',
    fuel: 'chFuelType',
    maxPowerKw: 'maximumNetPower',
    massMin: 'chMassOfTheVehicleInRunningOrderMinimum',
    massMax: 'chMassOfTheVehicleInRunningOrderMaximum',
    remarks: 'chRemarks',
    dateOfApproval: 'dateOfApproval',
    cancelationDate: 'cancelationDate',
  } satisfies Record<keyof AstraAuto, string>;
  const text = await load('TAS_Automobil.csv');
  const types = buildEvTypes(
    (function* () {
      for (const r of records(text, Object.values(cols)))
        yield Object.fromEntries(Object.entries(cols).map(([k, c]) => [k, r[c]!])) as unknown as AstraAuto;
    })(),
    consumption,
  );

  const errors = checkEvTypes(types);
  if (errors.length) throw new Error(`Unplausibel, ${OUT} bleibt unverändert:\n${errors.slice(0, 20).join('\n')}`);

  const data: EvTypeData = {
    updatedAt: new Date().toISOString(),
    source: { title: 'ASTRA Typengenehmigungen (TAS, Open Data)', url: `${BASE}/` },
    note: 'Technische Daten aus Schweizer Typengenehmigungen (meist aus der EU-Genehmigung übernommen). Keine Preise. Ganz neue Modelle fehlen teilweise.',
    types,
  };
  // ein Typ pro Zeile – kleine, lesbare Diffs in der Historie
  const { types: _, ...head } = data;
  const json = JSON.stringify(head, null, 2).replace(/\n}$/, `,\n  "types": [\n${types.map((t) => `    ${JSON.stringify(t)}`).join(',\n')}\n  ]\n}\n`);
  await writeFile(OUT, json);
  console.log(`${types.length} E-Auto-Typen, ${types.filter((t) => t.consumptionWltp).length} mit WLTP-Verbrauch, ${types.filter((t) => t.ratedSummed).length} mit summierter 30-min-Leistung`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
