/**
 * Reine Logik zum Auswerten von Preislisten-PDFs: pdf.js liefert einzelne
 * Textstücke mit Koordinaten, Tabellen brauchen wir aber zeilenweise.
 */

export interface TextPiece {
  str: string;
  /** Transformationsmatrix von pdf.js: [a, b, c, d, x, y] */
  transform: number[];
}

/**
 * Textstücke nach y-Koordinate zu Zeilen gruppieren (oben zuerst), innerhalb
 * einer Zeile nach x sortieren. `tolerance` fasst leicht versetzte Stücke
 * (hochgestellte Fußnoten, Rundung) zur selben Zeile zusammen.
 */
export function groupRows(pieces: TextPiece[], tolerance = 1): string[] {
  const rows: { y: number; parts: [number, string][] }[] = [];
  for (const p of pieces) {
    const x = p.transform[4] ?? 0;
    const y = p.transform[5] ?? 0;
    let row = rows.find((r) => Math.abs(r.y - y) <= tolerance);
    if (!row) rows.push((row = { y, parts: [] }));
    row.parts.push([x, p.str]);
  }
  return rows
    .sort((a, b) => b.y - a.y)
    .map((r) =>
      r.parts
        .sort((a, b) => a[0] - b[0])
        .map(([, s]) => s)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((line) => line !== '');
}

/** „Preisstand 11/2026“ o. ä. aus dem Text; null, wenn keiner gefunden wird. */
export function findPriceDate(text: string): string | null {
  const m = /(?:Preisstand|Stand|gültig ab|Gültig ab)[:\s]+(\d{1,2})[./](\d{4})/i.exec(text);
  return m ? `${m[2]}-${m[1]!.padStart(2, '0')}` : null;
}
