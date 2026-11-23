import { DetailedCellError, HyperFormula } from "hyperformula";
import { isFormula, type CellSpec, type WorkbookSpec } from "./workbookSpec";

export type EvaluatedValue = number | string | boolean | null;

export interface EvaluatedWorkbook {
  /** Value of a cell by sheet name and 0-based coordinates. Errors become null. */
  value(sheet: string, row: number, column: number): EvaluatedValue;
  /** Every computed value, ready to cache in an exported .xlsx. */
  sheetValues(sheet: string): EvaluatedValue[][];
  /** Formula errors such as #NAME? or #DIV/0!, with their location. */
  errors: { sheet: string; row: number; column: number; error: string }[];
}

function toRawContent(cell: CellSpec): string | number | null {
  if (isFormula(cell)) return `=${cell.formula}`;
  return cell;
}

/**
 * Evaluates a workbook spec with HyperFormula, an independent spreadsheet engine
 * that implements Excel's function semantics (IRR, NPV, PMT, ...).
 */
export function evaluateWorkbook(spec: WorkbookSpec): EvaluatedWorkbook {
  const hf = HyperFormula.buildEmpty({
    licenseKey: "gpl-v3",
    // Return raw IEEE doubles, the same as Excel stores, without display rounding.
    smartRounding: false,
  });

  try {
    hf.batch(() => {
      for (const sheet of spec.sheets) hf.addSheet(sheet.name);
      for (const { name, ref } of spec.names) hf.addNamedExpression(name, `=${ref}`);
      for (const sheet of spec.sheets) {
        hf.setSheetContent(hf.getSheetId(sheet.name)!, sheet.rows.map((row) => row.map(toRawContent)));
      }
    });

    const values = new Map<string, EvaluatedValue[][]>();
    const errors: EvaluatedWorkbook["errors"] = [];

    for (const sheet of spec.sheets) {
      const sheetId = hf.getSheetId(sheet.name)!;
      const grid = sheet.rows.map((row, rowIndex) =>
        row.map((_, column) => {
          const value = hf.getCellValue({ sheet: sheetId, row: rowIndex, col: column });
          if (value instanceof DetailedCellError) {
            // IRR without a solution is expected (IFERROR handles it); anything else is a bug.
            errors.push({ sheet: sheet.name, row: rowIndex, column, error: `${value.value} ${value.message}`.trim() });
            return null;
          }
          return value;
        }),
      );
      values.set(sheet.name, grid);
    }

    return {
      value: (sheet, row, column) => values.get(sheet)?.[row]?.[column] ?? null,
      sheetValues: (sheet) => values.get(sheet) ?? [],
      errors,
    };
  } finally {
    hf.destroy();
  }
}
