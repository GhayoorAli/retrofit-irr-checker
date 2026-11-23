import { LINE_ITEM_KEYS, LINE_ITEMS } from "@/domain/lineItems";
import type { ScenarioInput } from "@/domain/inputs";
import { runModel, type CapexBreakdown, type ModelMetrics, type ModelResult } from "@/domain/model";
import { evaluateWorkbook, type EvaluatedValue, type EvaluatedWorkbook } from "./evaluate";
import { buildReferenceWorkbook, modelCellLabel, SHEETS, type ReferenceLayout } from "./referenceModel";
import { cellAddress } from "./workbookSpec";

/** Half a cent: two values agree "to the cent" when they round to the same cent. */
export const CENT_TOLERANCE = 0.005;
/** Ratios (IRR, DSCR, CO₂ share) are compared at 1e-8, i.e. 0.000001 percentage points. */
export const RATIO_TOLERANCE = 1e-8;

export interface Discrepancy {
  /** Workbook location, e.g. "Model!F12". */
  cell: string;
  item: string;
  year?: number;
  engine: number | null;
  excel: number | null;
  difference: number | null;
}

export interface ReconciliationReport {
  ok: boolean;
  checkedValues: number;
  maxAbsDifference: number;
  discrepancies: Discrepancy[];
  formulaErrors: string[];
}

const RATIO_METRICS = new Set<keyof ModelMetrics>(["projectIrr", "equityIrr", "minDscr", "avgDscr", "co2ReductionRate"]);

function asNumber(value: EvaluatedValue): number | null {
  return typeof value === "number" ? value : null;
}

interface Comparison {
  cell: string;
  item: string;
  year?: number;
  engine: number | null;
  excel: number | null;
  tolerance: number;
}

/**
 * Compares an engine result with an evaluated reference workbook.
 * Exported separately from `reconcileScenario` so tests can feed in a
 * deliberately broken result and prove that discrepancies are caught.
 */
export function compareWithWorkbook(
  result: ModelResult,
  workbook: EvaluatedWorkbook,
  layout: ReferenceLayout,
): ReconciliationReport {
  const comparisons: Comparison[] = [];

  for (const key of Object.keys(layout.capexCells) as (keyof CapexBreakdown)[]) {
    const { row, column } = layout.capexCells[key];
    comparisons.push({
      cell: `${SHEETS.capex}!${cellAddress(row, column)}`,
      item: `capex.${key}`,
      engine: result.capex[key],
      excel: asNumber(workbook.value(SHEETS.capex, row, column)),
      tolerance: CENT_TOLERANCE,
    });
  }

  for (const row of result.years) {
    for (const key of LINE_ITEM_KEYS) {
      comparisons.push({
        cell: modelCellLabel(layout, key, row.year),
        item: key,
        year: row.year,
        engine: row[key],
        excel: asNumber(workbook.value(SHEETS.model, layout.lineItemRows[key], layout.yearZeroColumn + row.year)),
        tolerance: LINE_ITEMS[key].unit === "x" ? RATIO_TOLERANCE : CENT_TOLERANCE,
      });
    }
  }

  for (const key of Object.keys(layout.metricCells) as (keyof ModelMetrics)[]) {
    const { row, column } = layout.metricCells[key];
    comparisons.push({
      cell: `${SHEETS.summary}!${cellAddress(row, column)}`,
      item: `metrics.${key}`,
      engine: result.metrics[key],
      excel: asNumber(workbook.value(SHEETS.summary, row, column)),
      tolerance: RATIO_METRICS.has(key) ? RATIO_TOLERANCE : CENT_TOLERANCE,
    });
  }

  const discrepancies: Discrepancy[] = [];
  let maxAbsDifference = 0;

  for (const { tolerance, ...comparison } of comparisons) {
    const { engine, excel } = comparison;
    if (engine === null || excel === null) {
      if (engine !== excel) discrepancies.push({ ...comparison, difference: null });
      continue;
    }
    const difference = engine - excel;
    maxAbsDifference = Math.max(maxAbsDifference, Math.abs(difference));
    if (Math.abs(difference) > tolerance) discrepancies.push({ ...comparison, difference });
  }

  const formulaErrors = workbook.errors.map((e) => `${e.sheet}!${cellAddress(e.row, e.column)}: ${e.error}`);

  return {
    ok: discrepancies.length === 0 && formulaErrors.length === 0,
    checkedValues: comparisons.length,
    maxAbsDifference,
    discrepancies,
    formulaErrors,
  };
}

/** Runs the engine and the Excel reference model for one scenario and compares every value. */
export function reconcileScenario(input: ScenarioInput): ReconciliationReport {
  const { spec, layout } = buildReferenceWorkbook(input);
  return compareWithWorkbook(runModel(input), evaluateWorkbook(spec), layout);
}
