import ExcelJS from "exceljs";
import type { EvaluatedValue, EvaluatedWorkbook } from "./evaluate";

function isErrorValue(value: unknown): value is { error: string } {
  return typeof value === "object" && value !== null && "error" in value;
}

function toEvaluated(value: unknown): EvaluatedValue | { error: string } {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") return value;
  if (isErrorValue(value)) return value;
  return null;
}

/**
 * Reads the values a spreadsheet application stored in an .xlsx (the cached
 * result of every formula) and exposes them like an evaluated workbook, so the
 * same cell-by-cell comparison works for HyperFormula, LibreOffice or Excel.
 *
 * A formula without a stored result reads as empty. ExcelJS cannot tell an
 * empty-string result (e.g. DSCR after the loan) from a missing one, so a
 * workbook that was never calculated shows up in the comparison instead: every
 * compared cell must hold a number.
 */
export async function readXlsxValues(buffer: ArrayBuffer | Buffer): Promise<EvaluatedWorkbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as ExcelJS.Buffer);

  const values = new Map<string, EvaluatedValue[][]>();
  const errors: EvaluatedWorkbook["errors"] = [];

  workbook.eachSheet((worksheet) => {
    const grid: EvaluatedValue[][] = [];
    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      row.eachCell({ includeEmpty: false }, (cell, columnNumber) => {
        const rowIndex = rowNumber - 1;
        const column = columnNumber - 1;
        const isFormulaCell = cell.type === ExcelJS.ValueType.Formula;
        // Read formula results via `cell.result`: `cell.value.result` loses results of 0, "" and false
        // because ExcelJS copies formula values with `if (value)`.
        const value = toEvaluated(isFormulaCell ? cell.result : cell.value);

        if (isErrorValue(value)) {
          errors.push({ sheet: worksheet.name, row: rowIndex, column, error: value.error });
          return;
        }
        (grid[rowIndex] ??= [])[column] = value;
      });
    });
    values.set(worksheet.name, grid);
  });

  return {
    value: (sheet, row, column) => values.get(sheet)?.[row]?.[column] ?? null,
    sheetValues: (sheet) => values.get(sheet) ?? [],
    errors,
  };
}
