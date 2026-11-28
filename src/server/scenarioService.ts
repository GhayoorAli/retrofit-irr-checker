import { z } from "zod";
import { scenarioInputSchema, type ScenarioInput } from "@/domain/inputs";
import { runModel, type ModelResult } from "@/domain/model";
import { computeOwnerOffer, type OwnerOffer } from "@/domain/ownerOffer";
import { checkPlausibility, type PlausibilityWarning } from "@/domain/plausibility";
import { assessProject, type Verdict } from "@/domain/verdict";
import { reconcileScenario } from "@/excel/reconcile";
import { RECONCILIATION_SCENARIOS } from "@/scenarios/reconciliationSet";
import type { ReconciliationRunRow, ReconciliationTrigger, ScenarioRow } from "./db/schema";
import { NotFoundError, StoredDataError, ValidationError } from "./errors";
import type { ScenarioChangeNotifier } from "./notifier";
import type { ScenarioRepository } from "./scenarioRepository";

const nameSchema = z.string().trim().min(1, "Name is required").max(120);
const descriptionSchema = z.string().trim().max(500);

/** Unknown keys are rejected, so a typo such as "nmae" is an error instead of a silent no-op. */
export const scenarioFieldsSchema = z.strictObject({
  name: nameSchema,
  description: descriptionSchema.default(""),
  input: scenarioInputSchema,
});

/** Written out instead of `.partial()`: the default on description would otherwise wipe it on every patch. */
export const scenarioPatchSchema = z.strictObject({
  name: nameSchema.optional(),
  description: descriptionSchema.optional(),
  input: scenarioInputSchema.optional(),
});

const idSchema = z.uuid();

export interface Scenario {
  id: string;
  name: string;
  description: string;
  input: ScenarioInput;
  createdAt: string;
  updatedAt: string;
}

export interface ReconciliationRun {
  id: string;
  scenarioId: string;
  ok: boolean;
  checkedValues: number;
  discrepancyCount: number;
  maxAbsDifference: number;
  trigger: ReconciliationTrigger;
  createdAt: string;
  report: ReconciliationRunRow["report"];
}

export interface ScenarioListItem extends Scenario {
  latestRun: Omit<ReconciliationRun, "report"> | null;
}

export interface ScenarioEvaluation {
  scenario: Scenario;
  result: ModelResult;
  warnings: PlausibilityWarning[];
  verdict: Verdict;
  ownerOffer: OwnerOffer;
}

export interface ReconcileAllSummary {
  total: number;
  failed: number;
  runs: (Omit<ReconciliationRun, "report"> & { scenarioName: string })[];
}

function toScenario(row: ScenarioRow): Scenario {
  // Stored input is re-validated on read, so a schema change never feeds the engine bad data silently.
  const input = scenarioInputSchema.safeParse(row.input);
  if (!input.success) throw new StoredDataError(`Scenario "${row.name}" has stored inputs that no longer pass validation`, input.error);
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    input: input.data,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** For lists: one unreadable row must not take the whole list or a batch run down with it. */
function readable(rows: ScenarioRow[]): Scenario[] {
  return rows.flatMap((row) => {
    try {
      return [toScenario(row)];
    } catch (error) {
      if (!(error instanceof StoredDataError)) throw error;
      console.warn(error.message);
      return [];
    }
  });
}

function toRun(row: ReconciliationRunRow): ReconciliationRun {
  return {
    id: row.id,
    scenarioId: row.scenarioId,
    ok: row.ok,
    checkedValues: row.checkedValues,
    discrepancyCount: row.discrepancyCount,
    maxAbsDifference: row.maxAbsDifference,
    trigger: row.trigger,
    createdAt: row.createdAt.toISOString(),
    report: row.report,
  };
}

function withoutReport({ report: _report, ...run }: ReconciliationRun) {
  return run;
}

function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw ValidationError.fromZod(result.error);
  return result.data;
}

export interface ScenarioServiceDeps {
  repository: ScenarioRepository;
  notify: ScenarioChangeNotifier;
}

export function createScenarioService({ repository, notify }: ScenarioServiceDeps) {
  async function requireScenario(id: string): Promise<Scenario> {
    if (!idSchema.safeParse(id).success) throw new NotFoundError("Scenario");
    const row = await repository.findById(id);
    if (!row) throw new NotFoundError("Scenario");
    return toScenario(row);
  }

  async function reconcileLoaded(scenario: Scenario, trigger: ReconciliationTrigger): Promise<ReconciliationRun> {
    const report = reconcileScenario(scenario.input);
    return toRun(await repository.insertRun(scenario.id, trigger, report));
  }

  async function reconcile(id: string, trigger: ReconciliationTrigger): Promise<ReconciliationRun> {
    return reconcileLoaded(await requireScenario(id), trigger);
  }

  return {
    async list(): Promise<ScenarioListItem[]> {
      const [rows, runs] = await Promise.all([repository.list(), repository.latestRuns()]);
      const latestByScenario = new Map(runs.map((run) => [run.scenarioId, withoutReport(toRun(run))]));
      return readable(rows).map((scenario) => ({ ...scenario, latestRun: latestByScenario.get(scenario.id) ?? null }));
    },

    get: requireScenario,

    async getMany(ids: string[]): Promise<Scenario[]> {
      const valid = ids.filter((id) => idSchema.safeParse(id).success);
      const rows = await repository.findByIds(valid);
      const byId = new Map(readable(rows).map((scenario) => [scenario.id, scenario]));
      return valid.flatMap((id) => byId.get(id) ?? []);
    },

    async create(raw: unknown): Promise<Scenario> {
      const fields = parse(scenarioFieldsSchema, raw);
      const scenario = toScenario(await repository.insert(fields));
      await notify({ event: "scenario.created", scenarioId: scenario.id, scenarioName: scenario.name, occurredAt: scenario.createdAt });
      return scenario;
    },

    async update(id: string, raw: unknown): Promise<Scenario> {
      await requireScenario(id);
      const changes = parse(scenarioPatchSchema, raw);
      const row = await repository.update(id, changes);
      if (!row) throw new NotFoundError("Scenario");
      const scenario = toScenario(row);
      await notify({ event: "scenario.updated", scenarioId: scenario.id, scenarioName: scenario.name, occurredAt: scenario.updatedAt });
      return scenario;
    },

    async remove(id: string): Promise<void> {
      await requireScenario(id);
      await repository.delete(id);
    },

    async evaluate(id: string): Promise<ScenarioEvaluation> {
      const scenario = await requireScenario(id);
      const result = runModel(scenario.input);
      return {
        scenario,
        result,
        warnings: checkPlausibility(scenario.input, result),
        verdict: assessProject(scenario.input, result),
        ownerOffer: computeOwnerOffer(scenario.input, result),
      };
    },

    reconcile,

    async reconcileAll(trigger: ReconciliationTrigger): Promise<ReconcileAllSummary> {
      const runs: ReconcileAllSummary["runs"] = [];
      for (const scenario of readable(await repository.list())) {
        const run = await reconcileLoaded(scenario, trigger);
        runs.push({ ...withoutReport(run), scenarioName: scenario.name });
      }
      return { total: runs.length, failed: runs.filter((run) => !run.ok).length, runs };
    },

    async listRuns(id: string, limit?: number): Promise<ReconciliationRun[]> {
      await requireScenario(id);
      return (await repository.listRuns(id, limit)).map(toRun);
    },

    /** Inserts the 25 reference scenarios that are not stored yet (matched by name). */
    async seedReferenceScenarios(): Promise<{ inserted: number }> {
      const existing = new Set((await repository.list()).map((row) => row.name));
      const missing = RECONCILIATION_SCENARIOS.filter((scenario) => !existing.has(scenario.name)).map(
        ({ name, description, input }) => ({ name, description, input }),
      );
      const inserted = await repository.insertMany(missing);
      return { inserted: inserted.length };
    },
  };
}

export type ScenarioService = ReturnType<typeof createScenarioService>;
