import { describe, expect, it } from "vitest";
import { randomScenarioInputs } from "@/testing/randomInputs";
import { npv } from "./finance";
import { HOURS_PER_YEAR, runModel } from "./model";

/**
 * Rules that must hold for every valid input, whatever the numbers are. The
 * Excel reconciliation proves the engine and the workbook agree; these prove
 * that what they agree on is physically and financially possible.
 */
const INPUTS = randomScenarioInputs(500, 20261125);
const EPS = 1e-6;

describe("model invariants over 500 random valid inputs", () => {
  it("never produces NaN or Infinity", () => {
    for (const input of INPUTS) {
      const result = runModel(input);
      for (const row of result.years) {
        for (const [key, value] of Object.entries(row)) {
          if (value !== null) expect(Number.isFinite(value), `${key} in year ${row.year}`).toBe(true);
        }
      }
      for (const value of Object.values(result.capex)) expect(Number.isFinite(value)).toBe(true);
    }
  });

  it("keeps the PV balance: generation = used on site + exported, nothing negative", () => {
    for (const input of INPUTS) {
      for (const row of runModel(input).years) {
        expect(row.pvSelfConsumed + row.pvExported).toBeCloseTo(row.pvYield, 4);
        expect(row.pvToHeatPump + row.pvToTenants).toBeCloseTo(row.pvSelfConsumed, 4);
        expect(row.pvExported).toBeGreaterThanOrEqual(-EPS);
        expect(row.pvToHeatPump).toBeGreaterThanOrEqual(0);
        expect(row.pvToTenants).toBeGreaterThanOrEqual(-EPS);
      }
    }
  });

  it("never sells tenants more PV than they consume", () => {
    for (const input of INPUTS) {
      for (const row of runModel(input).years) {
        expect(row.pvToTenants).toBeLessThanOrEqual(input.buildingElectricityKwh + EPS);
      }
    }
  });

  it("never delivers more heat than the building needs or the heat pump can produce", () => {
    for (const input of INPUTS) {
      for (const row of runModel(input).years) {
        expect(row.hpHeat).toBeLessThanOrEqual(input.heatDemandKwh + EPS);
        expect(row.hpHeat).toBeLessThanOrEqual(input.heatPumpKw * HOURS_PER_YEAR + EPS);
        expect(row.pvToHeatPump).toBeLessThanOrEqual(row.hpElectricity + EPS);
        expect(row.hpGridElectricity).toBeGreaterThanOrEqual(-EPS);
      }
    }
  });

  it("never reports negative emissions, so the CO₂ reduction stays at or below 100 %", () => {
    for (const input of INPUTS) {
      const result = runModel(input);
      for (const row of result.years) expect(row.newCo2).toBeGreaterThanOrEqual(-EPS);
      expect(result.metrics.co2ReductionRate).toBeLessThanOrEqual(1 + EPS);
    }
  });

  it("repays the loan exactly: principal sums to the debt and the balance ends at zero", () => {
    for (const input of INPUTS) {
      const result = runModel(input);
      const repaid = result.years.reduce((sum, row) => sum + row.principal, 0);
      const scale = Math.max(1, result.capex.debtAmount);
      expect(Math.abs(repaid - result.capex.debtAmount) / scale).toBeLessThan(1e-9);
      expect(Math.abs(result.years[Math.min(input.loanTenorYears, input.horizonYears) - 1].closingDebt) / scale).toBeLessThan(1e-9);
    }
  });

  it("never lets the operator earn a fee on a loss", () => {
    for (const input of INPUTS) {
      for (const row of runModel(input).years) expect(row.operatorFee).toBeGreaterThanOrEqual(0);
    }
  });

  it("returns an IRR that is a real root: the NPV changes sign right around it", () => {
    const delta = 1e-7;
    let withIrr = 0;
    for (const input of INPUTS) {
      const { projectCashflows, equityCashflows, metrics } = runModel(input);
      for (const [rate, cashflows] of [
        [metrics.projectIrr, projectCashflows],
        [metrics.equityIrr, equityCashflows],
      ] as const) {
        if (rate === null) continue;
        withIrr++;
        const below = npv(Math.max(rate - delta, -0.99999), cashflows);
        const above = npv(rate + delta, cashflows);
        expect(below * above, `IRR ${rate}`).toBeLessThanOrEqual(0);
      }
    }
    expect(withIrr).toBeGreaterThan(100);
  });
});
