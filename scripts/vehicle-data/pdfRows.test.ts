import { describe, expect, it } from 'vitest';
import { findPriceDate, groupRows, type TextPiece } from './pdfRows';

const piece = (str: string, x: number, y: number): TextPiece => ({ str, transform: [1, 0, 0, 1, x, y] });

describe('groupRows', () => {
  it('sortiert Zeilen von oben nach unten und Stücke von links nach rechts', () => {
    const rows = groupRows([piece('46.788,00', 500, 100), piece('iX1 eDrive20', 10, 100), piece('Modell', 10, 200)]);
    expect(rows).toEqual(['Modell', 'iX1 eDrive20 46.788,00']);
  });

  it('fasst leicht versetzte Stücke zusammen, getrennte Zeilen bleiben getrennt', () => {
    const rows = groupRows([piece('ZEV', 10, 100), piece('2)', 30, 100.8), piece('520i', 10, 90)]);
    expect(rows).toEqual(['ZEV 2)', '520i']);
  });

  it('verwirft leere Zeilen und normalisiert Leerraum', () => {
    expect(groupRows([piece('  ', 0, 50), piece('6,4  –', 0, 40), piece(' 6,8', 20, 40)])).toEqual(['6,4 – 6,8']);
  });
});

describe('findPriceDate', () => {
  it('erkennt übliche Formulierungen', () => {
    expect(findPriceDate('… neuen Preisliste gültig. Preisstand 11/2026. Die …')).toBe('2026-11');
    expect(findPriceDate('Gültig ab 6/2025')).toBe('2025-06');
    expect(findPriceDate('nichts')).toBeNull();
  });
});
