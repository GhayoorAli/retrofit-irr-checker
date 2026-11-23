import { asc, count, desc, eq, inArray } from "drizzle-orm";
import type { ReconciliationReport } from "@/excel/reconcile";
import { reconciliationRuns, scenarios, type ReconciliationRunRow, type ReconciliationTrigger, type ScenarioRow } from "./db/schema";
import type { Database } from "./db/types";
import type { ScenarioInput } from "@/domain/inputs";

export interface NewScenario {
  name: string;
  description: string;
  input: ScenarioInput;
}

/** Thin data access layer. Validation and business rules live in scenarioService. */
export function createScenarioRepository(db: Database) {
  return {
    async list(): Promise<ScenarioRow[]> {
      return db.select().from(scenarios).orderBy(desc(scenarios.updatedAt), asc(scenarios.name));
    },

    async findById(id: string): Promise<ScenarioRow | undefined> {
      const [row] = await db.select().from(scenarios).where(eq(scenarios.id, id));
      return row;
    },

    async findByIds(ids: string[]): Promise<ScenarioRow[]> {
      if (ids.length === 0) return [];
      return db.select().from(scenarios).where(inArray(scenarios.id, ids));
    },

    async count(): Promise<number> {
      const [{ value }] = await db.select({ value: count() }).from(scenarios);
      return value;
    },

    async insert(scenario: NewScenario): Promise<ScenarioRow> {
      const [row] = await db.insert(scenarios).values(scenario).returning();
      return row;
    },

    async insertMany(rows: NewScenario[]): Promise<ScenarioRow[]> {
      if (rows.length === 0) return [];
      return db.insert(scenarios).values(rows).returning();
    },

    async update(id: string, changes: Partial<NewScenario>): Promise<ScenarioRow | undefined> {
      const [row] = await db
        .update(scenarios)
        .set({ ...changes, updatedAt: new Date() })
        .where(eq(scenarios.id, id))
        .returning();
      return row;
    },

    async delete(id: string): Promise<boolean> {
      const deleted = await db.delete(scenarios).where(eq(scenarios.id, id)).returning({ id: scenarios.id });
      return deleted.length > 0;
    },

    async insertRun(scenarioId: string, trigger: ReconciliationTrigger, report: ReconciliationReport): Promise<ReconciliationRunRow> {
      const [row] = await db
        .insert(reconciliationRuns)
        .values({
          scenarioId,
          trigger,
          report,
          ok: report.ok,
          checkedValues: report.checkedValues,
          discrepancyCount: report.discrepancies.length + report.formulaErrors.length,
          maxAbsDifference: report.maxAbsDifference,
        })
        .returning();
      return row;
    },

    async listRuns(scenarioId: string, limit = 10): Promise<ReconciliationRunRow[]> {
      return db
        .select()
        .from(reconciliationRuns)
        .where(eq(reconciliationRuns.scenarioId, scenarioId))
        .orderBy(desc(reconciliationRuns.createdAt))
        .limit(limit);
    },

    /** Most recent run per scenario. */
    async latestRuns(): Promise<ReconciliationRunRow[]> {
      return db
        .selectDistinctOn([reconciliationRuns.scenarioId])
        .from(reconciliationRuns)
        .orderBy(reconciliationRuns.scenarioId, desc(reconciliationRuns.createdAt));
    },
  };
}

export type ScenarioRepository = ReturnType<typeof createScenarioRepository>;
