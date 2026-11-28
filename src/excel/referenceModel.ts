import { INPUT_GROUPS, NUMERIC_FIELD_KEYS, fieldSpec, type ScenarioInput } from "@/domain/inputs";
import { LINE_ITEM_KEYS, LINE_ITEM_SECTIONS, LINE_ITEMS, type LineItemKey } from "@/domain/lineItems";
import type { CapexBreakdown, ModelMetrics } from "@/domain/model";
import {
  absoluteAddress,
  cellAddress,
  columnLetter,
  type CellSpec,
  type NamedRange,
  type NumberFormat,
  type SheetSpec,
  type WorkbookSpec,
} from "./workbookSpec";

/**
 * The Excel reference model. Every formula here is written independently of
 * src/domain/model.ts, in spreadsheet language, so that reconciling the two
 * catches mistakes in either one.
 *
 * Inputs and CAPEX totals are exposed as named ranges (in_*, cx_*) so the
 * formulas read like the calculation rules in the README.
 */

export const SHEETS = { inputs: "Inputs", capex: "Capex", model: "Model", summary: "Summary" } as const;

type CapexKey = keyof CapexBreakdown;
type MetricKey = keyof ModelMetrics;

export interface ReferenceLayout {
  horizonYears: number;
  /** Model sheet: 0-based row of each line item. */
  lineItemRows: Record<LineItemKey, number>;
  /** Model sheet: 0-based column of year 0; year y sits at yearZeroColumn + y. */
  yearZeroColumn: number;
  capexCells: Record<CapexKey, { row: number; column: number }>;
  metricCells: Record<MetricKey, { row: number; column: number }>;
}

export interface ReferenceWorkbook {
  spec: WorkbookSpec;
  layout: ReferenceLayout;
}

const inputName = (key: string) => `in_${key}`;
const capexName = (key: CapexKey) => `cx_${key}`;

// ---------------------------------------------------------------------------
// Inputs sheet
// ---------------------------------------------------------------------------

function buildInputsSheet(input: ScenarioInput, names: NamedRange[]): SheetSpec {
  const rows: CellSpec[][] = [["Key", "Input", "Value", "Unit"]];
  const boldRows = [0];
  const rowFormats: Record<number, NumberFormat> = {};
  const valueColumn = 2;

  const addInput = (key: string, label: string, value: number, unit: string, format: NumberFormat) => {
    const row = rows.length;
    rows.push([inputName(key), label, value, unit]);
    rowFormats[row] = format;
    names.push({ name: inputName(key), ref: absoluteAddress(SHEETS.inputs, row, valueColumn) });
  };

  rows.push(["", "Business model", input.model, ""]);
  addInput("isContracting", "Contracting (1) or owner financing (0)", input.model === "contracting" ? 1 : 0, "flag", "integer");

  for (const group of INPUT_GROUPS) {
    rows.push([null]);
    boldRows.push(rows.length);
    rows.push(["", group.label]);
    for (const key of NUMERIC_FIELD_KEYS) {
      const spec = fieldSpec(key);
      if (spec.group !== group.id) continue;
      const format: NumberFormat = spec.unit === "ratio" ? "percent" : spec.integer ? "integer" : "decimal";
      addInput(key, spec.label, input[key], spec.unit === "ratio" ? "%" : spec.unit, format);
    }
  }

  return { name: SHEETS.inputs, rows, rowFormats, firstValueColumn: valueColumn, boldRows, columnWidths: [26, 52, 16, 14] };
}

// ---------------------------------------------------------------------------
// Capex sheet
// ---------------------------------------------------------------------------

const CAPEX_FORMULAS: Record<CapexKey, { label: string; formula: string }> = {
  pv: { label: "PV", formula: "in_pvKwp*in_pvCostPerKwp" },
  battery: { label: "Battery", formula: "in_batteryKwh*in_batteryCostPerKwh" },
  heatPump: { label: "Heat pump", formula: "in_heatPumpKw*in_heatPumpCostPerKw" },
  container: { label: "Technical container", formula: "in_containerCost" },
  installation: { label: "Installation", formula: "in_installationCost" },
  hardwareSubtotal: { label: "Hardware subtotal", formula: "cx_pv+cx_battery+cx_heatPump+cx_container+cx_installation" },
  planning: { label: "Planning", formula: "cx_hardwareSubtotal*in_planningRate" },
  grossCapex: { label: "Gross CAPEX", formula: "cx_hardwareSubtotal+cx_planning" },
  subsidy: { label: "Heat pump subsidy", formula: "cx_heatPump*in_heatPumpSubsidyRate" },
  netCapex: { label: "Net CAPEX", formula: "cx_grossCapex-cx_subsidy" },
  debtAmount: { label: "Debt", formula: "cx_netCapex*in_debtShare" },
  equityAmount: { label: "Equity", formula: "cx_netCapex-cx_debtAmount" },
  annuity: { label: "Annuity", formula: "IF(cx_debtAmount>0,-PMT(in_interestRate,in_loanTenorYears,cx_debtAmount),0)" },
};

function buildCapexSheet(names: NamedRange[]): { sheet: SheetSpec; cells: ReferenceLayout["capexCells"] } {
  const rows: CellSpec[][] = [["Key", "Item", "€"]];
  const cells = {} as ReferenceLayout["capexCells"];
  const rowFormats: Record<number, NumberFormat> = {};
  const valueColumn = 2;

  for (const key of Object.keys(CAPEX_FORMULAS) as CapexKey[]) {
    const row = rows.length;
    const { label, formula } = CAPEX_FORMULAS[key];
    rows.push([capexName(key), label, { formula }]);
    rowFormats[row] = "money";
    cells[key] = { row, column: valueColumn };
    names.push({ name: capexName(key), ref: absoluteAddress(SHEETS.capex, row, valueColumn) });
  }

  return {
    sheet: { name: SHEETS.capex, rows, rowFormats, firstValueColumn: valueColumn, boldRows: [0], columnWidths: [22, 26, 16] },
    cells,
  };
}

// ---------------------------------------------------------------------------
// Model sheet
// ---------------------------------------------------------------------------

/** Cell references available to a yearly formula. */
interface YearRefs {
  /** Same-year cell of another line item. */
  r: (key: LineItemKey) => string;
  /** Previous-year cell of a line item. */
  p: (key: LineItemKey) => string;
  /** Year number cell (1..N). */
  year: string;
  /** Years since start (year − 1). */
  t: string;
}

const YEAR_FORMULAS: Record<LineItemKey, (refs: YearRefs) => string> = {
  // Energy balance
  pvYield: ({ t }) => `in_pvKwp*in_pvSpecificYield*(1-in_pvDegradation)^${t}`,
  pvSelfConsumed: ({ r }) => `${r("pvToHeatPump")}+${r("pvToTenants")}`,
  pvExported: ({ r }) => `${r("pvYield")}-${r("pvSelfConsumed")}`,
  hpHeat: () => `MIN(in_heatDemandKwh*in_heatPumpCoverage,in_heatPumpKw*8760)`,
  hpElectricity: ({ r }) => `${r("hpHeat")}/in_seasonalCop`,
  pvToHeatPump: ({ r }) => `MIN(${r("hpElectricity")}*in_hpPvShare,${r("pvYield")}*in_pvSelfConsumptionRatio)`,
  pvToTenants: ({ r }) => `MIN(${r("pvYield")}*in_pvSelfConsumptionRatio-${r("pvToHeatPump")},in_buildingElectricityKwh)`,
  hpGridElectricity: ({ r }) => `${r("hpElectricity")}-${r("pvToHeatPump")}`,

  // Prices
  gridPrice: ({ t }) =>
    `(in_gridEnergyPrice+in_gridFee+in_concessionLevy+in_electricityTax+in_kwkgLevy+in_offshoreLevy+in_stromNevLevy)*(1+in_electricityEscalation)^${t}`,
  co2Price: ({ t }) => `in_co2PriceStart+in_co2PriceStep*${t}`,
  gasPriceTotal: ({ r, t }) => `in_gasPrice*(1+in_gasEscalation)^${t}+${r("co2Price")}*in_gasEmissionFactor/10`,
  tenantPriceIndexed: ({ t }) => `in_tenantPrice*(1+in_inflationRate)^${t}`,
  heatPriceIndexed: ({ t }) => `in_heatPrice*(1+in_inflationRate)^${t}`,

  // Revenue
  tenantRevenue: ({ r }) => `${r("pvToTenants")}*${r("tenantPriceIndexed")}/100`,
  feedInRevenue: ({ r }) => `${r("pvExported")}*in_feedInTariff/100`,
  heatRevenue: ({ r }) => `${r("hpHeat")}*${r("heatPriceIndexed")}/100`,
  transferRevenue: ({ year }) => `IF(AND(in_isContracting=1,${year}=in_horizonYears),in_transferPrice,0)`,
  totalRevenue: ({ r }) => `${r("tenantRevenue")}+${r("feedInRevenue")}+${r("heatRevenue")}+${r("transferRevenue")}`,

  // Operating costs
  hpElectricityCost: ({ r }) => `${r("hpGridElectricity")}*${r("gridPrice")}/100`,
  maintenanceCost: ({ t }) => `cx_grossCapex*in_maintenanceRate*(1+in_inflationRate)^${t}`,
  insuranceCost: ({ t }) => `in_insuranceCost*(1+in_inflationRate)^${t}`,
  meteringCost: ({ t }) => `in_meteringCost*(1+in_inflationRate)^${t}`,
  roofLeaseCost: () => `IF(in_isContracting=1,in_roofLease,0)`,
  totalOpex: ({ r }) =>
    `${r("hpElectricityCost")}+${r("maintenanceCost")}+${r("insuranceCost")}+${r("meteringCost")}+${r("roofLeaseCost")}`,

  // Operating result
  operatingResult: ({ r }) => `${r("totalRevenue")}-${r("totalOpex")}`,
  operatorFee: ({ r }) => `IF(in_isContracting=1,0,MAX(0,${r("operatingResult")})*(1-in_ownerYieldShare))`,
  cfads: ({ r }) => `${r("operatingResult")}-${r("operatorFee")}`,

  // Debt service
  interest: ({ p, year }) => `IF(AND(${year}<=in_loanTenorYears,cx_debtAmount>0),${p("closingDebt")}*in_interestRate,0)`,
  principal: ({ r }) => `${r("debtService")}-${r("interest")}`,
  debtService: ({ year }) => `IF(AND(${year}<=in_loanTenorYears,cx_debtAmount>0),cx_annuity,0)`,
  closingDebt: ({ r, p }) => `${p("closingDebt")}-${r("principal")}`,
  dscr: ({ r }) => `IF(${r("debtService")}>0,${r("cfads")}/${r("debtService")},"")`,

  // Cashflow
  projectCashflow: ({ r }) => `${r("cfads")}`,
  equityCashflow: ({ r }) => `${r("cfads")}-${r("debtService")}`,
  cumulativeProjectCashflow: ({ r, p }) => `${p("cumulativeProjectCashflow")}+${r("projectCashflow")}`,

  // Customer energy cost
  baselineEnergyCost: ({ r }) =>
    `in_heatDemandKwh/in_boilerEfficiency*${r("gasPriceTotal")}/100+in_buildingElectricityKwh*${r("gridPrice")}/100`,
  newEnergyCost: ({ r }) =>
    `(in_heatDemandKwh-${r("hpHeat")})/in_boilerEfficiency*${r("gasPriceTotal")}/100` +
    `+${r("hpHeat")}*${r("heatPriceIndexed")}/100` +
    `+${r("pvToTenants")}*${r("tenantPriceIndexed")}/100` +
    `+(in_buildingElectricityKwh-${r("pvToTenants")})*${r("gridPrice")}/100`,
  customerSavings: ({ r }) => `${r("baselineEnergyCost")}-${r("newEnergyCost")}`,

  // CO₂
  baselineCo2: () =>
    `in_heatDemandKwh/in_boilerEfficiency*in_gasEmissionFactor/1000+in_buildingElectricityKwh*in_gridEmissionFactor/1000`,
  newCo2: ({ r }) =>
    `(in_heatDemandKwh-${r("hpHeat")})/in_boilerEfficiency*in_gasEmissionFactor/1000` +
    `+(in_buildingElectricityKwh-${r("pvToTenants")}+${r("hpGridElectricity")})*in_gridEmissionFactor/1000`,
  co2Saved: ({ r }) => `${r("baselineCo2")}-${r("newCo2")}`,
};

/** Year-0 cells: the investment and the opening loan balance. Everything else stays empty. */
const YEAR_ZERO_FORMULAS: Partial<Record<LineItemKey, string>> = {
  closingDebt: "cx_debtAmount",
  projectCashflow: "-cx_netCapex",
  equityCashflow: "-cx_equityAmount",
  cumulativeProjectCashflow: "-cx_netCapex",
};

const UNIT_FORMATS: Record<string, NumberFormat> = {
  kWh: "integer",
  "ct/kWh": "decimal",
  "€/t": "decimal",
  "€": "money",
  t: "decimal",
  x: "decimal",
};

function buildModelSheet(horizonYears: number) {
  const labelColumns = 3; // label, unit, key
  const yearZeroColumn = labelColumns;
  const lastColumn = yearZeroColumn + horizonYears;
  const yearRow = 1;
  const tRow = 2;

  const rows: CellSpec[][] = [];
  const blankYears = () => Array<CellSpec>(horizonYears + 1).fill(null);

  rows.push(["Line item", "Unit", "Key", ...Array.from({ length: horizonYears + 1 }, (_, y) => `Year ${y}`)]);
  rows.push(["Year", "", "year", ...Array.from({ length: horizonYears + 1 }, (_, y) => y)]);
  rows.push(["Years since start (t)", "", "t", null, ...Array.from({ length: horizonYears }, (_, i) => i)]);

  // Assign a row to every line item first, so formulas can reference rows further down.
  const lineItemRows = {} as Record<LineItemKey, number>;
  const sectionRows: number[] = [];
  let nextRow = rows.length;
  for (const section of LINE_ITEM_SECTIONS) {
    nextRow += 1; // blank spacer
    sectionRows.push(nextRow++);
    for (const key of LINE_ITEM_KEYS) {
      if (LINE_ITEMS[key].section === section.id) lineItemRows[key] = nextRow++;
    }
  }
  const paybackRow = nextRow + 1;

  const rowFormats: Record<number, NumberFormat> = {};
  for (const section of LINE_ITEM_SECTIONS) {
    rows.push([null]);
    rows.push([section.label]);
    for (const key of LINE_ITEM_KEYS) {
      const spec = LINE_ITEMS[key];
      if (spec.section !== section.id) continue;

      const row = lineItemRows[key];
      const cells = blankYears();
      const yearZero = YEAR_ZERO_FORMULAS[key];
      if (yearZero) cells[0] = { formula: yearZero };

      for (let year = 1; year <= horizonYears; year++) {
        const column = yearZeroColumn + year;
        const refs: YearRefs = {
          r: (other) => cellAddress(lineItemRows[other], column),
          p: (other) => cellAddress(lineItemRows[other], column - 1),
          year: cellAddress(yearRow, column),
          t: cellAddress(tRow, column),
        };
        cells[year] = { formula: YEAR_FORMULAS[key](refs) };
      }

      rows.push([spec.label, spec.unit, key, ...cells]);
      rowFormats[row] = UNIT_FORMATS[spec.unit] ?? "decimal";
    }
  }

  // Helper row for the payback period: marks the year the cumulative cashflow turns non-negative.
  rows.push([null]);
  const cumulative = lineItemRows.cumulativeProjectCashflow;
  const projectCf = lineItemRows.projectCashflow;
  const paybackCells = blankYears();
  for (let year = 1; year <= horizonYears; year++) {
    const column = yearZeroColumn + year;
    const previous = cellAddress(cumulative, column - 1);
    const current = cellAddress(cumulative, column);
    paybackCells[year] = {
      formula: `IF(AND(${previous}<0,${current}>=0),${cellAddress(1, column)}-1-${previous}/${cellAddress(projectCf, column)},"")`,
    };
  }
  rows.push(["Payback helper", "years", "paybackHelper", ...paybackCells]);
  rowFormats[paybackRow] = "decimal";

  const sheet: SheetSpec = {
    name: SHEETS.model,
    rows,
    rowFormats,
    firstValueColumn: yearZeroColumn,
    boldRows: [0, ...sectionRows],
    columnWidths: [34, 8, 26, ...Array<number>(horizonYears + 1).fill(13)],
  };

  const range = (row: number, fromYear: number) =>
    `${SHEETS.model}!${cellAddress(row, yearZeroColumn + fromYear)}:${cellAddress(row, lastColumn)}`;

  return { sheet, lineItemRows, yearZeroColumn, paybackRow, range };
}

// ---------------------------------------------------------------------------
// Summary sheet
// ---------------------------------------------------------------------------

/**
 * Excel's IRR() starts Newton's method at 10 % and gives up (#NUM!) on strongly
 * negative returns, e.g. equity during a loss-making loan period. Retrying with
 * lower guesses is the usual spreadsheet fix and keeps the workbook standalone.
 */
// Spreadsheet IRR() is Newton's method from one guess and gives up when that guess is far from the
// root. The chain covers near-total losses (-0.9 is needed by LibreOffice Calc for a one-year term
// at about -93 %, -0.95 to -0.999 for anything worse) and very high returns (1, 10, 100).
const IRR_GUESSES = [0, -0.3, -0.6, -0.9, -0.95, -0.99, -0.995, -0.999, 1, 10, 100];

function robustIrr(cashflowRange: string): string {
  const attempts = [`IRR(${cashflowRange})`, ...IRR_GUESSES.map((guess) => `IRR(${cashflowRange},${guess})`)];
  return attempts.reduceRight((fallback, attempt) => `IFERROR(${attempt},${fallback})`, `""`);
}

function buildSummarySheet(model: ReturnType<typeof buildModelSheet>) {
  const { lineItemRows: rowOf, range, paybackRow, yearZeroColumn } = model;
  const yearZero = (key: LineItemKey) => `${SHEETS.model}!${cellAddress(rowOf[key], yearZeroColumn)}`;

  const metrics: Record<MetricKey, { label: string; formula: string; format: NumberFormat }> = {
    projectIrr: { label: "Project IRR", formula: robustIrr(range(rowOf.projectCashflow, 0)), format: "percent" },
    equityIrr: { label: "Equity IRR", formula: robustIrr(range(rowOf.equityCashflow, 0)), format: "percent" },
    projectNpv: {
      label: "Project NPV",
      formula: `${yearZero("projectCashflow")}+NPV(in_discountRate,${range(rowOf.projectCashflow, 1)})`,
      format: "money",
    },
    equityNpv: {
      label: "Equity NPV",
      formula: `${yearZero("equityCashflow")}+NPV(in_discountRate,${range(rowOf.equityCashflow, 1)})`,
      format: "money",
    },
    paybackYears: {
      label: "Payback (years)",
      formula: `IF(${yearZero("projectCashflow")}>=0,0,IF(COUNT(${range(paybackRow, 1)})=0,"",MIN(${range(paybackRow, 1)})))`,
      format: "decimal",
    },
    minDscr: { label: "Minimum DSCR", formula: `IF(COUNT(${range(rowOf.dscr, 1)})=0,"",MIN(${range(rowOf.dscr, 1)}))`, format: "decimal" },
    avgDscr: { label: "Average DSCR", formula: `IF(COUNT(${range(rowOf.dscr, 1)})=0,"",AVERAGE(${range(rowOf.dscr, 1)}))`, format: "decimal" },
    totalRevenue: { label: "Total revenue", formula: `SUM(${range(rowOf.totalRevenue, 1)})`, format: "money" },
    totalCustomerSavings: { label: "Total customer savings", formula: `SUM(${range(rowOf.customerSavings, 1)})`, format: "money" },
    totalCo2Saved: { label: "Total CO₂ saved (t)", formula: `SUM(${range(rowOf.co2Saved, 1)})`, format: "decimal" },
    co2ReductionRate: {
      label: "CO₂ reduction",
      formula: `IF(SUM(${range(rowOf.baselineCo2, 1)})>0,SUM(${range(rowOf.co2Saved, 1)})/SUM(${range(rowOf.baselineCo2, 1)}),0)`,
      format: "percent",
    },
  };

  const rows: CellSpec[][] = [["Key", "Metric", "Value"]];
  const rowFormats: Record<number, NumberFormat> = {};
  const cells = {} as ReferenceLayout["metricCells"];
  const valueColumn = 2;
  for (const key of Object.keys(metrics) as MetricKey[]) {
    const row = rows.length;
    rows.push([key, metrics[key].label, { formula: metrics[key].formula }]);
    rowFormats[row] = metrics[key].format;
    cells[key] = { row, column: valueColumn };
  }

  const sheet: SheetSpec = {
    name: SHEETS.summary,
    rows,
    rowFormats,
    firstValueColumn: valueColumn,
    boldRows: [0],
    columnWidths: [22, 28, 18],
  };
  return { sheet, cells };
}

// ---------------------------------------------------------------------------

export function buildReferenceWorkbook(input: ScenarioInput): ReferenceWorkbook {
  const names: NamedRange[] = [];
  const inputs = buildInputsSheet(input, names);
  const capex = buildCapexSheet(names);
  const model = buildModelSheet(input.horizonYears);
  const summary = buildSummarySheet(model);

  return {
    spec: { sheets: [summary.sheet, inputs, capex.sheet, model.sheet], names },
    layout: {
      horizonYears: input.horizonYears,
      lineItemRows: model.lineItemRows,
      yearZeroColumn: model.yearZeroColumn,
      capexCells: capex.cells,
      metricCells: summary.cells,
    },
  };
}

/** Human-readable location of a Model sheet cell, used in discrepancy reports. */
export function modelCellLabel(layout: ReferenceLayout, key: LineItemKey, year: number): string {
  return `${SHEETS.model}!${columnLetter(layout.yearZeroColumn + year)}${layout.lineItemRows[key] + 1}`;
}
