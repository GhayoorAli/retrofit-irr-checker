import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildScenarioInput } from "@/domain/inputs";
import { runModel } from "@/domain/model";
import { scenarioToXlsx } from "./exportXlsx";
import { buildReferenceWorkbook, SHEETS } from "./referenceModel";

describe("scenarioToXlsx", () => {
  const input = buildScenarioInput();

  async function load() {
    const workbook = new ExcelJS.Workbook();
    // ExcelJS accepts Node buffers; the cast bridges its older Buffer typing.
    await workbook.xlsx.load((await scenarioToXlsx(input)) as unknown as ExcelJS.Buffer);
    return workbook;
  }

  it("writes the four model sheets", async () => {
    const workbook = await load();
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([SHEETS.summary, SHEETS.inputs, SHEETS.capex, SHEETS.model]);
  });

  it("defines a named range for every input", async () => {
    const workbook = await load();
    const names = workbook.definedNames.model.map((entry: { name: string }) => entry.name);
    expect(names).toContain("in_pvKwp");
    expect(names).toContain("cx_netCapex");
  });

  it("keeps live formulas with cached results that match the engine", async () => {
    const workbook = await load();
    const { layout } = buildReferenceWorkbook(input);
    const row = layout.lineItemRows.heatPriceIndexed + 1;
    const column = layout.yearZeroColumn + 1 + 1;

    const cell = workbook.getWorksheet(SHEETS.model)!.getCell(row, column);
    const value = cell.value as ExcelJS.CellFormulaValue;

    expect(value.formula).toBe("in_heatPrice*(1+in_inflationRate)^E3");
    expect(value.result).toBeCloseTo(runModel(input).years[0].heatPriceIndexed, 9);
  });
});
