import { describe, expect, it } from "vitest";
import { irr, npv } from "./finance";
import { buildScenarioInput } from "./inputs";
import { LINE_ITEM_KEYS } from "./lineItems";
import { computeCapex, runModel } from "./model";

/**
 * Expected values are worked out by hand from the default scenario
 * (800 kWp PV, 300 kWh battery, 250 kW heat pump, 850 MWh heat demand).
 */
const base = buildScenarioInput();

describe("computeCapex", () => {
  it("adds up hardware, planning and subsidy", () => {
    const capex = computeCapex(base);
    expect(capex.pv).toBe(640_000);
    expect(capex.battery).toBe(90_000);
    expect(capex.heatPump).toBe(200_000);
    expect(capex.hardwareSubtotal).toBe(1_110_000);
    expect(capex.planning).toBeCloseTo(88_800, 6);
    expect(capex.grossCapex).toBeCloseTo(1_198_800, 6);
    expect(capex.subsidy).toBeCloseTo(60_000, 6);
    expect(capex.netCapex).toBeCloseTo(1_138_800, 6);
  });

  it("splits net CAPEX into debt and equity", () => {
    const capex = computeCapex(base);
    expect(capex.debtAmount).toBeCloseTo(683_280, 6);
    expect(capex.equityAmount).toBeCloseTo(455_520, 6);
    expect(capex.debtAmount + capex.equityAmount).toBeCloseTo(capex.netCapex, 6);
  });

  it("has no annuity without debt", () => {
    expect(computeCapex(buildScenarioInput({ debtShare: 0 })).annuity).toBe(0);
  });
});

describe("runModel energy balance", () => {
  const [year1, year2] = runModel(base).years;

  it("computes year 1 by hand", () => {
    expect(year1.pvYield).toBeCloseTo(720_000, 6);
    expect(year1.pvSelfConsumed).toBeCloseTo(504_000, 6);
    expect(year1.pvExported).toBeCloseTo(216_000, 6);
    expect(year1.hpHeat).toBeCloseTo(765_000, 6);
    expect(year1.hpElectricity).toBeCloseTo(225_000, 6);
    expect(year1.pvToHeatPump).toBeCloseTo(90_000, 6);
    expect(year1.pvToTenants).toBeCloseTo(414_000, 6);
    expect(year1.hpGridElectricity).toBeCloseTo(135_000, 6);
  });

  it("applies PV degradation from year 2", () => {
    expect(year2.pvYield).toBeCloseTo(720_000 * 0.995, 6);
  });

  it("conserves energy every year", () => {
    for (const row of runModel(base).years) {
      expect(row.pvSelfConsumed + row.pvExported).toBeCloseTo(row.pvYield, 6);
      expect(row.pvToHeatPump + row.pvToTenants).toBeCloseTo(row.pvSelfConsumed, 6);
      expect(row.pvToHeatPump + row.hpGridElectricity).toBeCloseTo(row.hpElectricity, 6);
    }
  });

  it("caps PV to the heat pump at the PV used on site", () => {
    const [row] = runModel(buildScenarioInput({ pvKwp: 10 })).years;
    expect(row.pvToHeatPump).toBeCloseTo(row.pvSelfConsumed, 9);
    expect(row.pvToTenants).toBeCloseTo(0, 9);
  });
});

describe("runModel prices", () => {
  const [year1, year2] = runModel(base).years;

  it("sums all grid price components", () => {
    // 12 + 7.5 + 0.11 + 2.05 + 0.446 + 0.941 + 1.559
    expect(year1.gridPrice).toBeCloseTo(24.606, 9);
    expect(year2.gridPrice).toBeCloseTo(24.606 * 1.02, 9);
  });

  it("adds the CO₂ cost to the gas price", () => {
    // 7.5 + 60 €/t × 0.201 t/MWh ÷ 10
    expect(year1.gasPriceTotal).toBeCloseTo(8.706, 9);
    expect(year2.co2Price).toBe(65);
    expect(year2.gasPriceTotal).toBeCloseTo(7.5 * 1.02 + 65 * 0.0201, 9);
  });

  it("indexes sale prices with inflation", () => {
    expect(year1.tenantPriceIndexed).toBe(15);
    expect(year2.tenantPriceIndexed).toBeCloseTo(15.3, 9);
    expect(year2.heatPriceIndexed).toBeCloseTo(9.69, 9);
  });
});

describe("runModel revenue and costs", () => {
  const result = runModel(base);
  const [year1] = result.years;
  const last = result.years.at(-1)!;

  it("computes year 1 revenue by hand", () => {
    expect(year1.tenantRevenue).toBeCloseTo(62_100, 6);
    expect(year1.feedInRevenue).toBeCloseTo(12_960, 6);
    expect(year1.heatRevenue).toBeCloseTo(72_675, 6);
    expect(year1.totalRevenue).toBeCloseTo(147_735, 6);
  });

  it("computes year 1 operating costs by hand", () => {
    expect(year1.hpElectricityCost).toBeCloseTo(33_218.1, 6);
    expect(year1.maintenanceCost).toBeCloseTo(11_988, 6);
    expect(year1.totalOpex).toBeCloseTo(64_206.1, 6);
    expect(year1.operatingResult).toBeCloseTo(83_528.9, 6);
  });

  it("books the transfer price only in the last contracting year", () => {
    expect(result.years.slice(0, -1).every((row) => row.transferRevenue === 0)).toBe(true);
    expect(last.transferRevenue).toBe(1);
  });

  it("keeps the roof lease fixed in nominal terms", () => {
    expect(last.roofLeaseCost).toBe(12_000);
  });
});

describe("runModel business models", () => {
  const owner = runModel(buildScenarioInput({ model: "ownerFinancing" }));
  const [year1] = owner.years;

  it("charges no roof lease and no transfer price under owner financing", () => {
    expect(owner.years.every((row) => row.roofLeaseCost === 0 && row.transferRevenue === 0)).toBe(true);
  });

  it("passes the owner share of the operating result through", () => {
    expect(year1.operatingResult).toBeCloseTo(95_528.9, 6);
    expect(year1.operatorFee).toBeCloseTo(95_528.9 * 0.2, 6);
    expect(year1.cfads).toBeCloseTo(95_528.9 * 0.8, 6);
  });

  it("charges no operator fee under contracting", () => {
    expect(runModel(base).years.every((row) => row.operatorFee === 0)).toBe(true);
  });
});

describe("runModel debt", () => {
  const result = runModel(base);

  it("repays the loan exactly within the tenor", () => {
    const totalPrincipal = result.years.reduce((sum, row) => sum + row.principal, 0);
    expect(totalPrincipal).toBeCloseTo(result.capex.debtAmount, 6);
    expect(result.years[base.loanTenorYears - 1].closingDebt).toBeCloseTo(0, 6);
  });

  it("starts interest on the full debt amount", () => {
    expect(result.years[0].interest).toBeCloseTo(683_280 * 0.045, 6);
  });

  it("has no debt service or DSCR after the tenor", () => {
    for (const row of result.years.slice(base.loanTenorYears)) {
      expect(row.debtService).toBe(0);
      expect(row.dscr).toBeNull();
    }
  });

  it("reports DSCR as CFADS over debt service", () => {
    const [year1] = result.years;
    expect(year1.dscr).toBeCloseTo(year1.cfads / year1.debtService, 12);
  });

  it("has no DSCR at all without debt", () => {
    const noDebt = runModel(buildScenarioInput({ debtShare: 0 }));
    expect(noDebt.metrics.minDscr).toBeNull();
    expect(noDebt.metrics.avgDscr).toBeNull();
    expect(noDebt.equityCashflows).toEqual(noDebt.projectCashflows);
  });
});

describe("runModel cashflows and metrics", () => {
  const result = runModel(base);

  it("starts both cashflow series with the investment", () => {
    expect(result.projectCashflows[0]).toBeCloseTo(-1_138_800, 6);
    expect(result.equityCashflows[0]).toBeCloseTo(-455_520, 6);
    expect(result.projectCashflows).toHaveLength(base.horizonYears + 1);
  });

  it("accumulates the project cashflow", () => {
    const total = result.projectCashflows.reduce((sum, cf) => sum + cf, 0);
    expect(result.years.at(-1)!.cumulativeProjectCashflow).toBeCloseTo(total, 6);
  });

  it("derives IRR and NPV from the cashflow series", () => {
    expect(result.metrics.projectIrr).toBe(irr(result.projectCashflows));
    expect(result.metrics.projectNpv).toBe(npv(base.discountRate, result.projectCashflows));
    expect(npv(result.metrics.projectIrr!, result.projectCashflows)).toBeCloseTo(0, 4);
  });

  it("finds the year in which the project pays back", () => {
    const payback = result.metrics.paybackYears!;
    const year = Math.ceil(payback);
    expect(result.years[year - 2].cumulativeProjectCashflow).toBeLessThan(0);
    expect(result.years[year - 1].cumulativeProjectCashflow).toBeGreaterThanOrEqual(0);
  });

  it("reports CO₂ savings as a share of the baseline", () => {
    const baseline = result.years.reduce((sum, row) => sum + row.baselineCo2, 0);
    expect(result.metrics.co2ReductionRate).toBeCloseTo(result.metrics.totalCo2Saved / baseline, 12);
    expect(result.metrics.co2ReductionRate).toBeGreaterThan(0);
    expect(result.metrics.co2ReductionRate).toBeLessThan(1);
  });

  it("returns no IRR when the project never earns money", () => {
    const loss = runModel(buildScenarioInput({ tenantPrice: 0, heatPrice: 0, feedInTariff: 0, transferPrice: 0 }));
    expect(loss.metrics.projectIrr).toBeNull();
    expect(loss.metrics.paybackYears).toBeNull();
  });

  it("produces every documented line item for every year", () => {
    for (const row of result.years) {
      for (const key of LINE_ITEM_KEYS) expect(row).toHaveProperty(key);
    }
  });

  it("handles a one-year term", () => {
    const short = runModel(buildScenarioInput({ horizonYears: 1, loanTenorYears: 1 }));
    expect(short.years).toHaveLength(1);
    expect(short.years[0].transferRevenue).toBe(1);
    expect(short.years[0].closingDebt).toBeCloseTo(0, 6);
  });

  it("is deterministic", () => {
    expect(runModel(base)).toEqual(runModel(base));
  });
});

describe("physical caps", () => {
  it("sells tenants no more PV than they consume and exports the surplus", () => {
    // 1,500 kWp × 900 × 70 % = 945,000 kWh usable on site; the heat pump takes 90,000, tenants need 600,000.
    const [year1] = runModel(buildScenarioInput({ pvKwp: 1_500 })).years;
    expect(year1.pvToTenants).toBe(600_000);
    expect(year1.pvSelfConsumed).toBe(690_000);
    expect(year1.pvExported).toBeCloseTo(1_350_000 - 690_000, 6);
    expect(year1.tenantRevenue).toBeCloseTo(90_000, 6);
    expect(year1.feedInRevenue).toBeCloseTo(660_000 * 0.06, 6);
    expect(year1.newCo2).toBeGreaterThanOrEqual(0);
  });

  it("delivers no heat without heat pump capacity", () => {
    const [year1] = runModel(buildScenarioInput({ heatPumpKw: 0 })).years;
    expect(year1.hpHeat).toBe(0);
    expect(year1.heatRevenue).toBe(0);
    expect(year1.hpElectricity).toBe(0);
  });

  it("limits heat to the heat pump running every hour of the year", () => {
    const [year1] = runModel(buildScenarioInput({ heatPumpKw: 10 })).years;
    expect(year1.hpHeat).toBe(87_600);
  });

  it("leaves the default scenario untouched, because no cap binds there", () => {
    const [year1] = runModel(base).years;
    expect(year1.hpHeat).toBe(765_000);
    expect(year1.pvToTenants).toBeCloseTo(414_000, 6);
    expect(year1.pvSelfConsumed).toBeCloseTo(720_000 * 0.7, 6);
  });
});

describe("owner financing in a loss year", () => {
  it("charges no operator fee and leaves the loss with the owner", () => {
    const { years } = runModel(buildScenarioInput({ model: "ownerFinancing", tenantPrice: 0, heatPrice: 2 }));
    expect(years[0].operatingResult).toBeLessThan(0);
    expect(years[0].operatorFee).toBe(0);
    expect(years[0].cfads).toBe(years[0].operatingResult);
  });
});
