import { buildScenarioInput, type ScenarioInput } from "@/domain/inputs";

/**
 * The 25 scenarios reconciled against the Excel reference model on every test
 * run. Each one exercises a different branch of the formulas: both business
 * models, edge cases of the MIN() and IF() rules, missing debt, missing PV,
 * losses without an IRR, and short and long terms.
 */
export interface NamedScenario {
  id: string;
  name: string;
  description: string;
  input: ScenarioInput;
}

const definitions: (Omit<NamedScenario, "input"> & { overrides: Partial<ScenarioInput> })[] = [
  { id: "base-contracting", name: "Base case, contracting", description: "Default office building under contracting.", overrides: {} },
  { id: "base-owner", name: "Base case, owner financing", description: "Default office building, owner invests.", overrides: { model: "ownerFinancing" } },
  { id: "no-debt", name: "All equity", description: "No loan: DSCR must stay empty.", overrides: { debtShare: 0 } },
  { id: "full-debt", name: "100 % debt", description: "Equity cashflow starts at zero.", overrides: { debtShare: 1 } },
  { id: "zero-interest", name: "Zero-interest loan", description: "PMT with a 0 % rate.", overrides: { interestRate: 0 } },
  { id: "tenor-equals-term", name: "Loan over full term", description: "Debt service until the last year.", overrides: { loanTenorYears: 20 } },
  { id: "short-term", name: "10-year contract", description: "Shorter horizon and tenor.", overrides: { horizonYears: 10, loanTenorYears: 8 } },
  { id: "long-term", name: "25-year contract", description: "Longer horizon than the default.", overrides: { horizonYears: 25 } },
  { id: "one-year", name: "Single year", description: "Transfer and loan repayment in year 1.", overrides: { horizonYears: 1, loanTenorYears: 1 } },
  { id: "no-pv", name: "Heat pump only", description: "No PV, so no tenant electricity.", overrides: { pvKwp: 0 } },
  { id: "no-heat-pump", name: "PV only", description: "No heat pump and no heat revenue.", overrides: { heatPumpKw: 0, heatPumpCoverage: 0 } },
  { id: "small-pv", name: "Small PV", description: "PV to heat pump hits the MIN() cap.", overrides: { pvKwp: 50 } },
  { id: "no-battery", name: "No battery", description: "Lower self-consumption without storage.", overrides: { batteryKwh: 0, pvSelfConsumptionRatio: 0.45 } },
  { id: "high-co2", name: "Steep CO₂ path", description: "CO₂ price rising 15 €/t per year.", overrides: { co2PriceStart: 65, co2PriceStep: 15 } },
  { id: "no-inflation", name: "No inflation", description: "All indexation factors equal one.", overrides: { inflationRate: 0, electricityEscalation: 0, gasEscalation: 0 } },
  { id: "falling-prices", name: "Falling energy prices", description: "Negative escalation for grid and gas.", overrides: { electricityEscalation: -0.02, gasEscalation: -0.03 } },
  { id: "high-grid-fees", name: "High grid fees", description: "Netzentgelt at 14 ct/kWh.", overrides: { gridFee: 14 } },
  { id: "low-cop", name: "Poor heat pump efficiency", description: "Jahresarbeitszahl of 2.6.", overrides: { seasonalCop: 2.6 } },
  { id: "high-cop", name: "Good heat pump efficiency", description: "Jahresarbeitszahl of 4.2.", overrides: { seasonalCop: 4.2 } },
  { id: "no-subsidy", name: "No subsidy", description: "Heat pump bought without BEG funding.", overrides: { heatPumpSubsidyRate: 0 } },
  { id: "owner-high-share", name: "Owner keeps 90 %", description: "Owner financing with a 90 % share.", overrides: { model: "ownerFinancing", ownerYieldShare: 0.9 } },
  { id: "owner-no-debt", name: "Owner financing, all equity", description: "Owner pays everything from equity.", overrides: { model: "ownerFinancing", debtShare: 0 } },
  { id: "high-leverage-stress", name: "DSCR below 1", description: "Heavy debt with low tariffs.", overrides: { debtShare: 0.95, tenantPrice: 12, heatPrice: 8 } },
  { id: "loss-making", name: "Loss-making project", description: "No sale prices: no IRR, no payback.", overrides: { tenantPrice: 0, heatPrice: 0, feedInTariff: 0, transferPrice: 0 } },
  { id: "large-portfolio-site", name: "Large logistics site", description: "2 MWp PV and 600 kW heat pump.", overrides: { pvKwp: 2_000, heatPumpKw: 600, heatDemandKwh: 2_000_000, buildingElectricityKwh: 1_500_000, batteryKwh: 1_000, roofLease: 30_000 } },
];

export const RECONCILIATION_SCENARIOS: NamedScenario[] = definitions.map(({ overrides, ...meta }) => ({
  ...meta,
  input: buildScenarioInput(overrides),
}));
