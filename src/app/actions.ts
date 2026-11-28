"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { NotFoundError, ValidationError, type FieldIssue } from "@/server/errors";
import type { ReconciliationRun } from "@/server/scenarioService";
import { getScenarioService } from "@/server/services";

export type SaveResult = { ok: true; id: string; updatedAt: string } | { ok: false; issues: FieldIssue[] };

/** Creates a scenario when id is null, otherwise updates it. */
export async function saveScenarioAction(id: string | null, fields: unknown): Promise<SaveResult> {
  const service = await getScenarioService();
  try {
    const scenario = id ? await service.update(id, fields) : await service.create(fields);
    return { ok: true, id: scenario.id, updatedAt: scenario.updatedAt };
  } catch (error) {
    if (error instanceof ValidationError) return { ok: false, issues: error.issues };
    if (error instanceof NotFoundError) {
      return { ok: false, issues: [{ path: "scenario", message: "it no longer exists; it may have been deleted in another tab" }] };
    }
    throw error;
  }
}

export async function reconcileScenarioAction(id: string): Promise<ReconciliationRun> {
  const service = await getScenarioService();
  return service.reconcile(id, "manual");
}

export async function deleteScenarioAction(id: string): Promise<void> {
  const service = await getScenarioService();
  await service.remove(id);
  redirect("/");
}

export async function seedReferenceScenariosAction(): Promise<void> {
  const service = await getScenarioService();
  await service.seedReferenceScenarios();
  refresh();
}

export async function reconcileAllAction(): Promise<void> {
  const service = await getScenarioService();
  await service.reconcileAll("manual");
  refresh();
}
