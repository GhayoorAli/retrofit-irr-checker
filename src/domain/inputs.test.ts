import { describe, expect, it } from "vitest";
import {
  NUMERIC_FIELD_KEYS,
  NUMERIC_FIELDS,
  buildScenarioInput,
  defaultScenarioInput,
  scenarioInputSchema,
  type ScenarioInput,
} from "./inputs";

describe("input registry", () => {
  it.each(NUMERIC_FIELD_KEYS)("default for %s lies inside its own range", (key) => {
    const spec = NUMERIC_FIELDS[key];
    expect(spec.defaultValue).toBeGreaterThanOrEqual(spec.min);
    expect(spec.defaultValue).toBeLessThanOrEqual(spec.max);
  });

  it("produces a valid default scenario", () => {
    expect(scenarioInputSchema.safeParse(defaultScenarioInput()).success).toBe(true);
  });
});

describe("scenarioInputSchema", () => {
  it("rejects values outside the field range", () => {
    const result = scenarioInputSchema.safeParse({ ...defaultScenarioInput(), seasonalCop: 0.5 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["seasonalCop"]);
  });

  it("rejects non-integer years", () => {
    const result = scenarioInputSchema.safeParse({ ...defaultScenarioInput(), horizonYears: 20.5 });
    expect(result.success).toBe(false);
  });

  it("rejects a loan tenor longer than the contract term", () => {
    const result = scenarioInputSchema.safeParse({ ...defaultScenarioInput(), horizonYears: 10, loanTenorYears: 15 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["loanTenorYears"]);
  });

  it("rejects an unknown business model", () => {
    const result = scenarioInputSchema.safeParse({ ...defaultScenarioInput(), model: "leasing" });
    expect(result.success).toBe(false);
  });

  it("rejects missing fields", () => {
    const incomplete: Partial<ScenarioInput> = defaultScenarioInput();
    delete incomplete.pvKwp;
    expect(scenarioInputSchema.safeParse(incomplete).success).toBe(false);
  });

  it("strips unknown keys", () => {
    const parsed = scenarioInputSchema.parse({ ...defaultScenarioInput(), injected: 1 });
    expect(parsed).not.toHaveProperty("injected");
  });
});

describe("buildScenarioInput", () => {
  it("applies overrides on top of the defaults", () => {
    const input = buildScenarioInput({ pvKwp: 1_000, model: "ownerFinancing" });
    expect(input.pvKwp).toBe(1_000);
    expect(input.model).toBe("ownerFinancing");
    expect(input.heatDemandKwh).toBe(NUMERIC_FIELDS.heatDemandKwh.defaultValue);
  });

  it("throws on an invalid override", () => {
    expect(() => buildScenarioInput({ debtShare: 1.5 })).toThrow();
  });
});
