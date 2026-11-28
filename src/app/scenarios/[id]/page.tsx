import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ScenarioWorkspace } from "@/components/workspace/ScenarioWorkspace";
import { NotFoundError } from "@/server/errors";
import { getScenarioService } from "@/server/services";

async function LoadedWorkspace({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const service = await getScenarioService();

  const loaded = await Promise.all([service.get(id), service.listRuns(id, 1)]).catch((error: unknown) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const [scenario, runs] = loaded;

  return (
    <ScenarioWorkspace
      key={scenario.id}
      scenario={{ id: scenario.id, name: scenario.name, description: scenario.description, input: scenario.input, updatedAt: scenario.updatedAt }}
      latestRun={runs[0] ?? null}
    />
  );
}

export default function ScenarioPage({ params }: PageProps<"/scenarios/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg border border-line bg-card" />}>
      <LoadedWorkspace params={params} />
    </Suspense>
  );
}
