/**
 * Reine Logik für den ASTRA-Typengenehmigungsdatensatz (Schweiz, TAS_Automobil.csv).
 *
 * Bei E-Autos steht in `maximumNetPower` die Spitzenleistung. Die 30-Minuten-Leistung
 * steht nur als Freitext in `chRemarks` unter Punkt „28)“, in wechselnden Schreibweisen:
 *   „Dreissig-Minuten-Leistung: 68.00 kW“, „… (Systemleistung): 101kW“,
 *   „EASA= 70kW  /  EAWA= 95kW“, „v= 104 kW, h=  67 kW“, „26.3 KW“, „53,0 kW bei 5500/min“
 */

export interface RatedPower {
  /** 30-Minuten-Leistung in kW; bei mehreren Motoren ohne Gesamtangabe die Summe */
  kw: number | null;
  /** true, wenn kw aus mehreren Einzelwerten summiert wurde – bitte prüfen */
  summed: boolean;
  /** Originaltext des Abschnitts, zum Gegenlesen */
  text: string;
}

const KEYWORD = /(drei(?:ss|ß)ig|30)[\s-]*min(?:uten|\.)?[\s-]*leistung/i;
const KW = /(\d+(?:[.,]\d+)?)\s*kW/gi;
/** Ab hier beginnt eine andere Angabe (Spitzenleistung, Spannung …) */
const STOP = /(Elektromotor|Spannung|Leistung\s*:|Leistung Elektromotor|\n\s*\n|\n\d{2}\))/i;

const num = (s: string) => Number(s.replace(',', '.'));

export function parseRatedPower(remarks: string): RatedPower {
  const m = KEYWORD.exec(remarks);
  if (!m) return { kw: null, summed: false, text: '' };
  let rest = remarks.slice(m.index + m[0].length);
  const stop = STOP.exec(rest);
  if (stop) rest = rest.slice(0, stop.index);
  const text = (m[0] + rest).replace(/\s+/g, ' ').trim();
  const values = [...rest.matchAll(KW)].map((x) => num(x[1]!));
  if (values.length === 0) return { kw: null, summed: false, text };
  // „Systemleistung Gesamt“ o. ä. mit genau einem Wert: direkt nehmen
  if (values.length === 1) return { kw: values[0]!, summed: false, text };
  const total = /gesamt|total/i.exec(rest);
  if (total) {
    const after = [...rest.slice(total.index).matchAll(KW)];
    if (after.length) return { kw: num(after[0]![1]!), summed: false, text };
  }
  return { kw: Math.round(values.reduce((a, b) => a + b, 0) * 10) / 10, summed: true, text };
}

/**
 * Minimaler CSV-Parser für ASTRA-Dateien: Trennzeichen „;“, Felder in "…",
 * Zeilenumbrüche innerhalb von Feldern, "" als escaptes Anführungszeichen.
 */
export function* parseCsv(text: string, sep = ';'): Generator<string[]> {
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      yield row;
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    yield row;
  }
}
