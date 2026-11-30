/**
 * Gemeinsames für die Fahrzeugdaten-Werkzeuge: installiertes Google Chrome headless
 * starten (kein Browser-Download). Viele Herstellerseiten blockieren curl/fetch,
 * ein echter Chrome kommt durch.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Browser } from 'playwright-core';

/** Ablage für heruntergeladene PDFs und Bilder, in .gitignore */
export const OUT_DIR = '.vehicle-data';

export async function launchChrome(): Promise<Browser> {
  mkdirSync(OUT_DIR, { recursive: true });
  try {
    return await chromium.launch({ channel: 'chrome' });
  } catch (e) {
    throw new Error(`Google Chrome nicht gefunden – bitte installieren. (${(e as Error).message})`);
  }
}

export function args(): { positional: string[]; flags: Map<string, string | true> } {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) positional.push(a);
    else if (argv[i + 1] && !argv[i + 1]!.startsWith('--')) flags.set(a.slice(2), argv[++i]!);
    else flags.set(a.slice(2), true);
  }
  return { positional, flags };
}
