import { describe, expect, it } from "vitest";
import { buildScenarioInput } from "@/domain/inputs";
import { runModel } from "@/domain/model";
import { scenarioToXlsx } from "./exportXlsx";
import { readXlsxValues } from "./readXlsx";
import { compareWithWorkbook } from "./reconcile";
import { buildReferenceWorkbook, SHEETS } from "./referenceModel";

describe("readXlsxValues", () => {
  it("round-trips every cached value, including zeros and empty DSCR cells", async () => {
    const input = buildScenarioInput();
    const workbook = await readXlsxValues(await scenarioToXlsx(input));
    const report = compareWithWorkbook(runModel(input), workbook, buildReferenceWorkbook(input).layout);

    expect(report.formulaErrors).toEqual([]);
    expect(report.discrepancies).toEqual([]);
  });

  it("keeps a cached result of exactly 0", async () => {
    const input = buildScenarioInput();
    const { layout } = buildReferenceWorkbook(input);
    const workbook = await readXlsxValues(await scenarioToXlsx(input));
    // Transfer revenue is 0 in every year but the last.
    expect(workbook.value(SHEETS.model, layout.lineItemRows.transferRevenue, layout.yearZeroColumn + 1)).toBe(0);
  });

  it("fails the comparison for a workbook that was never calculated", async () => {
    const input = buildScenarioInput();
    const workbook = await readXlsxValues(await scenarioToXlsx(input, { cacheResults: false }));
    const report = compareWithWorkbook(runModel(input), workbook, buildReferenceWorkbook(input).layout);

    expect(report.ok).toBe(false);
    expect(report.discrepancies.length).toBeGreaterThan(800);
  });
});
