"use client";

import { fieldSpec, type NumericFieldKey } from "@/domain/inputs";
import type { ModelResult } from "@/domain/model";
import type { PlausibilityWarning } from "@/domain/plausibility";
import type { Verdict } from "@/domain/verdict";
import { formatEuro, formatNumber, formatPercent, formatYears } from "@/lib/format";
import { AnnualCashflowChart, CumulativeCashflowChart } from "../charts/CashflowCharts";
import { Card, Stat } from "../ui";

const CAPEX_ROWS: { key: keyof ModelResult["capex"]; label: string; strong?: boolean; negative?: boolean }[] = [
  { key: "pv", label: "PV" },
  { key: "battery", label: "Battery" },
  { key: "heatPump", label: "Heat pump" },
  { key: "container", label: "Technical container" },
  { key: "installation", label: "Installation" },
  { key: "planning", label: "Planning" },
  { key: "grossCapex", label: "Gross CAPEX", strong: true },
  { key: "subsidy", label: "Heat pump subsidy", negative: true },
  { key: "netCapex", label: "Net CAPEX", strong: true },
  { key: "debtAmount", label: "of which debt" },
  { key: "equityAmount", label: "of which equity" },
];

export function Overview({ result, verdict, warnings, onFocusField }: {
  result: ModelResult;
  verdict: Verdict;
  warnings: PlausibilityWarning[];
  onFocusField: (field: NumericFieldKey) => void;
}) {
  const { metrics, capex } = result;
  const firstYear = result.years[0];

  return (
    <div className="space-y-5">
      <VerdictBanner verdict={verdict} />

      {warnings.length > 0 && (
        <section aria-label="Plausibility warnings" className="rounded-lg border border-amber-300 bg-amber-50 p-4">
          <h2 className="text-sm font-semibold text-amber-950">
            <span aria-hidden>! </span>
            {warnings.length} {warnings.length === 1 ? "input looks" : "inputs look"} implausible
          </h2>
          <ul className="mt-2 space-y-1.5 text-sm text-amber-950">
            {warnings.map(({ code, message, field }) => (
              <li key={code} className="flex flex-wrap items-baseline gap-x-2">
                <span>{message}</span>
                {field && (
                  <button
                    type="button"
                    onClick={() => onFocusField(field)}
                    aria-label={`Go to input: ${fieldSpec(field).label}`}
                    className="text-xs font-medium underline underline-offset-2"
                  >
                    Go to input
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Project IRR" value={formatPercent(metrics.projectIrr, 2)} hint="before financing" />
        <Stat label="Equity IRR" value={formatPercent(metrics.equityIrr, 2)} hint="after debt service" />
        <Stat label="Project NPV" value={formatEuro(metrics.projectNpv)} hint="at the discount rate" />
        <Stat label="Payback" value={formatYears(metrics.paybackYears)} hint="simple, undiscounted" />
        <Stat
          label="Minimum DSCR"
          value={metrics.minDscr === null ? "no debt" : formatNumber(metrics.minDscr, 2)}
          hint={metrics.avgDscr === null ? undefined : `average ${formatNumber(metrics.avgDscr, 2)}`}
        />
        <Stat
          label="CO₂ reduction"
          value={formatPercent(metrics.co2ReductionRate)}
          hint={`${formatNumber(metrics.totalCo2Saved)} t over the term`}
        />
      </div>

      <Card>
        <div className="grid gap-8 lg:grid-cols-2">
          <AnnualCashflowChart result={result} />
          <CumulativeCashflowChart result={result} />
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="CAPEX">
          <table className="w-full text-sm">
            <tbody>
              {CAPEX_ROWS.map((row) => (
                <tr key={row.key} className={row.strong ? "border-t border-line font-semibold" : ""}>
                  <th scope="row" className="py-1 text-left font-[inherit] text-ink-2">
                    {row.label}
                  </th>
                  <td className="tabular py-1 text-right">{formatEuro(row.negative ? -capex[row.key] : capex[row.key])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="Year 1 at a glance">
          <table className="w-full text-sm">
            <tbody>
              {(
                [
                  ["Revenue", firstYear.totalRevenue],
                  ["Operating costs", -firstYear.totalOpex],
                  ["Operating result", firstYear.operatingResult],
                  ["Debt service", -firstYear.debtService],
                  ["Equity cashflow", firstYear.equityCashflow],
                  ["Customer savings", firstYear.customerSavings],
                ] as const
              ).map(([label, value], index) => (
                <tr key={label} className={index === 2 || index === 4 ? "border-t border-line font-semibold" : ""}>
                  <th scope="row" className="py-1 text-left font-[inherit] text-ink-2">
                    {label}
                  </th>
                  <td className="tabular py-1 text-right">{formatEuro(value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-ink-3">
            PV sold to tenants: {formatNumber(firstYear.pvToTenants)} kWh · heat pump heat: {formatNumber(firstYear.hpHeat)} kWh
          </p>
        </Card>
      </div>
    </div>
  );
}

const VERDICT_STYLES: Record<Verdict["status"], { box: string; icon: string }> = {
  good: { box: "border-green-200 bg-green-50 text-green-950", icon: "✓" },
  warning: { box: "border-amber-300 bg-amber-50 text-amber-950", icon: "!" },
  critical: { box: "border-red-200 bg-red-50 text-red-950", icon: "✕" },
};

/** The answer first: is this project viable, and which of the four checks say so. */
function VerdictBanner({ verdict }: { verdict: Verdict }) {
  const style = VERDICT_STYLES[verdict.status];
  return (
    <section aria-label="Verdict" className={`rounded-lg border p-4 ${style.box}`}>
      <h2 className="text-sm font-semibold">
        <span aria-hidden>{style.icon} </span>
        {verdict.headline}
      </h2>
      <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {verdict.checks.map((check) => (
          <li key={check.id} className="flex gap-2">
            <span aria-hidden>{check.passed ? "✓" : "✕"}</span>
            <span>
              <span className="font-medium">{check.label}:</span> <span className="sr-only">{check.passed ? "passed. " : "failed. "}</span>
              {check.detail}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
