import { describe, expect, it } from "vitest";
import { buildScenarioInput, type ScenarioInput } from "./inputs";
import { runModel } from "./model";
import { computeOwnerOffer, landlordCo2CostAvoided, LANDLORD_CO2_COST_SHARE } from "./ownerOffer";

function offerFor(overrides: Partial<ScenarioInput> = {}) {
  const input = buildScenarioInput(overrides);
  const result = runModel(input);
  return { input, result, offer: computeOwnerOffer(input, result) };
}

describe("landlordCo2CostAvoided", () => {
  it("is half the CO₂ cost of the gas no longer burned", () => {
    // 1,000,000 kWh × 0.2 t/MWh = 200 t; × 60 €/t = 12,000 €; landlord half = 6,000 €.
    expect(landlordCo2CostAvoided(1_000_000, 0.2, 60)).toBeCloseTo(6_000, 6);
    expect(LANDLORD_CO2_COST_SHARE).toBe(0.5);
  });

  it("is zero without gas savings or without a CO₂ price", () => {
    expect(landlordCo2CostAvoided(0, 0.201, 60)).toBe(0);
    expect(landlordCo2CostAvoided(500_000, 0.201, 0)).toBe(0);
  });
});

describe("computeOwnerOffer, contracting", () => {
  it("needs no investment and pays the fixed roof lease every year", () => {
    const { input, offer } = offerFor();
    expect(offer.investment).toBe(0);
    expect(offer.ownEquity).toBe(0);
    expect(offer.incomeYear1).toBe(input.roofLease);
    expect(offer.totalIncome).toBe(input.roofLease * input.horizonYears);
    expect(new Set(offer.years.map((year) => year.income)).size).toBe(1);
  });

  it("has no owner IRR or payback, because nothing is invested", () => {
    const { offer } = offerFor();
    expect(offer.ownerIrr).toBeNull();
    expect(offer.paybackYears).toBeNull();
  });

  it("hands the plant over at the transfer price, which reduces the net benefit", () => {
    const cheap = offerFor({ transferPrice: 1 }).offer;
    const dear = offerFor({ transferPrice: 50_001 }).offer;
    expect(cheap.transferPrice).toBe(1);
    expect(cheap.netBenefit - dear.netBenefit).toBeCloseTo(50_000, 6);
    expect(cheap.netBenefit).toBeCloseTo(cheap.totalIncome + cheap.totalLandlordCo2CostAvoided - 1, 6);
  });

  it("lets the landlord's CO₂ saving grow with the CO₂ price", () => {
    const { offer } = offerFor({ co2PriceStart: 60, co2PriceStep: 5 });
    const [first, second] = offer.years;
    expect(second.landlordCo2CostAvoided).toBeGreaterThan(first.landlordCo2CostAvoided);
    // Year 1: 765,000 kWh heat ÷ 0.9 = 850,000 kWh gas × 0.201 t/MWh = 170.85 t × 60 €/t × 50 %.
    expect(offer.landlordCo2CostAvoidedYear1).toBeCloseTo(5_125.5, 6);
  });

  it("splits the building's energy saving between landlord and tenants without double counting", () => {
    const { result, offer } = offerFor();
    for (const [index, year] of offer.years.entries()) {
      expect(year.landlordCo2CostAvoided + year.tenantSavings).toBeCloseTo(result.years[index].customerSavings, 6);
    }
  });
});

describe("computeOwnerOffer, owner financing", () => {
  it("has the owner invest the net CAPEX and receive the cashflow after debt service", () => {
    const { result, offer } = offerFor({ model: "ownerFinancing" });
    expect(offer.investment).toBe(result.capex.netCapex);
    expect(offer.ownEquity).toBe(result.capex.equityAmount);
    expect(offer.incomeYear1).toBe(result.years[0].equityCashflow);
    expect(offer.transferPrice).toBeNull();
    expect(offer.ownerIrr).toBe(result.metrics.equityIrr);
    expect(offer.paybackYears).toBe(result.metrics.paybackYears);
  });

  it("nets the owner's own funds off the benefit", () => {
    const { offer } = offerFor({ model: "ownerFinancing", debtShare: 0 });
    expect(offer.netBenefit).toBeCloseTo(offer.totalIncome + offer.totalLandlordCo2CostAvoided - offer.investment, 6);
  });
});

describe("computeOwnerOffer, building without a heat pump", () => {
  it("avoids no CO₂ cost for the landlord", () => {
    const { offer } = offerFor({ heatPumpKw: 0, heatPumpCoverage: 0 });
    expect(offer.totalLandlordCo2CostAvoided).toBe(0);
  });
});

/**
 * Figures re-green publishes on re-green.tech (read 25 Nov 2026). They give the
 * inputs and the result, so the same inputs must produce the same result here.
 */
describe("published re-green examples", () => {
  it("Musterhaus office: landlord saves about €3,410 a year in CO₂ levy (124 t × 55 €/t × 50 %)", () => {
    // /finanzierung: 124,000 kg CO₂ ÷ 0.202 kg/kWh ≈ 614,000 kWh of gas avoided.
    const published = 3_410;
    const direct = landlordCo2CostAvoided(614_000, 0.202, 55);
    expect(Math.abs(direct - published) / published).toBeLessThan(0.01);

    // The same through the full model: 614,000 kWh of gas replaced by the heat pump.
    const { offer } = offerFor({
      heatDemandKwh: 614_000,
      heatPumpCoverage: 0.9,
      boilerEfficiency: 0.9,
      gasEmissionFactor: 0.202,
      co2PriceStart: 55,
    });
    expect(Math.abs(offer.landlordCo2CostAvoidedYear1 - published) / published).toBeLessThan(0.01);
  });

  it("Office tenant: 50,000 kWh at 15 ct instead of 22 ct saves €3,500 a year", () => {
    // /stromkunden: market price ~22 ct/kWh, re-green 15 ct/kWh, saving ~€3,500 a year.
    const { result } = offerFor({
      pvKwp: 50,
      pvSpecificYield: 1_000,
      pvSelfConsumptionRatio: 1,
      buildingElectricityKwh: 50_000,
      heatDemandKwh: 0,
      heatPumpKw: 0,
      heatPumpCoverage: 0,
      tenantPrice: 15,
      gridEnergyPrice: 22,
      gridFee: 0,
      concessionLevy: 0,
      electricityTax: 0,
      kwkgLevy: 0,
      offshoreLevy: 0,
      stromNevLevy: 0,
    });
    expect(result.years[0].pvToTenants).toBe(50_000);
    expect(result.years[0].customerSavings).toBeCloseTo(3_500, 6);
  });
});
