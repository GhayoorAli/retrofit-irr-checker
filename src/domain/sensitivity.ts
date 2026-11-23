import { fieldSpec, type NumericFieldKey, type ScenarioInput } from "./inputs";
import { runModel, type ModelMetrics } from "./model";

/** Inputs that typically move a retrofit business case the most. */
export const DEFAULT_SENSITIVITY_KEYS: NumericFieldKey[] = [
  "tenantPrice",
  "heatPrice",
  "pvSpecificYield",
  "pvSelfConsumptionRatio",
  "seasonalCop",
  "pvCostPerKwp",
  "heatPumpCostPerKw",
  "gridEnergyPrice",
  "maintenanceRate",
  "inflationRate",
];

export type SensitivityMetric = Extract<keyof ModelMetrics, "projectIrr" | "equityIrr" | "projectNpv">;

export interface SensitivityRow {
  key: NumericFieldKey;
  label: string;
  lowValue: number;
  highValue: number;
  /** Metric with the input lowered / raised; null when it has no value (e.g. no IRR). */
  low: number | null;
  high: number | null;
  /** Absolute spread between low and high, used for sorting. */
  swing: number;
}

export interface SensitivityResult {
  metric: SensitivityMetric;
  base: number | null;
  delta: number;
  rows: SensitivityRow[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * One-at-a-time sensitivity: each input is moved by ±delta (relative) inside
 * its allowed range while all others stay at their scenario values. Inputs
 * that are zero are skipped because a relative change has no effect.
 */
export function sensitivity(
  input: ScenarioInput,
  { metric = "projectIrr", delta = 0.2, keys = DEFAULT_SENSITIVITY_KEYS }: { metric?: SensitivityMetric; delta?: number; keys?: NumericFieldKey[] } = {},
): SensitivityResult {
  const evaluate = (variant: ScenarioInput) => runModel(variant).metrics[metric];

  const rows = keys
    .filter((key) => input[key] !== 0)
    .map((key): SensitivityRow => {
      const spec = fieldSpec(key);
      const lowValue = clamp(input[key] * (1 - delta), spec.min, spec.max);
      const highValue = clamp(input[key] * (1 + delta), spec.min, spec.max);
      const low = evaluate({ ...input, [key]: lowValue });
      const high = evaluate({ ...input, [key]: highValue });
      const swing = low !== null && high !== null ? Math.abs(high - low) : Number.POSITIVE_INFINITY;
      return { key, label: spec.label, lowValue, highValue, low, high, swing };
    })
    .sort((a, b) => b.swing - a.swing);

  return { metric, base: evaluate(input), delta, rows };
}
