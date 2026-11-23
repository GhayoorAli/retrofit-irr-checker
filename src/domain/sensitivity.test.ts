import { describe, expect, it } from "vitest";
import { buildScenarioInput } from "./inputs";
import { runModel } from "./model";
import { sensitivity } from "./sensitivity";

describe("sensitivity", () => {
  const input = buildScenarioInput();

  it("reports the base metric of the unchanged scenario", () => {
    expect(sensitivity(input).base).toBe(runModel(input).metrics.projectIrr);
  });

  it("moves each input by ±20 % and re-runs the model", () => {
    const row = sensitivity(input, { keys: ["tenantPrice"] }).rows[0];
    expect(row.lowValue).toBeCloseTo(12, 12);
    expect(row.highValue).toBeCloseTo(18, 12);
    expect(row.low).toBe(runModel({ ...input, tenantPrice: 12 }).metrics.projectIrr);
    expect(row.high).toBe(runModel({ ...input, tenantPrice: 18 }).metrics.projectIrr);
  });

  it("raises IRR with higher prices and lowers it with higher costs", () => {
    const { rows } = sensitivity(input, { keys: ["heatPrice", "pvCostPerKwp"] });
    const price = rows.find((r) => r.key === "heatPrice")!;
    const cost = rows.find((r) => r.key === "pvCostPerKwp")!;
    expect(price.high!).toBeGreaterThan(price.low!);
    expect(cost.high!).toBeLessThan(cost.low!);
  });

  it("sorts by swing, largest first", () => {
    const swings = sensitivity(input).rows.map((row) => row.swing);
    expect(swings).toEqual([...swings].sort((a, b) => b - a));
  });

  it("keeps varied values inside the field range", () => {
    const row = sensitivity(buildScenarioInput({ pvSelfConsumptionRatio: 0.95 }), { keys: ["pvSelfConsumptionRatio"] }).rows[0];
    expect(row.highValue).toBe(1);
  });

  it("skips inputs that are zero", () => {
    const { rows } = sensitivity(buildScenarioInput({ inflationRate: 0 }), { keys: ["inflationRate", "heatPrice"] });
    expect(rows.map((r) => r.key)).toEqual(["heatPrice"]);
  });

  it("supports other metrics and step sizes", () => {
    const result = sensitivity(input, { metric: "projectNpv", delta: 0.1, keys: ["heatPrice"] });
    expect(result.base).toBe(runModel(input).metrics.projectNpv);
    expect(result.rows[0].highValue).toBeCloseTo(input.heatPrice * 1.1, 12);
  });
});
