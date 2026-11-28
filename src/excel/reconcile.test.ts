import { describe, expect, it } from "vitest";
import { buildScenarioInput } from "@/domain/inputs";
import { runModel } from "@/domain/model";
import { RECONCILIATION_SCENARIOS } from "@/scenarios/reconciliationSet";
import { randomScenarioInputs } from "@/testing/randomInputs";
import { evaluateWorkbook } from "./evaluate";
import { CENT_TOLERANCE, compareWithWorkbook, reconcileScenario } from "./reconcile";
import { buildReferenceWorkbook, SHEETS } from "./referenceModel";

describe("reconciliation set", () => {
  it("contains 25 scenarios with unique ids", () => {
    expect(RECONCILIATION_SCENARIOS).toHaveLength(25);
    expect(new Set(RECONCILIATION_SCENARIOS.map((s) => s.id)).size).toBe(25);
  });

  it("covers both business models", () => {
    const models = new Set(RECONCILIATION_SCENARIOS.map((s) => s.input.model));
    expect(models).toEqual(new Set(["contracting", "ownerFinancing"]));
  });
});

describe("engine vs Excel reference model", () => {
  it.each(RECONCILIATION_SCENARIOS.map((s) => [s.id, s] as const))("%s agrees to the cent", (_id, scenario) => {
    const report = reconcileScenario(scenario.input);
    expect(report.formulaErrors).toEqual([]);
    expect(report.discrepancies).toEqual([]);
    expect(report.maxAbsDifference).toBeLessThan(CENT_TOLERANCE);
    expect(report.ok).toBe(true);
  });
});

describe("compareWithWorkbook", () => {
  const input = buildScenarioInput();
  const { spec, layout } = buildReferenceWorkbook(input);
  const workbook = evaluateWorkbook(spec);

  it("reports a value that is off by more than a cent", () => {
    const result = runModel(input);
    result.years[4].heatRevenue += 0.01;

    const report = compareWithWorkbook(result, workbook, layout);

    expect(report.ok).toBe(false);
    expect(report.discrepancies).toHaveLength(1);
    expect(report.discrepancies[0]).toMatchObject({ item: "heatRevenue", year: 5 });
    expect(report.discrepancies[0].difference).toBeCloseTo(0.01, 6);
    expect(report.discrepancies[0].cell).toMatch(/^Model!I\d+$/);
  });

  it("tolerates differences below half a cent", () => {
    const result = runModel(input);
    result.years[0].tenantRevenue += 0.004;
    expect(compareWithWorkbook(result, workbook, layout).ok).toBe(true);
  });

  it("reports a value that exists on one side only", () => {
    const result = runModel(input);
    result.metrics.projectIrr = null;

    const report = compareWithWorkbook(result, workbook, layout);

    expect(report.discrepancies).toEqual([
      expect.objectContaining({ item: "metrics.projectIrr", engine: null, difference: null }),
    ]);
  });

  it("reports formula errors in the workbook", () => {
    const broken = buildReferenceWorkbook(input);
    const capexSheet = broken.spec.sheets.find((sheet) => sheet.name === SHEETS.capex)!;
    capexSheet.rows[1][2] = { formula: "in_doesNotExist*2" };

    const report = compareWithWorkbook(runModel(input), evaluateWorkbook(broken.spec), broken.layout);

    expect(report.ok).toBe(false);
    expect(report.formulaErrors.join()).toContain("Capex!C2");
  });
});

describe("reconciliation over random valid inputs", () => {
  // Beyond the 25 named scenarios: the engine and the workbook must agree wherever the inputs land.
  it("matches Excel to the cent for 60 seeded random scenarios", () => {
    const failures = randomScenarioInputs(60, 844).flatMap((input, index) => {
      const report = reconcileScenario(input);
      return report.ok ? [] : [{ index, first: report.discrepancies[0] ?? report.formulaErrors[0] }];
    });
    expect(failures).toEqual([]);
  });
});
