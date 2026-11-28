import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildScenarioInput, defaultScenarioInput, type ScenarioInput } from "@/domain/inputs";
import { NotFoundError, StoredDataError, ValidationError } from "@/server/errors";
import { RECONCILIATION_SCENARIOS } from "@/scenarios/reconciliationSet";
import { createTestService } from "./helpers/testDb";

let ctx: Awaited<ReturnType<typeof createTestService>>;

beforeEach(async () => {
  ctx = await createTestService();
});

afterEach(async () => {
  await ctx.close();
});

const validFields = () => ({ name: "Office Frankfurt", description: "Test building", input: defaultScenarioInput() });

describe("create and read", () => {
  it("stores a scenario and reads it back unchanged", async () => {
    const created = await ctx.service.create(validFields());
    const loaded = await ctx.service.get(created.id);
    expect(loaded).toEqual(created);
    expect(loaded.input).toEqual(defaultScenarioInput());
  });

  it("trims the name and defaults the description", async () => {
    const created = await ctx.service.create({ name: "  Hotel  ", input: defaultScenarioInput() });
    expect(created.name).toBe("Hotel");
    expect(created.description).toBe("");
  });

  it("rejects invalid inputs with field paths", async () => {
    const promise = ctx.service.create({ ...validFields(), input: { ...defaultScenarioInput(), seasonalCop: 0 } });
    await expect(promise).rejects.toBeInstanceOf(ValidationError);
    await expect(promise).rejects.toMatchObject({ issues: [{ path: "input.seasonalCop" }] });
    expect(await ctx.repository.count()).toBe(0);
  });

  it("rejects an empty name", async () => {
    await expect(ctx.service.create({ ...validFields(), name: " " })).rejects.toBeInstanceOf(ValidationError);
  });

  it("treats unknown and malformed ids as not found", async () => {
    await expect(ctx.service.get("not-a-uuid")).rejects.toBeInstanceOf(NotFoundError);
    await expect(ctx.service.get("00000000-0000-4000-8000-000000000000")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("notifies n8n about new scenarios", async () => {
    const created = await ctx.service.create(validFields());
    expect(ctx.events).toEqual([expect.objectContaining({ event: "scenario.created", scenarioId: created.id })]);
  });

  it("returns requested scenarios in the requested order and skips unknown ids", async () => {
    const a = await ctx.service.create({ ...validFields(), name: "A" });
    const b = await ctx.service.create({ ...validFields(), name: "B" });
    const result = await ctx.service.getMany([b.id, "bogus", a.id]);
    expect(result.map((s) => s.name)).toEqual(["B", "A"]);
  });
});

describe("stored rows that no longer pass validation", () => {
  // Simulates a row written before a schema change: the input is missing a field.
  async function insertBrokenRow() {
    const { pvKwp: _removed, ...incomplete } = buildScenarioInput();
    return ctx.repository.insert({ name: "Old row", description: "", input: incomplete as ScenarioInput });
  }

  it("leaves the row out of the list and of reconcile-all instead of failing everything", async () => {
    await insertBrokenRow();
    const healthy = await ctx.service.create({ name: "Healthy", input: buildScenarioInput() });

    expect((await ctx.service.list()).map((scenario) => scenario.id)).toEqual([healthy.id]);
    expect(await ctx.service.reconcileAll("api")).toMatchObject({ total: 1, failed: 0 });
  });

  it("reports the row itself as stored data needing attention", async () => {
    const broken = await insertBrokenRow();
    await expect(ctx.service.get(broken.id)).rejects.toBeInstanceOf(StoredDataError);
  });
});

describe("update and delete", () => {
  it("applies a partial update and bumps updatedAt", async () => {
    const created = await ctx.service.create(validFields());
    const updated = await ctx.service.update(created.id, { input: buildScenarioInput({ pvKwp: 1_000 }) });
    expect(updated.name).toBe(created.name);
    expect(updated.input.pvKwp).toBe(1_000);
    expect(new Date(updated.updatedAt).getTime()).toBeGreaterThanOrEqual(new Date(created.updatedAt).getTime());
  });

  it("notifies n8n about updates", async () => {
    const created = await ctx.service.create(validFields());
    await ctx.service.update(created.id, { name: "Renamed" });
    expect(ctx.events.at(-1)).toMatchObject({ event: "scenario.updated", scenarioName: "Renamed" });
  });

  it("rejects an invalid update without changing the stored scenario", async () => {
    const created = await ctx.service.create(validFields());
    await expect(ctx.service.update(created.id, { input: { ...created.input, debtShare: 2 } })).rejects.toBeInstanceOf(ValidationError);
    expect((await ctx.service.get(created.id)).input.debtShare).toBe(created.input.debtShare);
  });

  it("deletes a scenario together with its reconciliation runs", async () => {
    const created = await ctx.service.create(validFields());
    await ctx.service.reconcile(created.id, "manual");
    await ctx.service.remove(created.id);
    await expect(ctx.service.get(created.id)).rejects.toBeInstanceOf(NotFoundError);
    expect(await ctx.repository.listRuns(created.id)).toEqual([]);
  });
});

describe("evaluate", () => {
  it("runs the model and the plausibility checks", async () => {
    const created = await ctx.service.create({ ...validFields(), input: buildScenarioInput({ gridFee: 40 }) });
    const { result, warnings } = await ctx.service.evaluate(created.id);
    expect(result.years).toHaveLength(20);
    expect(warnings.map((w) => w.code)).toContain("grid-fee-high");
  });
});

describe("reconciliation", () => {
  it("stores a successful run for a scenario", async () => {
    const created = await ctx.service.create(validFields());
    const run = await ctx.service.reconcile(created.id, "manual");
    expect(run).toMatchObject({ ok: true, discrepancyCount: 0, trigger: "manual" });
    expect(run.checkedValues).toBeGreaterThan(800);
    expect(await ctx.service.listRuns(created.id)).toHaveLength(1);
  });

  it("shows the latest run in the scenario list", async () => {
    const created = await ctx.service.create(validFields());
    await ctx.service.reconcile(created.id, "manual");
    const latest = await ctx.service.reconcile(created.id, "n8n");
    const [item] = await ctx.service.list();
    expect(item.latestRun).toMatchObject({ id: latest.id, trigger: "n8n" });
    expect(item.latestRun).not.toHaveProperty("report");
  });

  it("seeds the 25 reference scenarios once and reconciles all of them", async () => {
    expect(await ctx.service.seedReferenceScenarios()).toEqual({ inserted: 25 });
    expect(await ctx.service.seedReferenceScenarios()).toEqual({ inserted: 0 });

    const summary = await ctx.service.reconcileAll("n8n");

    expect(summary.total).toBe(RECONCILIATION_SCENARIOS.length);
    expect(summary.failed).toBe(0);
    expect(summary.runs.every((run) => run.trigger === "n8n")).toBe(true);
  });
});
