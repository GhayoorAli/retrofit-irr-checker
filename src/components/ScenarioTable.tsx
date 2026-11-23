"use client";

import Link from "next/link";
import { useState } from "react";
import { MAX_COMPARE } from "@/lib/compare";
import { formatEuro, formatPercent, formatYears } from "@/lib/format";
import { buttonClass, StatusBadge } from "./ui";

export interface ScenarioTableRow {
  id: string;
  name: string;
  description: string;
  model: "contracting" | "ownerFinancing";
  netCapex: number;
  projectIrr: number | null;
  equityIrr: number | null;
  paybackYears: number | null;
  warningCount: number;
  latestRun: { ok: boolean; discrepancyCount: number; createdAt: string } | null;
}

const MODEL_LABELS = { contracting: "Contracting", ownerFinancing: "Owner financing" } as const;

function ExcelStatus({ run }: { run: ScenarioTableRow["latestRun"] }) {
  if (!run) return <StatusBadge status="neutral">Not checked</StatusBadge>;
  if (run.ok) return <StatusBadge status="good">Matches Excel</StatusBadge>;
  return <StatusBadge status="critical">{run.discrepancyCount} differences</StatusBadge>;
}

export function ScenarioTable({ rows }: { rows: ScenarioTableRow[] }) {
  const [selected, setSelected] = useState<string[]>([]);

  const toggle = (id: string) =>
    setSelected((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id].slice(-MAX_COMPARE)));

  return (
    <div className="rounded-lg border border-line bg-card">
      <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
        <p className="text-sm text-ink-2">
          {rows.length} scenarios · select up to {MAX_COMPARE} to compare
        </p>
        <Link
          href={`/compare?ids=${selected.join(",")}`}
          aria-disabled={selected.length < 2}
          className={`${buttonClass("primary")} ${selected.length < 2 ? "pointer-events-none opacity-50" : ""}`}
        >
          Compare {selected.length > 0 ? `(${selected.length})` : ""}
        </Link>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-ink-2">
            <tr className="border-b border-line">
              <th className="w-10 px-5 py-2.5" scope="col">
                <span className="sr-only">Select</span>
              </th>
              <th className="py-2.5 pr-4 font-medium" scope="col">Scenario</th>
              <th className="py-2.5 pr-4 font-medium" scope="col">Model</th>
              <th className="py-2.5 pr-4 text-right font-medium" scope="col">Net CAPEX</th>
              <th className="py-2.5 pr-4 text-right font-medium" scope="col">Project IRR</th>
              <th className="py-2.5 pr-4 text-right font-medium" scope="col">Equity IRR</th>
              <th className="py-2.5 pr-4 text-right font-medium" scope="col">Payback</th>
              <th className="py-2.5 pr-5 font-medium" scope="col">Excel check</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-line last:border-0 hover:bg-page">
                <td className="px-5 py-3">
                  <input
                    type="checkbox"
                    aria-label={`Select ${row.name} for comparison`}
                    checked={selected.includes(row.id)}
                    onChange={() => toggle(row.id)}
                    className="size-4 accent-[var(--accent)]"
                  />
                </td>
                <td className="py-3 pr-4">
                  <Link href={`/scenarios/${row.id}`} className="font-medium hover:underline">
                    {row.name}
                  </Link>
                  {row.description && <div className="text-xs text-ink-3">{row.description}</div>}
                  {row.warningCount > 0 && (
                    <div className="mt-1">
                      <StatusBadge status="warning">
                        {row.warningCount} plausibility {row.warningCount === 1 ? "warning" : "warnings"}
                      </StatusBadge>
                    </div>
                  )}
                </td>
                <td className="py-3 pr-4 text-ink-2">{MODEL_LABELS[row.model]}</td>
                <td className="tabular py-3 pr-4 text-right">{formatEuro(row.netCapex)}</td>
                <td className="tabular py-3 pr-4 text-right">{formatPercent(row.projectIrr)}</td>
                <td className="tabular py-3 pr-4 text-right">{formatPercent(row.equityIrr)}</td>
                <td className="tabular py-3 pr-4 text-right">{formatYears(row.paybackYears)}</td>
                <td className="py-3 pr-5">
                  <ExcelStatus run={row.latestRun} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
