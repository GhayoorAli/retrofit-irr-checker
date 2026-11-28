import { annuityPayment, irr, npv, paybackPeriod } from "./finance";
import type { ScenarioInput } from "./inputs";
import type { LineItemKey } from "./lineItems";

export interface CapexBreakdown {
  pv: number;
  battery: number;
  heatPump: number;
  container: number;
  installation: number;
  hardwareSubtotal: number;
  planning: number;
  grossCapex: number;
  subsidy: number;
  netCapex: number;
  debtAmount: number;
  equityAmount: number;
  annuity: number;
}

/** One model year. DSCR is null in years without debt service. */
export type YearRow = { year: number } & { [K in Exclude<LineItemKey, "dscr">]: number } & {
  dscr: number | null;
};

export interface ModelMetrics {
  projectIrr: number | null;
  equityIrr: number | null;
  projectNpv: number;
  equityNpv: number;
  paybackYears: number | null;
  minDscr: number | null;
  avgDscr: number | null;
  totalRevenue: number;
  totalCustomerSavings: number;
  totalCo2Saved: number;
  co2ReductionRate: number;
}

export interface ModelResult {
  capex: CapexBreakdown;
  years: YearRow[];
  /** Index 0 is year 0 (investment). */
  projectCashflows: number[];
  equityCashflows: number[];
  metrics: ModelMetrics;
}

export function computeCapex(input: ScenarioInput): CapexBreakdown {
  const pv = input.pvKwp * input.pvCostPerKwp;
  const battery = input.batteryKwh * input.batteryCostPerKwh;
  const heatPump = input.heatPumpKw * input.heatPumpCostPerKw;
  const hardwareSubtotal = pv + battery + heatPump + input.containerCost + input.installationCost;
  const planning = hardwareSubtotal * input.planningRate;
  const grossCapex = hardwareSubtotal + planning;
  const subsidy = heatPump * input.heatPumpSubsidyRate;
  const netCapex = grossCapex - subsidy;
  const debtAmount = netCapex * input.debtShare;
  const annuity = debtAmount > 0 ? annuityPayment(input.interestRate, input.loanTenorYears, debtAmount) : 0;

  return {
    pv,
    battery,
    heatPump,
    container: input.containerCost,
    installation: input.installationCost,
    hardwareSubtotal,
    planning,
    grossCapex,
    subsidy,
    netCapex,
    debtAmount,
    equityAmount: netCapex - debtAmount,
    annuity,
  };
}

/** A heat pump cannot deliver more than its rated output in every hour of the year. */
export const HOURS_PER_YEAR = 8_760;

function gridPriceBase(input: ScenarioInput): number {
  return (
    input.gridEnergyPrice +
    input.gridFee +
    input.concessionLevy +
    input.electricityTax +
    input.kwkgLevy +
    input.offshoreLevy +
    input.stromNevLevy
  );
}

interface YearContext {
  input: ScenarioInput;
  capex: CapexBreakdown;
  year: number;
  openingDebt: number;
  previousCumulative: number;
}

function computeYear({ input, capex, year, openingDebt, previousCumulative }: YearContext): YearRow {
  const t = year - 1;
  const isContracting = input.model === "contracting";
  const inflationFactor = (1 + input.inflationRate) ** t;

  // Energy balance
  // Each flow is capped by what can physically take it: the heat pump by its rated output,
  // on-site PV by what the heat pump and the tenants actually consume. The rest is exported.
  const pvYield = input.pvKwp * input.pvSpecificYield * (1 - input.pvDegradation) ** t;
  const pvUsableOnSite = pvYield * input.pvSelfConsumptionRatio;
  const hpHeat = Math.min(input.heatDemandKwh * input.heatPumpCoverage, input.heatPumpKw * HOURS_PER_YEAR);
  const hpElectricity = hpHeat / input.seasonalCop;
  const pvToHeatPump = Math.min(hpElectricity * input.hpPvShare, pvUsableOnSite);
  const pvToTenants = Math.min(pvUsableOnSite - pvToHeatPump, input.buildingElectricityKwh);
  const pvSelfConsumed = pvToHeatPump + pvToTenants;
  const pvExported = pvYield - pvSelfConsumed;
  const hpGridElectricity = hpElectricity - pvToHeatPump;

  // Prices
  const gridPrice = gridPriceBase(input) * (1 + input.electricityEscalation) ** t;
  const co2Price = input.co2PriceStart + input.co2PriceStep * t;
  // €/t × t/MWh = €/MWh; ÷ 10 converts €/MWh to ct/kWh.
  const gasPriceTotal = input.gasPrice * (1 + input.gasEscalation) ** t + (co2Price * input.gasEmissionFactor) / 10;
  const tenantPriceIndexed = input.tenantPrice * inflationFactor;
  const heatPriceIndexed = input.heatPrice * inflationFactor;

  // Revenue
  const tenantRevenue = (pvToTenants * tenantPriceIndexed) / 100;
  const feedInRevenue = (pvExported * input.feedInTariff) / 100;
  const heatRevenue = (hpHeat * heatPriceIndexed) / 100;
  const transferRevenue = isContracting && year === input.horizonYears ? input.transferPrice : 0;
  const totalRevenue = tenantRevenue + feedInRevenue + heatRevenue + transferRevenue;

  // Operating costs
  const hpElectricityCost = (hpGridElectricity * gridPrice) / 100;
  const maintenanceCost = capex.grossCapex * input.maintenanceRate * inflationFactor;
  const insuranceCost = input.insuranceCost * inflationFactor;
  const meteringCost = input.meteringCost * inflationFactor;
  const roofLeaseCost = isContracting ? input.roofLease : 0;
  const totalOpex = hpElectricityCost + maintenanceCost + insuranceCost + meteringCost + roofLeaseCost;

  // Operating result
  const operatingResult = totalRevenue - totalOpex;
  // The operator takes its share of a positive result only; a loss stays with the owner of the plant.
  const operatorFee = isContracting ? 0 : Math.max(0, operatingResult) * (1 - input.ownerYieldShare);
  const cfads = operatingResult - operatorFee;

  // Debt service
  const inTenor = year <= input.loanTenorYears && capex.debtAmount > 0;
  const interest = inTenor ? openingDebt * input.interestRate : 0;
  const debtService = inTenor ? capex.annuity : 0;
  const principal = debtService - interest;
  const closingDebt = openingDebt - principal;
  const dscr = debtService > 0 ? cfads / debtService : null;

  // Cashflow
  const projectCashflow = cfads;
  const equityCashflow = cfads - debtService;
  const cumulativeProjectCashflow = previousCumulative + projectCashflow;

  // Customer energy cost
  const boilerGas = (input.heatDemandKwh - hpHeat) / input.boilerEfficiency;
  const baselineEnergyCost =
    ((input.heatDemandKwh / input.boilerEfficiency) * gasPriceTotal) / 100 +
    (input.buildingElectricityKwh * gridPrice) / 100;
  const newEnergyCost =
    (boilerGas * gasPriceTotal) / 100 +
    (hpHeat * heatPriceIndexed) / 100 +
    (pvToTenants * tenantPriceIndexed) / 100 +
    ((input.buildingElectricityKwh - pvToTenants) * gridPrice) / 100;
  const customerSavings = baselineEnergyCost - newEnergyCost;

  // CO₂ (kWh × t/MWh ÷ 1000 = t)
  const baselineCo2 =
    ((input.heatDemandKwh / input.boilerEfficiency) * input.gasEmissionFactor) / 1000 +
    (input.buildingElectricityKwh * input.gridEmissionFactor) / 1000;
  const newCo2 =
    (boilerGas * input.gasEmissionFactor) / 1000 +
    ((input.buildingElectricityKwh - pvToTenants + hpGridElectricity) * input.gridEmissionFactor) / 1000;
  const co2Saved = baselineCo2 - newCo2;

  return {
    year,
    pvYield,
    pvSelfConsumed,
    pvExported,
    hpHeat,
    hpElectricity,
    pvToHeatPump,
    pvToTenants,
    hpGridElectricity,
    gridPrice,
    co2Price,
    gasPriceTotal,
    tenantPriceIndexed,
    heatPriceIndexed,
    tenantRevenue,
    feedInRevenue,
    heatRevenue,
    transferRevenue,
    totalRevenue,
    hpElectricityCost,
    maintenanceCost,
    insuranceCost,
    meteringCost,
    roofLeaseCost,
    totalOpex,
    operatingResult,
    operatorFee,
    cfads,
    interest,
    principal,
    debtService,
    closingDebt,
    dscr,
    projectCashflow,
    equityCashflow,
    cumulativeProjectCashflow,
    baselineEnergyCost,
    newEnergyCost,
    customerSavings,
    baselineCo2,
    newCo2,
    co2Saved,
  };
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function computeMetrics(
  input: ScenarioInput,
  years: readonly YearRow[],
  projectCashflows: readonly number[],
  equityCashflows: readonly number[],
): ModelMetrics {
  const dscrValues = years.map((row) => row.dscr).filter((value): value is number => value !== null);
  const totalBaselineCo2 = sum(years.map((row) => row.baselineCo2));
  const totalCo2Saved = sum(years.map((row) => row.co2Saved));

  return {
    projectIrr: irr(projectCashflows),
    equityIrr: irr(equityCashflows),
    projectNpv: npv(input.discountRate, projectCashflows),
    equityNpv: npv(input.discountRate, equityCashflows),
    paybackYears: paybackPeriod(projectCashflows),
    minDscr: dscrValues.length > 0 ? Math.min(...dscrValues) : null,
    avgDscr: dscrValues.length > 0 ? sum(dscrValues) / dscrValues.length : null,
    totalRevenue: sum(years.map((row) => row.totalRevenue)),
    totalCustomerSavings: sum(years.map((row) => row.customerSavings)),
    totalCo2Saved,
    co2ReductionRate: totalBaselineCo2 > 0 ? totalCo2Saved / totalBaselineCo2 : 0,
  };
}

/** Runs the full model for a validated scenario. Pure: same input, same output. */
export function runModel(input: ScenarioInput): ModelResult {
  const capex = computeCapex(input);
  const years: YearRow[] = [];
  let openingDebt = capex.debtAmount;
  let cumulative = -capex.netCapex;

  for (let year = 1; year <= input.horizonYears; year++) {
    const row = computeYear({ input, capex, year, openingDebt, previousCumulative: cumulative });
    years.push(row);
    openingDebt = row.closingDebt;
    cumulative = row.cumulativeProjectCashflow;
  }

  const projectCashflows = [-capex.netCapex, ...years.map((row) => row.projectCashflow)];
  const equityCashflows = [-capex.equityAmount, ...years.map((row) => row.equityCashflow)];

  return {
    capex,
    years,
    projectCashflows,
    equityCashflows,
    metrics: computeMetrics(input, years, projectCashflows, equityCashflows),
  };
}
