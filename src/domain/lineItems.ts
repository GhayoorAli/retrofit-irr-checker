/**
 * Every yearly row the model produces, in display order. The `formula` text is
 * shown in the UI ("why is this number what it is?") and documents the
 * calculation rule in plain language. `t` is the year index starting at 0 for
 * year 1.
 */

export const LINE_ITEM_SECTIONS = [
  { id: "energy", label: "Energy balance" },
  { id: "prices", label: "Prices" },
  { id: "revenue", label: "Revenue" },
  { id: "opex", label: "Operating costs" },
  { id: "result", label: "Operating result" },
  { id: "debt", label: "Debt service" },
  { id: "cashflow", label: "Cashflow" },
  { id: "customer", label: "Customer energy cost" },
  { id: "co2", label: "CO₂" },
] as const;
export type LineItemSection = (typeof LINE_ITEM_SECTIONS)[number]["id"];

export type LineItemUnit = "kWh" | "ct/kWh" | "€/t" | "€" | "t" | "x";

export interface LineItemSpec {
  label: string;
  section: LineItemSection;
  unit: LineItemUnit;
  formula: string;
}

export const LINE_ITEMS = {
  // Energy balance
  pvYield: { label: "PV generation", section: "energy", unit: "kWh", formula: "pvKwp × pvSpecificYield × (1 − pvDegradation)^t" },
  pvSelfConsumed: { label: "PV used on site", section: "energy", unit: "kWh", formula: "pvToHeatPump + pvToTenants" },
  pvExported: { label: "PV exported to grid", section: "energy", unit: "kWh", formula: "pvYield − pvSelfConsumed" },
  hpHeat: { label: "Heat from heat pump", section: "energy", unit: "kWh", formula: "MIN(heatDemandKwh × heatPumpCoverage, heatPumpKw × 8,760 h)" },
  hpElectricity: { label: "Heat pump electricity", section: "energy", unit: "kWh", formula: "hpHeat ÷ seasonalCop" },
  pvToHeatPump: { label: "PV to heat pump", section: "energy", unit: "kWh", formula: "MIN(hpElectricity × hpPvShare, pvYield × pvSelfConsumptionRatio)" },
  pvToTenants: { label: "PV sold to tenants", section: "energy", unit: "kWh", formula: "MIN(pvYield × pvSelfConsumptionRatio − pvToHeatPump, tenant demand)" },
  hpGridElectricity: { label: "Heat pump electricity from grid", section: "energy", unit: "kWh", formula: "hpElectricity − pvToHeatPump" },

  // Prices
  gridPrice: { label: "Grid electricity price", section: "prices", unit: "ct/kWh", formula: "(energy price + Netzentgelt + Konzessionsabgabe + Stromsteuer + KWKG + Offshore + §19 StromNEV) × (1 + electricityEscalation)^t" },
  co2Price: { label: "CO₂ price", section: "prices", unit: "€/t", formula: "co2PriceStart + co2PriceStep × t" },
  gasPriceTotal: { label: "Gas price incl. CO₂", section: "prices", unit: "ct/kWh", formula: "gasPrice × (1 + gasEscalation)^t + co2Price × gasEmissionFactor ÷ 10" },
  tenantPriceIndexed: { label: "Tenant electricity price", section: "prices", unit: "ct/kWh", formula: "tenantPrice × (1 + inflationRate)^t" },
  heatPriceIndexed: { label: "Heat price", section: "prices", unit: "ct/kWh", formula: "heatPrice × (1 + inflationRate)^t" },

  // Revenue
  tenantRevenue: { label: "Tenant electricity revenue", section: "revenue", unit: "€", formula: "pvToTenants × tenantPriceIndexed ÷ 100" },
  feedInRevenue: { label: "Feed-in revenue", section: "revenue", unit: "€", formula: "pvExported × feedInTariff ÷ 100" },
  heatRevenue: { label: "Heat revenue", section: "revenue", unit: "€", formula: "hpHeat × heatPriceIndexed ÷ 100" },
  transferRevenue: { label: "Transfer to owner", section: "revenue", unit: "€", formula: "transferPrice in the last year, contracting only" },
  totalRevenue: { label: "Total revenue", section: "revenue", unit: "€", formula: "tenant + feed-in + heat + transfer revenue" },

  // Operating costs
  hpElectricityCost: { label: "Heat pump grid electricity", section: "opex", unit: "€", formula: "hpGridElectricity × gridPrice ÷ 100" },
  maintenanceCost: { label: "Maintenance", section: "opex", unit: "€", formula: "grossCapex × maintenanceRate × (1 + inflationRate)^t" },
  insuranceCost: { label: "Insurance", section: "opex", unit: "€", formula: "insuranceCost × (1 + inflationRate)^t" },
  meteringCost: { label: "Metering and billing", section: "opex", unit: "€", formula: "meteringCost × (1 + inflationRate)^t" },
  roofLeaseCost: { label: "Roof lease (Pacht)", section: "opex", unit: "€", formula: "roofLease, fixed nominal, contracting only" },
  totalOpex: { label: "Total operating costs", section: "opex", unit: "€", formula: "sum of operating costs" },

  // Operating result
  operatingResult: { label: "Operating result", section: "result", unit: "€", formula: "totalRevenue − totalOpex" },
  operatorFee: { label: "re-green operator share", section: "result", unit: "€", formula: "owner financing: MAX(0, operatingResult) × (1 − ownerYieldShare); contracting: 0" },
  cfads: { label: "Cashflow available for debt service", section: "result", unit: "€", formula: "operatingResult − operatorFee" },

  // Debt service
  interest: { label: "Interest", section: "debt", unit: "€", formula: "opening debt × interestRate, within loan tenor" },
  principal: { label: "Principal repayment", section: "debt", unit: "€", formula: "debtService − interest" },
  debtService: { label: "Debt service (annuity)", section: "debt", unit: "€", formula: "annuity on debt amount over loanTenorYears" },
  closingDebt: { label: "Debt at year end", section: "debt", unit: "€", formula: "opening debt − principal" },
  dscr: { label: "DSCR", section: "debt", unit: "x", formula: "cfads ÷ debtService (empty after the loan is repaid)" },

  // Cashflow
  projectCashflow: { label: "Project cashflow", section: "cashflow", unit: "€", formula: "cfads (year 0: −netCapex)" },
  equityCashflow: { label: "Equity cashflow", section: "cashflow", unit: "€", formula: "cfads − debtService (year 0: −equity)" },
  cumulativeProjectCashflow: { label: "Cumulative project cashflow", section: "cashflow", unit: "€", formula: "previous cumulative + projectCashflow" },

  // Customer energy cost
  baselineEnergyCost: { label: "Energy cost without retrofit", section: "customer", unit: "€", formula: "heatDemand ÷ boilerEfficiency × gasPriceTotal ÷ 100 + tenant demand × gridPrice ÷ 100" },
  newEnergyCost: { label: "Energy cost with retrofit", section: "customer", unit: "€", formula: "boiler gas + heat bought + PV bought + remaining grid electricity" },
  customerSavings: { label: "Customer savings", section: "customer", unit: "€", formula: "baselineEnergyCost − newEnergyCost" },

  // CO₂
  baselineCo2: { label: "CO₂ without retrofit", section: "co2", unit: "t", formula: "heatDemand ÷ boilerEfficiency × gasEF ÷ 1000 + tenant demand × gridEF ÷ 1000" },
  newCo2: { label: "CO₂ with retrofit", section: "co2", unit: "t", formula: "boiler gas × gasEF ÷ 1000 + (tenant demand − pvToTenants + hpGridElectricity) × gridEF ÷ 1000" },
  co2Saved: { label: "CO₂ saved", section: "co2", unit: "t", formula: "baselineCo2 − newCo2" },
} as const satisfies Record<string, LineItemSpec>;

export type LineItemKey = keyof typeof LINE_ITEMS;
export const LINE_ITEM_KEYS = Object.keys(LINE_ITEMS) as LineItemKey[];
