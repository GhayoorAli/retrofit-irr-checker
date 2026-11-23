/**
 * A neutral description of a workbook. The same spec is written to .xlsx with
 * ExcelJS and evaluated with HyperFormula, so the file a user opens in Excel
 * and the sheet we reconcile against contain identical formulas.
 */

export interface FormulaCell {
  /** Formula without the leading "=". */
  formula: string;
}

export type CellSpec = number | string | FormulaCell | null;

export type NumberFormat = "integer" | "money" | "decimal" | "percent" | "text";

export interface SheetSpec {
  name: string;
  rows: CellSpec[][];
  columnWidths?: number[];
  /** Number format per row index (0-based), applied to value columns. */
  rowFormats?: Record<number, NumberFormat>;
  /** First column that holds values (0-based); earlier columns are labels. */
  firstValueColumn?: number;
  /** Rows (0-based) rendered bold, e.g. headers and section titles. */
  boldRows?: number[];
}

export interface NamedRange {
  name: string;
  /** Absolute reference, e.g. "Inputs!$C$5". */
  ref: string;
}

export interface WorkbookSpec {
  sheets: SheetSpec[];
  names: NamedRange[];
}

export function isFormula(cell: CellSpec): cell is FormulaCell {
  return typeof cell === "object" && cell !== null;
}

/** 0-based column index to spreadsheet letters: 0 → A, 26 → AA. */
export function columnLetter(index: number): string {
  let letters = "";
  let n = index + 1;
  while (n > 0) {
    const remainder = (n - 1) % 26;
    letters = String.fromCharCode(65 + remainder) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/** 0-based (row, column) to an A1 reference. */
export function cellAddress(row: number, column: number): string {
  return `${columnLetter(column)}${row + 1}`;
}

export function absoluteAddress(sheet: string, row: number, column: number): string {
  return `${sheet}!$${columnLetter(column)}$${row + 1}`;
}
