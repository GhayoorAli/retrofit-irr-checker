/**
 * A reconciliation result only speaks for the scenario as it was when the check
 * ran. Once the scenario is saved again, the result is out of date until the
 * next check.
 */
export type ReconciliationStatus = "unchecked" | "outdated" | "matches" | "differs";

export function reconciliationStatus(
  run: { ok: boolean; createdAt: string } | null,
  scenarioUpdatedAt: string | null,
): ReconciliationStatus {
  if (!run) return "unchecked";
  if (scenarioUpdatedAt !== null && Date.parse(run.createdAt) < Date.parse(scenarioUpdatedAt)) return "outdated";
  return run.ok ? "matches" : "differs";
}
