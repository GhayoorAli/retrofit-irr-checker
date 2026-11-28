import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CompareChart } from "@/components/charts/CompareChart";
import { Card, PageHeader } from "@/components/ui";
import { runModel, type ModelResult } from "@/domain/model";
import { parseCompareIds, SERIES_COLORS } from "@/lib/compare";
import { formatEuro, formatNumber, formatPercent, formatYears } from "@/lib/format";
import { getScenarioService } from "@/server/services";

export const metadata = { title: "Compare scenarios · Retrofit IRR Checker" };

const ROWS: { label: string; value: (r: ModelResult) => string }[] = [
  { label: "Net CAPEX", value: (r) => formatEuro(r.capex.netCapex) },
  { label: "Equity", value: (r) => formatEuro(r.capex.equityAmount) },
  { label: "Project IRR", value: (r) => formatPercent(r.metrics.projectIrr, 2) },
  { label: "Equity IRR", value: (r) => formatPercent(r.metrics.equityIrr, 2) },
  { label: "Project NPV", value: (r) => formatEuro(r.metrics.projectNpv) },
  { label: "Payback", value: (r) => formatYears(r.metrics.paybackYears) },
  { label: "Minimum DSCR", value: (r) => (r.metrics.minDscr === null ? "no debt" : formatNumber(r.metrics.minDscr, 2)) },
  { label: "Total revenue", value: (r) => formatEuro(r.metrics.totalRevenue) },
  { label: "Customer savings", value: (r) => formatEuro(r.metrics.totalCustomerSavings) },
  { label: "CO₂ saved", value: (r) => `${formatNumber(r.metrics.totalCo2Saved)} t (${formatPercent(r.metrics.co2ReductionRate)})` },
];

async function Comparison({ searchParams }: { searchParams: Promise<{ ids?: string | string[] }> }) {
  await connection();
  const { ids } = await searchParams;
  const requested = parseCompareIds(ids);
  const service = await getScenarioService();
  const scenarios = await service.getMany(requested);

  if (scenarios.length < 2) {
    return (
      <p className="text-sm text-ink-2">
        Select at least two scenarios on the{" "}
        <Link href="/" className="underline">
          scenario list
        </Link>{" "}
        to compare them.
      </p>
    );
  }

  const results = scenarios.map((scenario) => ({ scenario, result: runModel(scenario.input) }));
  const series = results.map(({ scenario, result }) => {
    let total = 0;
    return { id: scenario.id, name: scenario.name, cumulative: result.projectCashflows.map((cf) => (total += cf)) };
  });

  return (
    <div className="space-y-5">
      <Card>
        <CompareChart series={series} />
      </Card>
      <div className="overflow-x-auto rounded-lg border border-line bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left">
              <th scope="col" className="px-5 py-3 text-xs font-medium text-ink-2">
                Metric
              </th>
              {results.map(({ scenario }, index) => (
                <th key={scenario.id} scope="col" className="px-5 py-3 text-right font-semibold">
                  <span className="inline-flex items-center gap-2">
                    <span aria-hidden className="inline-block h-0.5 w-4" style={{ background: SERIES_COLORS[index] }} />
                    <Link href={`/scenarios/${scenario.id}`} className="hover:underline">
                      {scenario.name}
                    </Link>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.label} className="border-b border-line last:border-0">
                <th scope="row" className="px-5 py-2.5 text-left font-normal text-ink-2">
                  {row.label}
                </th>
                {results.map(({ scenario, result }) => (
                  <td key={scenario.id} className="tabular px-5 py-2.5 text-right">
                    {row.value(result)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function ComparePage({ searchParams }: PageProps<"/compare">) {
  return (
    <>
      <PageHeader title="Compare scenarios" description="Side-by-side business cases, for example contracting against owner financing for the same building." />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-lg border border-line bg-card" />}>
        <Comparison searchParams={searchParams} />
      </Suspense>
    </>
  );
}
