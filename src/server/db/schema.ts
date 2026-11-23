import { boolean, doublePrecision, integer, jsonb, pgTable, text, timestamp, uuid, index } from "drizzle-orm/pg-core";
import type { ScenarioInput } from "@/domain/inputs";
import type { ReconciliationReport } from "@/excel/reconcile";

export const scenarios = pgTable("scenarios", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  /** Validated with scenarioInputSchema before every write. */
  input: jsonb("input").$type<ScenarioInput>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const RECONCILIATION_TRIGGERS = ["manual", "api", "n8n", "seed"] as const;
export type ReconciliationTrigger = (typeof RECONCILIATION_TRIGGERS)[number];

export const reconciliationRuns = pgTable(
  "reconciliation_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    scenarioId: uuid("scenario_id")
      .notNull()
      .references(() => scenarios.id, { onDelete: "cascade" }),
    ok: boolean("ok").notNull(),
    checkedValues: integer("checked_values").notNull(),
    discrepancyCount: integer("discrepancy_count").notNull(),
    maxAbsDifference: doublePrecision("max_abs_difference").notNull(),
    trigger: text("trigger").$type<ReconciliationTrigger>().notNull(),
    report: jsonb("report").$type<ReconciliationReport>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("reconciliation_runs_scenario_created_idx").on(table.scenarioId, table.createdAt)],
);

export type ScenarioRow = typeof scenarios.$inferSelect;
export type ReconciliationRunRow = typeof reconciliationRuns.$inferSelect;
