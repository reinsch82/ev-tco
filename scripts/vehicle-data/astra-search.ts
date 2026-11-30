/**
 * Typengenehmigungen im ASTRA-Datensatz (Schweiz) durchsuchen: Spitzen- und
 * 30-Minuten-Leistung, Masse in fahrbereitem Zustand, Treibstoff.
 *
 *   npm run vehicle:astra -- <Marke> <Modell-Regex>     z. B.  -- BMW "^iX1"
 *   npm run vehicle:astra -- --refresh BMW "^i5"        Datei neu laden (~350 MB, wöchentlich aktualisiert)
 *
 * Quelle: https://opendata.astra.admin.ch/ivzod/4000-Typengenehmigungen_TAS/4300-Datensaetze/
 * Die Werte stammen aus Schweizer Typengenehmigungen, meist übernommen aus der EU-Genehmigung.
 */
import { createWriteStream, existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseCsv, parseRatedPower } from './astra';
import { args, OUT_DIR } from './browser';

const URL_TAS = 'https://opendata.astra.admin.ch/ivzod/4000-Typengenehmigungen_TAS/4300-Datensaetze/TAS_Automobil.csv';
const FILE = join(OUT_DIR, 'TAS_Automobil.csv');
const FUEL: Record<string, string> = { B: 'Benzin', D: 'Diesel', E: 'Elektro' };

const { positional, flags } = args();
const [make, model] = positional;
if (!make || !model) throw new Error('Aufruf: npm run vehicle:astra -- [--refresh] <Marke> <Modell-Regex>');

if (flags.has('refresh') || !existsSync(FILE)) {
  console.error(`lade ${URL_TAS} …`);
  const res = await fetch(URL_TAS);
  if (!res.ok || !res.body) throw new Error(`${res.status} für ${URL_TAS}`);
  await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), createWriteStream(FILE));
}
console.error(`${FILE}, Stand ${statSync(FILE).mtime.toISOString().slice(0, 10)}`);

const rows = parseCsv(readFileSync(FILE, 'utf8').replace(/^﻿/, ''));
const header = rows.next().value as string[];
const col = (name: string) => {
  const i = header.indexOf(name);
  if (i < 0) throw new Error(`Spalte ${name} fehlt – Format geändert?`);
  return i;
};
const c = {
  tg: col('chTypeApprovalNumber'),
  make: col('makeName'),
  name: col('commercialName'),
  fuel: col('chFuelType'),
  kw: col('maximumNetPower'),
  massMin: col('chMassOfTheVehicleInRunningOrderMinimum'),
  massMax: col('chMassOfTheVehicleInRunningOrderMaximum'),
  remarks: col('chRemarks'),
};
const re = new RegExp(model, 'i');
const seen = new Set<string>();
console.log(['TG-Nr', 'Marke', 'Handelsname', 'Treibstoff', 'kW max', 'kW 30 min', 'Masse fahrbereit (kg)'].join('\t'));
for (const r of rows) {
  if (!r[c.make]?.toUpperCase().includes(make.toUpperCase()) || !re.test(r[c.name] ?? '')) continue;
  const rated = r[c.fuel] === 'E' ? parseRatedPower(r[c.remarks] ?? '') : null;
  const ratedText = rated ? (rated.kw === null ? `? (${rated.text || 'keine Angabe'})` : `${rated.kw}${rated.summed ? ' (Summe, prüfen)' : ''}`) : '';
  const line = [r[c.tg], r[c.make], r[c.name], FUEL[r[c.fuel]!] ?? r[c.fuel], r[c.kw], ratedText, `${r[c.massMin]}–${r[c.massMax]}`].join('\t');
  // gleiche Werte unter mehreren TG-Nummern nur einmal zeigen
  const key = line.slice(line.indexOf('\t'));
  if (!seen.has(key)) console.log(line);
  seen.add(key);
}
