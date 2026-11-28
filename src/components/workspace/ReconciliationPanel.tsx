"use client";

import { useState, useTransition } from "react";
import { reconcileScenarioAction } from "@/app/actions";
import type { ReconciliationRun } from "@/server/scenarioService";
import { formatNumber } from "@/lib/format";
import { reconciliationStatus } from "@/lib/reconciliationStatus";
import { Button, Card, StatusBadge, buttonClass } from "../ui";

const MAX_LISTED = 50;

export function ReconciliationPanel({ scenarioId, initialRun, isDirty, scenarioUpdatedAt }: {
  scenarioId: string;
  initialRun: ReconciliationRun | null;
  isDirty: boolean;
  scenarioUpdatedAt: string | null;
}) {
  const [run, setRun] = useState(initialRun);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const reconcile = () =>
    startTransition(async () => {
      setError(null);
      try {
        setRun(await reconcileScenarioAction(scenarioId));
      } catch {
        setError("The reconciliation could not run. Try again.");
      }
    });

  return (
    <div className="space-y-5">
      <Card
        title="Excel reference model"
        actions={
          <div className="flex gap-2">
            <a href={`/api/scenarios/${scenarioId}/export`} className={buttonClass()} download>
              Download .xlsx
            </a>
            <Button variant="primary" onClick={reconcile} disabled={pending || isDirty}>
              {pending ? "Reconciling…" : "Reconcile now"}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-ink-2">
          The workbook rebuilds every calculation as live Excel formulas, written independently of the app&apos;s engine. Reconciling evaluates
          the workbook and compares every CAPEX item, every yearly line item and every metric with the engine. Values must agree to the cent
          (ratios to 10⁻⁸).
        </p>
        {isDirty && (
          <p className="mt-3 text-sm text-amber-900">
            <span aria-hidden>! </span>You have unsaved changes. Reconciliation runs on the saved scenario, so save first.
          </p>
        )}
        {error && <p className="mt-3 text-sm text-critical">{error}</p>}
      </Card>

      {run ? (
        <RunResult run={run} outdated={reconciliationStatus(run, scenarioUpdatedAt) === "outdated"} />
      ) : (
        <p className="text-sm text-ink-2">This scenario has not been reconciled yet.</p>
      )}
    </div>
  );
}

function RunResult({ run, outdated }: { run: ReconciliationRun; outdated: boolean }) {
  const { report } = run;
  return (
    <Card
      title={
        <span className="flex items-center gap-3">
          Last run
          {outdated ? (
            <StatusBadge status="warning">Out of date</StatusBadge>
          ) : run.ok ? (
            <StatusBadge status="good">Matches Excel</StatusBadge>
          ) : (
            <StatusBadge status="critical">{run.discrepancyCount} differences</StatusBadge>
          )}
        </span>
      }
      actions={<span className="text-xs text-ink-3">{new Date(run.createdAt).toLocaleString("en-GB")} · {run.trigger}</span>}
    >
      {outdated && (
        <p className="mb-4 text-sm text-amber-900">
          <span aria-hidden>! </span>The scenario was saved after this check. Reconcile again to confirm the current inputs.
        </p>
      )}
      <dl className="grid grid-cols-3 gap-4 text-sm">
        <div>
          <dt className="text-xs text-ink-2">Values compared</dt>
          <dd className="tabular font-semibold">{formatNumber(run.checkedValues)}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-2">Largest difference</dt>
          <dd className="tabular font-semibold">{run.maxAbsDifference.toExponential(2)}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-2">Formula errors</dt>
          <dd className="tabular font-semibold">{report.formulaErrors.length}</dd>
        </div>
      </dl>

      {report.formulaErrors.length > 0 && (
        <ul className="mt-4 list-disc pl-5 font-mono text-xs text-critical">
          {report.formulaErrors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}

      {report.discrepancies.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-ink-2">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-medium">Cell</th>
                <th className="py-2 pr-3 font-medium">Item</th>
                <th className="py-2 pr-3 text-right font-medium">Engine</th>
                <th className="py-2 pr-3 text-right font-medium">Excel</th>
                <th className="py-2 text-right font-medium">Difference</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {report.discrepancies.slice(0, MAX_LISTED).map((d) => (
                <tr key={d.cell} className="border-b border-line/60">
                  <td className="py-1.5 pr-3 font-mono">{d.cell}</td>
                  <td className="py-1.5 pr-3">
                    {d.item}
                    {d.year !== undefined && ` (year ${d.year})`}
                  </td>
                  <td className="py-1.5 pr-3 text-right">{d.engine ?? "—"}</td>
                  <td className="py-1.5 pr-3 text-right">{d.excel ?? "—"}</td>
                  <td className="py-1.5 text-right">{d.difference ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {report.discrepancies.length > MAX_LISTED && (
            <p className="mt-2 text-xs text-ink-3">Showing the first {MAX_LISTED} of {report.discrepancies.length}.</p>
          )}
        </div>
      )}
    </Card>
  );
}
