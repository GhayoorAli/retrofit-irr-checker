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

  it("warns when a heat pump with no capacity is asked to cover heat", () => {
    const input = buildScenarioInput({ heatPumpKw: 0 });
    const warning = checkPlausibility(input, runModel(input)).find((w) => w.code === "heat-pump-undersized");
    expect(warning?.message).toMatch(/no capacity/);
    expect(codesFor({ heatPumpKw: 0, heatPumpCoverage: 0 })).not.toContain("heat-pump-undersized");
  });

  it("says how much PV the building can really use when the assumed share is too high", () => {
    const input = buildScenarioInput({ pvKwp: 1_500 });
    const warning = checkPlausibility(input, runModel(input)).find((w) => w.code === "pv-exceeds-tenant-demand");
    expect(warning?.message).toMatch(/cannot use 70 % .* only 51 %/);
  });
});
