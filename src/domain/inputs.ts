import { z } from "zod";

/**
 * Single source of truth for every scenario input.
 *
 * The registry drives the validation schema, the scenario editor form and the
 * Inputs sheet of the Excel reference model, so an input is defined exactly once.
 *
 * Units:
 * - "ratio" values are stored as fractions (0.02 = 2 %) and shown as percent in the UI.
 * - "ct/kWh" prices are stored in euro cents, matching how German tariffs are quoted.
 */

export const BUSINESS_MODELS = ["contracting", "ownerFinancing"] as const;
export type BusinessModel = (typeof BUSINESS_MODELS)[number];

export const INPUT_GROUPS = [
  { id: "general", label: "General" },
  { id: "system", label: "System sizing" },
  { id: "capex", label: "CAPEX" },
  { id: "opex", label: "OPEX" },
  { id: "electricity", label: "Grid electricity price" },
  { id: "heat", label: "Gas and CO₂" },
  { id: "revenue", label: "Revenue" },
  { id: "financing", label: "Business model and financing" },
] as const;
export type InputGroupId = (typeof INPUT_GROUPS)[number]["id"];

export type InputUnit =
  | "years"
  | "ratio"
  | "kWp"
  | "kWh"
  | "kWh/a"
  | "kWh/kWp"
  | "kW"
  | "€"
  | "€/a"
  | "€/kWp"
  | "€/kWh"
  | "€/kW"
  | "ct/kWh"
  | "€/t"
  | "€/t per year"
  | "t/MWh"
  | "factor";

export interface NumericFieldSpec {
  label: string;
  group: InputGroupId;
  unit: InputUnit;
  defaultValue: number;
  min: number;
  max: number;
  integer?: boolean;
  help?: string;
}

/**
 * Defaults describe an 8,500 m² BGF office building, sized after the examples
 * published on re-green.tech. Tariff components are indicative 2026 values for
 * a commercial customer and must be checked before using a result for real.
 */
export const NUMERIC_FIELDS = {
  // General
  horizonYears: { label: "Contract term", group: "general", unit: "years", defaultValue: 20, min: 1, max: 30, integer: true },
  inflationRate: { label: "Inflation (indexes OPEX and sale prices)", group: "general", unit: "ratio", defaultValue: 0.02, min: 0, max: 0.15 },
  discountRate: { label: "Discount rate for NPV", group: "general", unit: "ratio", defaultValue: 0.05, min: 0, max: 0.3 },

  // System sizing
  pvKwp: { label: "PV capacity", group: "system", unit: "kWp", defaultValue: 800, min: 0, max: 20_000 },
  pvSpecificYield: { label: "PV specific yield", group: "system", unit: "kWh/kWp", defaultValue: 900, min: 0, max: 1_400 },
  pvDegradation: { label: "PV degradation per year", group: "system", unit: "ratio", defaultValue: 0.005, min: 0, max: 0.05 },
  pvSelfConsumptionRatio: { label: "PV self-consumption ratio", group: "system", unit: "ratio", defaultValue: 0.7, min: 0, max: 1, help: "Share of PV generation used inside the building (tenants and heat pump). The rest is exported." },
  batteryKwh: { label: "Battery capacity", group: "system", unit: "kWh", defaultValue: 300, min: 0, max: 20_000 },
  heatDemandKwh: { label: "Annual heat demand", group: "system", unit: "kWh/a", defaultValue: 850_000, min: 0, max: 50_000_000 },
  heatPumpKw: { label: "Heat pump thermal capacity", group: "system", unit: "kW", defaultValue: 250, min: 0, max: 10_000 },
  heatPumpCoverage: { label: "Heat pump share of annual heat", group: "system", unit: "ratio", defaultValue: 0.9, min: 0, max: 1, help: "Bivalent operation: the existing boiler covers the remaining peak load." },
  seasonalCop: { label: "Jahresarbeitszahl (seasonal COP)", group: "system", unit: "factor", defaultValue: 3.4, min: 1, max: 7 },
  hpPvShare: { label: "Share of heat pump power from own PV", group: "system", unit: "ratio", defaultValue: 0.4, min: 0, max: 1 },
  buildingElectricityKwh: { label: "Tenant electricity demand", group: "system", unit: "kWh/a", defaultValue: 600_000, min: 0, max: 50_000_000 },

  // CAPEX
  pvCostPerKwp: { label: "PV cost", group: "capex", unit: "€/kWp", defaultValue: 800, min: 0, max: 5_000 },
  batteryCostPerKwh: { label: "Battery cost", group: "capex", unit: "€/kWh", defaultValue: 300, min: 0, max: 3_000 },
  heatPumpCostPerKw: { label: "Heat pump cost", group: "capex", unit: "€/kW", defaultValue: 800, min: 0, max: 5_000 },
  containerCost: { label: "Prefabricated technical container", group: "capex", unit: "€", defaultValue: 80_000, min: 0, max: 5_000_000 },
  installationCost: { label: "Installation and grid connection", group: "capex", unit: "€", defaultValue: 100_000, min: 0, max: 10_000_000 },
  planningRate: { label: "Planning share of hardware cost", group: "capex", unit: "ratio", defaultValue: 0.08, min: 0, max: 0.5 },
  heatPumpSubsidyRate: { label: "Subsidy on heat pump cost", group: "capex", unit: "ratio", defaultValue: 0.3, min: 0, max: 0.7 },

  // OPEX
  maintenanceRate: { label: "Maintenance per year (share of gross CAPEX)", group: "opex", unit: "ratio", defaultValue: 0.01, min: 0, max: 0.1 },
  insuranceCost: { label: "Insurance", group: "opex", unit: "€/a", defaultValue: 4_000, min: 0, max: 1_000_000 },
  meteringCost: { label: "Metering and billing", group: "opex", unit: "€/a", defaultValue: 3_000, min: 0, max: 1_000_000 },
  roofLease: { label: "Roof lease (Pacht) paid to owner, contracting only", group: "opex", unit: "€/a", defaultValue: 12_000, min: 0, max: 1_000_000 },

  // Grid electricity price components (net, excl. VAT)
  gridEnergyPrice: { label: "Energy price", group: "electricity", unit: "ct/kWh", defaultValue: 12, min: 0, max: 100 },
  gridFee: { label: "Netzentgelt (energy component)", group: "electricity", unit: "ct/kWh", defaultValue: 7.5, min: 0, max: 50 },
  concessionLevy: { label: "Konzessionsabgabe", group: "electricity", unit: "ct/kWh", defaultValue: 0.11, min: 0, max: 5 },
  electricityTax: { label: "Stromsteuer", group: "electricity", unit: "ct/kWh", defaultValue: 2.05, min: 0, max: 5 },
  kwkgLevy: { label: "KWKG-Umlage", group: "electricity", unit: "ct/kWh", defaultValue: 0.446, min: 0, max: 5 },
  offshoreLevy: { label: "Offshore-Netzumlage", group: "electricity", unit: "ct/kWh", defaultValue: 0.941, min: 0, max: 5 },
  stromNevLevy: { label: "§19 StromNEV-Umlage", group: "electricity", unit: "ct/kWh", defaultValue: 1.559, min: 0, max: 5 },
  electricityEscalation: { label: "Grid price escalation per year", group: "electricity", unit: "ratio", defaultValue: 0.02, min: -0.1, max: 0.2 },

  // Gas and CO₂
  gasPrice: { label: "Gas price excl. CO₂", group: "heat", unit: "ct/kWh", defaultValue: 7.5, min: 0, max: 50 },
  gasEscalation: { label: "Gas price escalation per year", group: "heat", unit: "ratio", defaultValue: 0.02, min: -0.1, max: 0.2 },
  co2PriceStart: { label: "CO₂ price in year 1", group: "heat", unit: "€/t", defaultValue: 60, min: 0, max: 500 },
  co2PriceStep: { label: "CO₂ price increase per year", group: "heat", unit: "€/t per year", defaultValue: 5, min: 0, max: 100 },
  boilerEfficiency: { label: "Existing boiler efficiency", group: "heat", unit: "factor", defaultValue: 0.9, min: 0.5, max: 1.1 },
  gasEmissionFactor: { label: "Gas emission factor", group: "heat", unit: "t/MWh", defaultValue: 0.201, min: 0, max: 1 },
  gridEmissionFactor: { label: "Grid electricity emission factor", group: "heat", unit: "t/MWh", defaultValue: 0.38, min: 0, max: 1.5 },

  // Revenue
  tenantPrice: { label: "Tenant electricity price (Mieterstrom)", group: "revenue", unit: "ct/kWh", defaultValue: 15, min: 0, max: 100, help: "Indexed with inflation every year." },
  feedInTariff: { label: "Feed-in tariff for exported PV", group: "revenue", unit: "ct/kWh", defaultValue: 6, min: 0, max: 50, help: "Fixed for the whole term." },
  heatPrice: { label: "Heat supply price", group: "revenue", unit: "ct/kWh", defaultValue: 9.5, min: 0, max: 100, help: "Indexed with inflation every year." },
  transferPrice: { label: "Transfer price to owner at end of term", group: "revenue", unit: "€", defaultValue: 1, min: 0, max: 10_000_000 },

  // Business model and financing
  ownerYieldShare: { label: "Owner share of operating result (owner financing)", group: "financing", unit: "ratio", defaultValue: 0.8, min: 0, max: 1 },
  debtShare: { label: "Debt share of net CAPEX", group: "financing", unit: "ratio", defaultValue: 0.6, min: 0, max: 1 },
  interestRate: { label: "Interest rate", group: "financing", unit: "ratio", defaultValue: 0.045, min: 0, max: 0.2 },
  loanTenorYears: { label: "Loan tenor", group: "financing", unit: "years", defaultValue: 15, min: 1, max: 30, integer: true },
} as const satisfies Record<string, NumericFieldSpec>;

export type NumericFieldKey = keyof typeof NUMERIC_FIELDS;
export const NUMERIC_FIELD_KEYS = Object.keys(NUMERIC_FIELDS) as NumericFieldKey[];

/** Field spec widened to the common shape, for code that iterates over all fields. */
export function fieldSpec(key: NumericFieldKey): NumericFieldSpec {
  return NUMERIC_FIELDS[key];
}

function numberSchema(spec: NumericFieldSpec) {
  const base = spec.integer ? z.number().int() : z.number();
  return base.min(spec.min).max(spec.max);
}

const numericShape = Object.fromEntries(
  NUMERIC_FIELD_KEYS.map((key) => [key, numberSchema(fieldSpec(key))]),
) as { [K in NumericFieldKey]: z.ZodNumber };

export const TENOR_EXCEEDS_TERM_MESSAGE = "Loan tenor cannot be longer than the contract term";

export const scenarioInputSchema = z
  .object({
    model: z.enum(BUSINESS_MODELS),
    ...numericShape,
  })
  .refine((input) => input.loanTenorYears <= input.horizonYears, {
    message: TENOR_EXCEEDS_TERM_MESSAGE,
    path: ["loanTenorYears"],
  });

export type ScenarioInput = z.infer<typeof scenarioInputSchema>;

export function defaultScenarioInput(): ScenarioInput {
  const numeric = Object.fromEntries(
    NUMERIC_FIELD_KEYS.map((key) => [key, NUMERIC_FIELDS[key].defaultValue]),
  ) as Record<NumericFieldKey, number>;
  return { model: "contracting", ...numeric };
}

/** Merges a partial override onto the defaults and validates the result. */
export function buildScenarioInput(overrides: Partial<ScenarioInput> = {}): ScenarioInput {
  return scenarioInputSchema.parse({ ...defaultScenarioInput(), ...overrides });
}
