import { describe, expect, it } from "vitest";
import { buildScenarioInput, type ScenarioInput } from "./inputs";
import { runModel } from "./model";
import { assessProject } from "./verdict";

function verdictFor(overrides: Partial<ScenarioInput> = {}) {
  const input = buildScenarioInput(overrides);
  return assessProject(input, runModel(input));
}

const failedIds = (overrides: Partial<ScenarioInput>) =>
  verdictFor(overrides)
    .checks.filter((check) => !check.passed)
    .map((check) => check.id);

describe("assessProject", () => {
  it("calls the default scenario viable, with all four checks passed", () => {
    const verdict = verdictFor();
    expect(verdict.status).toBe("good");
    expect(verdict.headline).toMatch(/^Viable/);
    expect(verdict.checks.map((check) => check.id)).toEqual(["return", "bankability", "payback", "customer"]);
    expect(verdict.checks.every((check) => check.passed)).toBe(true);
  });

  it("warns when the IRR is below the required return", () => {
    const verdict = verdictFor({ discountRate: 0.08 });
    expect(verdict.status).toBe("warning");
    expect(failedIds({ discountRate: 0.08 })).toEqual(["return"]);
    expect(verdict.headline).toBe("Needs work: return is below target.");
  });

  it("warns when the DSCR is between 1.0 and the bankable 1.2", () => {
    const overrides = { debtShare: 0.7 };
    const input = buildScenarioInput(overrides);
    const { minDscr } = runModel(input).metrics;
    expect(minDscr).toBeGreaterThan(1);
    expect(minDscr).toBeLessThan(1.2);
    expect(verdictFor(overrides).status).toBe("warning");
    expect(failedIds(overrides)).toContain("bankability");
  });

  it("is critical when a loan payment cannot be covered", () => {
    const verdict = verdictFor({ debtShare: 0.95, tenantPrice: 12, heatPrice: 8 });
    expect(verdict.status).toBe("critical");
    expect(verdict.headline).toMatch(/cannot cover its loan payment/);
  });

  it("is critical when the investment is never paid back", () => {
    const verdict = verdictFor({ tenantPrice: 0, heatPrice: 0, feedInTariff: 0, transferPrice: 0 });
    expect(verdict.status).toBe("critical");
    expect(verdict.headline).toMatch(/not paid back/);
    expect(verdict.checks.find((check) => check.id === "return")?.detail).toMatch(/no IRR/);
  });

  it("passes bankability without a loan", () => {
    const verdict = verdictFor({ debtShare: 0 });
    const bank = verdict.checks.find((check) => check.id === "bankability");
    expect(bank?.passed).toBe(true);
    expect(bank?.detail).toMatch(/No loan/);
  });

  it("fails the customer check when the offer costs more than today's energy", () => {
    const overrides = { heatPrice: 16 };
    expect(failedIds(overrides)).toContain("customer");
    expect(verdictFor(overrides).checks.find((check) => check.id === "customer")?.detail).toMatch(/rises by/);
  });
});
