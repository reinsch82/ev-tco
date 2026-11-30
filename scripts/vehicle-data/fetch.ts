/**
 * Preislisten-PDF über headless Chrome laden (für Seiten, die curl blockieren).
 *
 *   npm run vehicle:fetch -- <pdf-url> [datei.pdf]       beliebige URL
 *   npm run vehicle:fetch -- --bmw                       aktuelle BMW-Preislisten auflisten
 *   npm run vehicle:fetch -- --bmw X1 i4 5er_Limousine   BMW_<Name>.pdf herunterladen
 *
 * Vor dem Download wird die Startseite der Domain geladen (Cookies, Bot-Schutz).
 * Dateien landen in .vehicle-data/.
 */
import { writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { BrowserContext } from 'playwright-core';
import { args, launchChrome, OUT_DIR } from './browser';

const BMW_LIST_PAGE = 'https://www.bmw.at/de/topics/details/pricelist-brochure-download.html';

async function download(ctx: BrowserContext, url: string, file: string) {
  const res = await ctx.request.get(url, { timeout: 90_000 });
  const type = res.headers()['content-type'] ?? '';
  if (!res.ok() || !type.includes('pdf')) throw new Error(`${res.status()} ${type} für ${url}`);
  writeFileSync(file, await res.body());
  console.log(`${file}  ←  ${url}`);
}

async function bmwLinks(ctx: BrowserContext): Promise<string[]> {
  const page = await ctx.newPage();
  await page.goto(BMW_LIST_PAGE, { timeout: 45_000 });
  await page.waitForTimeout(3000);
  const hrefs = await page.$$eval('a[href*="pricelists"]', (as) => as.map((a) => (a as HTMLAnchorElement).href));
  return [...new Set(hrefs.filter((h) => /\.pdf/.test(h)))];
}

const { positional, flags } = args();
const browser = await launchChrome();
try {
  const ctx = await browser.newContext();
  if (flags.has('bmw')) {
    const links = await bmwLinks(ctx);
    const wanted = [typeof flags.get('bmw') === 'string' ? (flags.get('bmw') as string) : null, ...positional].filter(Boolean) as string[];
    if (!wanted.length) for (const l of links) console.log(l.split('/pricelists/')[1], '\n  ', l);
    for (const w of wanted) {
      const url = links.find((l) => l.split('/pricelists/')[1]!.startsWith(`BMW_${w}.pdf`));
      if (!url) console.error(`nicht gefunden: BMW_${w} (ohne Name aufrufen für die Liste)`);
      else await download(ctx, url, join(OUT_DIR, `BMW_${w}.pdf`));
    }
  } else {
    const [url, out] = positional;
    if (!url) throw new Error('Aufruf: npm run vehicle:fetch -- <pdf-url> [datei.pdf]  bzw.  -- --bmw [Name …]');
    await (await ctx.newPage()).goto(new URL(url).origin, { timeout: 45_000 }).catch(() => undefined);
    await download(ctx, url, out ?? join(OUT_DIR, basename(new URL(url).pathname).replace(/\.pdf.*$/, '.pdf')));
  }
} finally {
  await browser.close();
}
