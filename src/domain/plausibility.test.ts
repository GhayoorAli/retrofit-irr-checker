import { describe, expect, it } from "vitest";
import { buildScenarioInput, type ScenarioInput } from "./inputs";
import { runModel } from "./model";
import { checkPlausibility } from "./plausibility";

function codesFor(overrides: Partial<ScenarioInput>): string[] {
  const input = buildScenarioInput(overrides);
  return checkPlausibility(input, runModel(input)).map((warning) => warning.code);
}

describe("checkPlausibility", () => {
  it("raises nothing for the default scenario", () => {
    expect(codesFor({})).toEqual([]);
  });

  it.each([
    ["grid-fee-high", { gridFee: 40 }],
    ["cop-out-of-range", { seasonalCop: 6 }],
    ["cop-out-of-range", { seasonalCop: 2 }],
    ["pv-yield-out-of-range", { pvSpecificYield: 1_300 }],
    ["heat-pump-undersized", { heatPumpKw: 100 }],
    ["heat-pump-oversized", { heatPumpKw: 1_000 }],
    ["pv-exceeds-tenant-demand", { buildingElectricityKwh: 100_000 }],
    ["tenant-price-above-grid", { tenantPrice: 30 }],
    ["heat-price-above-gas", { heatPrice: 12 }],
    ["dscr-below-bankable", { debtShare: 0.9 }],
  ] satisfies [string, Partial<ScenarioInput>][])("flags %s", (code, overrides) => {
    expect(codesFor(overrides)).toContain(code);
  });

  it("ignores PV yield when there is no PV", () => {
    expect(codesFor({ pvKwp: 0, pvSpecificYield: 0 })).not.toContain("pv-yield-out-of-range");
  });

  it("points each warning at the input to fix", () => {
    const input = buildScenarioInput({ gridFee: 40 });
    const [warning] = checkPlausibility(input, runModel(input));
    expect(warning.field).toBe("gridFee");
  });
});
