import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { checkPlausibility } from "@/domain/plausibility";
import { runModel } from "@/domain/model";
import { assessProject } from "@/domain/verdict";
import { ScenarioTable, type ScenarioTableRow } from "@/components/ScenarioTable";
import { SubmitButton } from "@/components/SubmitButton";
import { buttonClass, PageHeader } from "@/components/ui";
import { getScenarioService } from "@/server/services";
import { reconcileAllAction, seedReferenceScenariosAction } from "./actions";

async function ScenarioList() {
  await connection();
  const service = await getScenarioService();
  const scenarios = await service.list();

  if (scenarios.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-line bg-card px-6 py-14 text-center">
        <h2 className="font-semibold">No scenarios yet</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-ink-2">
          Load the 25 reference scenarios that are reconciled against the Excel model, or start from the default office building.
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <form action={seedReferenceScenariosAction}>
            <SubmitButton pendingLabel="Loading…" variant="primary">
              Load 25 reference scenarios
            </SubmitButton>
          </form>
          <Link href="/scenarios/new" className={buttonClass()}>
            New scenario
          </Link>
        </div>
      </div>
    );
  }

  const rows: ScenarioTableRow[] = scenarios.map((scenario) => {
    const result = runModel(scenario.input);
    return {
      id: scenario.id,
      name: scenario.name,
      description: scenario.description,
      model: scenario.input.model,
      netCapex: result.capex.netCapex,
      projectIrr: result.metrics.projectIrr,
      equityIrr: result.metrics.equityIrr,
      paybackYears: result.metrics.paybackYears,
      warningCount: checkPlausibility(scenario.input, result).length,
      verdict: assessProject(scenario.input, result).status,
      latestRun: scenario.latestRun,
      updatedAt: scenario.updatedAt,
    };
  });

  return <ScenarioTable rows={rows} />;
}

export default function HomePage() {
  return (
    <>
      <PageHeader
        title="Scenarios"
        description="20-year business cases for heat pump, PV and battery retrofits. Every scenario can be reconciled against the Excel reference model to the cent."
        actions={
          <>
            <form action={seedReferenceScenariosAction}>
              <SubmitButton pendingLabel="Loading…">Load reference scenarios</SubmitButton>
            </form>
            <form action={reconcileAllAction}>
              <SubmitButton pendingLabel="Reconciling…">Reconcile all with Excel</SubmitButton>
            </form>
            <Link href="/scenarios/new" className={buttonClass("primary")}>
              New scenario
            </Link>
          </>
        }
      />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg border border-line bg-card" />}>
        <ScenarioList />
      </Suspense>
    </>
  );
}
