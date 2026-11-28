import type { BusinessModel, ScenarioInput } from "./inputs";
import type { ModelResult } from "./model";

/**
 * The same business case seen from the building owner's side: what the owner
 * invests, receives and saves over the term. The model itself is written from
 * the operator's side (who earns the supply revenue); this view is derived from
 * its rows and adds nothing to the reconciled cashflows.
 */

/**
 * Landlord share of the CO₂ cost of heating fuel in non-residential buildings
 * (Kohlendioxidkostenaufteilungsgesetz: split 50/50 between landlord and tenant).
 * The landlord's half cannot be passed on, so avoiding it is a direct owner saving.
 */
export const LANDLORD_CO2_COST_SHARE = 0.5;

/** CO₂ cost a landlord avoids when `gasSavedKwh` of gas is no longer burned. */
export function landlordCo2CostAvoided(
  gasSavedKwh: number,
  gasEmissionFactor: number,
  co2Price: number,
  landlordShare: number = LANDLORD_CO2_COST_SHARE,
): number {
  // kWh × t/MWh ÷ 1000 = t; t × €/t = €.
  return ((gasSavedKwh * gasEmissionFactor) / 1000) * co2Price * landlordShare;
}

export interface OwnerOfferYear {
  year: number;
  /** Fixed roof lease received (contracting) or share of the operating result after debt service (owner financing). */
  income: number;
  landlordCo2CostAvoided: number;
  /** Energy bill saving left for the tenants once the landlord's CO₂ share is taken out. */
  tenantSavings: number;
}

export interface OwnerOffer {
  model: BusinessModel;
  termYears: number;
  /** What the owner pays up front: 0 under contracting, the net CAPEX under owner financing. */
  investment: number;
  /** Part of the investment paid from the owner's own funds (the rest is the loan). */
  ownEquity: number;
  incomeYear1: number;
  totalIncome: number;
  landlordCo2CostAvoidedYear1: number;
  totalLandlordCo2CostAvoided: number;
  tenantSavingsYear1: number;
  totalTenantSavings: number;
  /** Price at which the plant passes to the owner at the end of a contracting term; null under owner financing. */
  transferPrice: number | null;
  /** Everything the owner gains over the term, net of what the owner pays in. */
  netBenefit: number;
  /** Return on the owner's investment; null under contracting, where nothing is invested. */
  ownerIrr: number | null;
  paybackYears: number | null;
  co2SavedPerYear: number;
  co2ReductionRate: number;
  years: OwnerOfferYear[];
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function computeOwnerOffer(input: ScenarioInput, result: ModelResult): OwnerOffer {
  const isContracting = input.model === "contracting";

  const years: OwnerOfferYear[] = result.years.map((row) => {
    const gasSavedKwh = row.hpHeat / input.boilerEfficiency;
    const co2CostAvoided = landlordCo2CostAvoided(gasSavedKwh, input.gasEmissionFactor, row.co2Price);
    return {
      year: row.year,
      income: isContracting ? row.roofLeaseCost : row.equityCashflow,
      landlordCo2CostAvoided: co2CostAvoided,
      tenantSavings: row.customerSavings - co2CostAvoided,
    };
  });

  const totalIncome = sum(years.map((year) => year.income));
  const totalLandlordCo2CostAvoided = sum(years.map((year) => year.landlordCo2CostAvoided));
  const investment = isContracting ? 0 : result.capex.netCapex;
  const ownEquity = isContracting ? 0 : result.capex.equityAmount;
  const transferPrice = isContracting ? input.transferPrice : null;

  return {
    model: input.model,
    termYears: input.horizonYears,
    investment,
    ownEquity,
    incomeYear1: years[0].income,
    totalIncome,
    landlordCo2CostAvoidedYear1: years[0].landlordCo2CostAvoided,
    totalLandlordCo2CostAvoided,
    tenantSavingsYear1: years[0].tenantSavings,
    totalTenantSavings: sum(years.map((year) => year.tenantSavings)),
    transferPrice,
    // Owner financing: income is already after debt service, so only the own funds are paid in.
    netBenefit: totalIncome + totalLandlordCo2CostAvoided - ownEquity - (transferPrice ?? 0),
    ownerIrr: isContracting ? null : result.metrics.equityIrr,
    paybackYears: isContracting ? null : result.metrics.paybackYears,
    co2SavedPerYear: result.metrics.totalCo2Saved / input.horizonYears,
    co2ReductionRate: result.metrics.co2ReductionRate,
    years,
  };
}
