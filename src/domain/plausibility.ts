import type { NumericFieldKey, ScenarioInput } from "./inputs";
import type { ModelResult } from "./model";

/**
 * Soft checks. Hard limits live in the input schema; these flag combinations
 * that are technically valid but usually mean a typo or a wrong assumption.
 */
export interface PlausibilityWarning {
  code: string;
  field?: NumericFieldKey;
  message: string;
}

export const PLAUSIBILITY_LIMITS = {
  maxGridFeeCt: 20,
  copRange: [2.5, 5] as const,
  pvSpecificYieldRange: [700, 1_150] as const,
  heatPumpFullLoadHoursRange: [1_200, 4_000] as const,
  minBankableDscr: 1.2,
};

export function checkPlausibility(input: ScenarioInput, result: ModelResult): PlausibilityWarning[] {
  const warnings: PlausibilityWarning[] = [];
  const firstYear = result.years[0];
  const limits = PLAUSIBILITY_LIMITS;

  if (input.gridFee > limits.maxGridFeeCt) {
    warnings.push({
      code: "grid-fee-high",
      field: "gridFee",
      message: `Netzentgelt of ${input.gridFee} ct/kWh is above ${limits.maxGridFeeCt} ct/kWh, which is unusual for commercial customers.`,
    });
  }

  const [copMin, copMax] = limits.copRange;
  if (input.seasonalCop < copMin || input.seasonalCop > copMax) {
    warnings.push({
      code: "cop-out-of-range",
      field: "seasonalCop",
      message: `A Jahresarbeitszahl of ${input.seasonalCop} is outside the typical range of ${copMin}–${copMax} for air-water heat pumps.`,
    });
  }

  const [yieldMin, yieldMax] = limits.pvSpecificYieldRange;
  if (input.pvKwp > 0 && (input.pvSpecificYield < yieldMin || input.pvSpecificYield > yieldMax)) {
    warnings.push({
      code: "pv-yield-out-of-range",
      field: "pvSpecificYield",
      message: `PV specific yield of ${input.pvSpecificYield} kWh/kWp is outside the usual German range of ${yieldMin}–${yieldMax} kWh/kWp.`,
    });
  }

  // Judged on the heat the pump is asked to cover, not on what the model lets it deliver after capping.
  const requestedHeat = input.heatDemandKwh * input.heatPumpCoverage;
  if (requestedHeat > 0 && input.heatPumpKw === 0) {
    warnings.push({
      code: "heat-pump-undersized",
      field: "heatPumpKw",
      message: "The heat pump is asked to cover part of the heat demand but has no capacity, so it delivers no heat.",
    });
  } else if (requestedHeat > 0) {
    const fullLoadHours = requestedHeat / input.heatPumpKw;
    const [hoursMin, hoursMax] = limits.heatPumpFullLoadHoursRange;
    if (fullLoadHours > hoursMax) {
      warnings.push({
        code: "heat-pump-undersized",
        field: "heatPumpKw",
        message: `The heat pump would run ${Math.round(fullLoadHours)} full-load hours per year. Above ${hoursMax} h it is likely undersized for the heat it is expected to cover.`,
      });
    } else if (fullLoadHours < hoursMin) {
      warnings.push({
        code: "heat-pump-oversized",
        field: "heatPumpKw",
        message: `The heat pump would run only ${Math.round(fullLoadHours)} full-load hours per year. Below ${hoursMin} h it is likely oversized.`,
      });
    }
  }

  if (firstYear && firstYear.pvYield > 0) {
    const assumed = input.pvSelfConsumptionRatio;
    const achieved = firstYear.pvSelfConsumed / firstYear.pvYield;
    if (assumed - achieved > 1e-9) {
      warnings.push({
        code: "pv-exceeds-tenant-demand",
        field: "pvSelfConsumptionRatio",
        message: `The building cannot use ${(assumed * 100).toFixed(0)} % of the PV on site: tenants and heat pump take only ${(achieved * 100).toFixed(0)} %. The surplus is exported at the feed-in tariff.`,
      });
    }
  }

  if (firstYear && input.tenantPrice >= firstYear.gridPrice) {
    warnings.push({
      code: "tenant-price-above-grid",
      field: "tenantPrice",
      message: "Tenant electricity costs as much as grid electricity or more, so tenants have no reason to switch.",
    });
  }

  if (firstYear && input.heatPrice > firstYear.gasPriceTotal / input.boilerEfficiency) {
    warnings.push({
      code: "heat-price-above-gas",
      field: "heatPrice",
      message: "Heat from the heat pump costs more than heat from the existing gas boiler in year 1.",
    });
  }

  const { minDscr } = result.metrics;
  if (minDscr !== null && minDscr < limits.minBankableDscr) {
    warnings.push({
      code: "dscr-below-bankable",
      field: "debtShare",
      message: `Minimum DSCR is ${minDscr.toFixed(2)}, below the ${limits.minBankableDscr} lenders usually require. Lower the debt share or extend the tenor.`,
    });
  }

  return warnings;
}
