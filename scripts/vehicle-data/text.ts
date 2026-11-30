/**
 * Text eines PDFs zeilenweise ausgeben (Tabellenzeilen bleiben zusammen).
 *
 *   npm run vehicle:text -- .vehicle-data/BMW_X1.pdf > .vehicle-data/BMW_X1.txt
 *
 * Seiten sind mit „--- Seite n“ markiert. Kommen Zahlen als Sonderzeichen heraus
 * (Symbolschrift, z. B. BMW i4/X5), die Seite mit vehicle:render als Bild ansehen.
 */
import { readFileSync } from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { findPriceDate, groupRows, type TextPiece } from './pdfRows';

const file = process.argv[2];
if (!file) throw new Error('Aufruf: npm run vehicle:text -- <datei.pdf>');

const doc = await getDocument({ data: new Uint8Array(readFileSync(file)), verbosity: 0 }).promise;
const lines: string[] = [];
for (let n = 1; n <= doc.numPages; n++) {
  const content = await (await doc.getPage(n)).getTextContent();
  lines.push(`--- Seite ${n}`, ...groupRows(content.items.filter((i): i is TextPiece & typeof i => 'str' in i)));
}
const text = lines.join('\n');
console.error(`${doc.numPages} Seiten, Preisstand: ${findPriceDate(text) ?? 'nicht gefunden'}`);
console.log(text);
