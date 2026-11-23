import ExcelJS from "exceljs";
import type { ScenarioInput } from "@/domain/inputs";
import { evaluateWorkbook, type EvaluatedValue } from "./evaluate";
import { buildReferenceWorkbook } from "./referenceModel";
import { isFormula, type NumberFormat, type WorkbookSpec } from "./workbookSpec";

const NUMBER_FORMATS: Record<NumberFormat, string> = {
  integer: "#,##0",
  money: "#,##0.00 [$€-de-DE]",
  decimal: "#,##0.000",
  percent: "0.00%",
  text: "@",
};

function cachedResult(value: EvaluatedValue): ExcelJS.CellFormulaValue["result"] {
  if (value === null) return undefined;
  return value;
}

export interface XlsxOptions {
  /**
   * Store HyperFormula's results next to each formula (default). Viewers that do
   * not recalculate (previews, mail clients) then still show numbers. Turn it off
   * to hand a spreadsheet application formulas only, e.g. for verification.
   */
  cacheResults?: boolean;
}

/** Writes the reference model as a real .xlsx with live formulas. Excel recalculates on open. */
export async function workbookToXlsx(spec: WorkbookSpec, { cacheResults = true }: XlsxOptions = {}): Promise<Buffer> {
  const evaluated = cacheResults ? evaluateWorkbook(spec) : null;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Retrofit IRR Checker";
  workbook.calcProperties.fullCalcOnLoad = true;

  for (const sheet of spec.sheets) {
    const worksheet = workbook.addWorksheet(sheet.name, { views: [{ state: "frozen", xSplit: sheet.firstValueColumn ?? 0, ySplit: 1 }] });
    const values = evaluated?.sheetValues(sheet.name) ?? [];
    const bold = new Set(sheet.boldRows ?? []);

    sheet.rows.forEach((row, rowIndex) => {
      const format = sheet.rowFormats?.[rowIndex];
      row.forEach((cell, columnIndex) => {
        if (cell === null) return;
        const target = worksheet.getCell(rowIndex + 1, columnIndex + 1);
        if (isFormula(cell)) {
          target.value = { formula: cell.formula };
          // Set the cached result on the cell model, not through `value`: ExcelJS copies
          // formula values with `if (value)`, which silently drops results of 0, "" and false.
          const result = cacheResults ? cachedResult(values[rowIndex]?.[columnIndex] ?? null) : undefined;
          if (result !== undefined) target.model.result = result;
        } else {
          target.value = cell;
        }
        if (format && columnIndex >= (sheet.firstValueColumn ?? 0)) target.numFmt = NUMBER_FORMATS[format];
        if (bold.has(rowIndex)) target.font = { bold: true };
      });
    });

    sheet.columnWidths?.forEach((width, index) => {
      worksheet.getColumn(index + 1).width = width;
    });
  }

  for (const { name, ref } of spec.names) workbook.definedNames.add(ref, name);

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function scenarioToXlsx(input: ScenarioInput, options?: XlsxOptions): Promise<Buffer> {
  return workbookToXlsx(buildReferenceWorkbook(input).spec, options);
}
