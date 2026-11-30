/**
 * Eine PDF-Seite als PNG rendern (pdf.js in headless Chrome), um Tabellen mit
 * Symbolschrift oder unklarer Spaltenzuordnung als Bild zu lesen.
 *
 *   npm run vehicle:render -- .vehicle-data/BMW_i4.pdf 5 [bild.png] [--scale 2]
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { args, launchChrome, OUT_DIR } from './browser';

const { positional, flags } = args();
const [file, pageArg, outArg] = positional;
const pageNo = Number(pageArg);
if (!file || !(pageNo >= 1)) throw new Error('Aufruf: npm run vehicle:render -- <datei.pdf> <seite> [bild.png] [--scale 2]');
const scale = Number(flags.get('scale') ?? 2);
const out = outArg ?? join(OUT_DIR, `${basename(file, '.pdf')}-s${pageNo}.png`);
const pdfjsBuild = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/build/pdf.mjs'));

const browser = await launchChrome();
try {
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 1200 } })).newPage();
  // Alles über eine Fantasie-Origin ausliefern, damit pdf.js Worker und PDF laden darf
  await page.route('http://local/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<canvas id="c"></canvas>' });
    if (path === '/doc.pdf') return route.fulfill({ contentType: 'application/pdf', body: readFileSync(file) });
    return route.fulfill({ contentType: 'text/javascript', body: readFileSync(join(pdfjsBuild, basename(path))) });
  });
  await page.goto('http://local/');
  await page.evaluate(
    async ([n, s]) => {
      // läuft im Browser; Typen aus dem Paket, Modul über die Route oben
      const url = 'http://local/pdf.mjs';
      const pdfjs = (await import(/* @vite-ignore */ url)) as typeof import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = 'http://local/pdf.worker.mjs';
      const doc = await pdfjs.getDocument('http://local/doc.pdf').promise;
      const p = await doc.getPage(n);
      const viewport = p.getViewport({ scale: s });
      const canvas = document.getElementById('c') as HTMLCanvasElement;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await p.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise;
    },
    [pageNo, scale] as const,
  );
  await page.locator('#c').screenshot({ path: out });
  console.log(out);
} finally {
  await browser.close();
}
