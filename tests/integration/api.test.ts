import ExcelJS from "exceljs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultScenarioInput, NUMERIC_FIELD_KEYS, scenarioInputSchema } from "@/domain/inputs";
import type { ScenarioService } from "@/server/scenarioService";
import { createTestService } from "./helpers/testDb";

/**
 * Exercises the real route handlers with Request objects. Only the composition
 * root is swapped so the handlers talk to an in-memory Postgres.
 */
let ctx: Awaited<ReturnType<typeof createTestService>>;
let currentService: ScenarioService;

vi.mock("@/server/services", () => ({
  getScenarioService: async () => currentService,
}));

// Handlers are called directly here, outside a Next.js request, where `connection()` has nothing to wait for.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

const scenariosRoute = await import("@/app/api/scenarios/route");
const scenarioRoute = await import("@/app/api/scenarios/[id]/route");
const resultRoute = await import("@/app/api/scenarios/[id]/result/route");
const reconcileRoute = await import("@/app/api/scenarios/[id]/reconcile/route");
const exportRoute = await import("@/app/api/scenarios/[id]/export/route");
const reconcileAllRoute = await import("@/app/api/reconcile/route");
const defaultsRoute = await import("@/app/api/defaults/route");

const BASE = "http://localhost/api";
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const jsonRequest = (url: string, method: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(url, { method, body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers } });

async function createViaApi(name = "Office") {
  const response = await scenariosRoute.POST(jsonRequest(`${BASE}/scenarios`, "POST", { name, input: defaultScenarioInput() }));
  return (await response.json()).scenario as { id: string; name: string };
}

beforeEach(async () => {
  ctx = await createTestService();
  currentService = ctx.service;
  vi.stubEnv("API_TOKEN", "");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await ctx.close();
});

describe("/api/scenarios", () => {
  it("creates a scenario and lists it", async () => {
    const response = await scenariosRoute.POST(jsonRequest(`${BASE}/scenarios`, "POST", { name: "Office", input: defaultScenarioInput() }));
    expect(response.status).toBe(201);

    const list = await (await scenariosRoute.GET()).json();
    expect(list.scenarios).toHaveLength(1);
    expect(list.scenarios[0].name).toBe("Office");
  });

  it("answers 400 with field issues for invalid input", async () => {
    const response = await scenariosRoute.POST(
      jsonRequest(`${BASE}/scenarios`, "POST", { name: "Bad", input: { ...defaultScenarioInput(), pvKwp: -1 } }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).issues).toEqual([expect.objectContaining({ path: "input.pvKwp" })]);
  });

  it("answers 400 for a body that is not JSON", async () => {
    const response = await scenariosRoute.POST(new Request(`${BASE}/scenarios`, { method: "POST", body: "{nope" }));
    expect(response.status).toBe(400);
  });
});

describe("API token", () => {
  beforeEach(() => {
    vi.stubEnv("API_TOKEN", "secret-token");
  });

  it("rejects writes without the token", async () => {
    const response = await scenariosRoute.POST(jsonRequest(`${BASE}/scenarios`, "POST", { name: "X", input: defaultScenarioInput() }));
    expect(response.status).toBe(401);
  });

  it("rejects a wrong token", async () => {
    const response = await scenariosRoute.POST(
      jsonRequest(`${BASE}/scenarios`, "POST", { name: "X", input: defaultScenarioInput() }, { authorization: "Bearer wrong" }),
    );
    expect(response.status).toBe(401);
  });

  it("accepts the right token", async () => {
    const response = await scenariosRoute.POST(
      jsonRequest(`${BASE}/scenarios`, "POST", { name: "X", input: defaultScenarioInput() }, { authorization: "Bearer secret-token" }),
    );
    expect(response.status).toBe(201);
  });

  it("keeps reads open", async () => {
    expect((await scenariosRoute.GET()).status).toBe(200);
  });
});

describe("/api/scenarios/[id]", () => {
  it("reads, patches and deletes a scenario", async () => {
    const { id } = await createViaApi();

    expect((await scenarioRoute.GET(new Request(`${BASE}/scenarios/${id}`), params(id))).status).toBe(200);

    const patched = await scenarioRoute.PATCH(jsonRequest(`${BASE}/scenarios/${id}`, "PATCH", { name: "Renamed" }), params(id));
    expect((await patched.json()).scenario.name).toBe("Renamed");

    const deleted = await scenarioRoute.DELETE(new Request(`${BASE}/scenarios/${id}`, { method: "DELETE" }), params(id));
    expect(deleted.status).toBe(204);
    expect((await scenarioRoute.GET(new Request(`${BASE}/scenarios/${id}`), params(id))).status).toBe(404);
  });

  it("keeps the description when only the name is patched", async () => {
    const created = await scenariosRoute.POST(
      jsonRequest(`${BASE}/scenarios`, "POST", { name: "Office", description: "Keep me", input: defaultScenarioInput() }),
    );
    const { id } = (await created.json()).scenario;

    const patched = await scenarioRoute.PATCH(jsonRequest(`${BASE}/scenarios/${id}`, "PATCH", { name: "Renamed" }), params(id));
    expect(patched.status).toBe(200);
    expect((await patched.json()).scenario).toMatchObject({ name: "Renamed", description: "Keep me" });
  });

  it("rejects unknown fields instead of ignoring them", async () => {
    const { id } = await createViaApi();
    const patched = await scenarioRoute.PATCH(jsonRequest(`${BASE}/scenarios/${id}`, "PATCH", { nmae: "Typo" }), params(id));
    expect(patched.status).toBe(400);

    const created = await scenariosRoute.POST(jsonRequest(`${BASE}/scenarios`, "POST", { name: "X", input: defaultScenarioInput(), extra: 1 }));
    expect(created.status).toBe(400);
  });

  it("answers 404 for a malformed id", async () => {
    const response = await scenarioRoute.GET(new Request(`${BASE}/scenarios/abc`), params("abc"));
    expect(response.status).toBe(404);
  });
});

describe("/api/scenarios/[id]/result", () => {
  it("returns yearly rows, metrics and warnings", async () => {
    const { id } = await createViaApi();
    const body = await (await resultRoute.GET(new Request(`${BASE}/scenarios/${id}/result`), params(id))).json();
    expect(body.result.years).toHaveLength(20);
    expect(body.result.metrics.projectIrr).toBeGreaterThan(0);
    expect(body.warnings).toEqual([]);
  });

  it("returns the verdict and the owner's view of the same case", async () => {
    const { id } = await createViaApi();
    const body = await (await resultRoute.GET(new Request(`${BASE}/scenarios/${id}/result`), params(id))).json();
    expect(body.verdict.status).toBe("good");
    expect(body.verdict.checks).toHaveLength(4);
    expect(body.ownerOffer).toMatchObject({ model: "contracting", investment: 0, termYears: 20 });
    expect(body.ownerOffer.years).toHaveLength(20);
  });
});

describe("reconciliation endpoints", () => {
  it("reconciles one scenario and tags the trigger", async () => {
    const { id } = await createViaApi();
    const response = await reconcileRoute.POST(new Request(`${BASE}/scenarios/${id}/reconcile?trigger=n8n`, { method: "POST" }), params(id));
    const { run } = await response.json();
    expect(run).toMatchObject({ ok: true, trigger: "n8n", discrepancyCount: 0 });

    const history = await (await reconcileRoute.GET(new Request(`${BASE}/scenarios/${id}/reconcile`), params(id))).json();
    expect(history.runs).toHaveLength(1);
  });

  it("falls back to the api trigger for unknown values", async () => {
    const { id } = await createViaApi();
    const response = await reconcileRoute.POST(new Request(`${BASE}/scenarios/${id}/reconcile?trigger=evil`, { method: "POST" }), params(id));
    expect((await response.json()).run.trigger).toBe("api");
  });

  it("reconciles every scenario", async () => {
    await createViaApi("A");
    await createViaApi("B");
    const response = await reconcileAllRoute.POST(new Request(`${BASE}/reconcile?trigger=n8n`, { method: "POST" }));
    expect(await response.json()).toMatchObject({ total: 2, failed: 0 });
  });
});

describe("/api/scenarios/[id]/export", () => {
  it("downloads a valid workbook", async () => {
    const { id } = await createViaApi("Office Frankfurt / Tower");
    const response = await exportRoute.GET(new Request(`${BASE}/scenarios/${id}/export`), params(id));

    expect(response.headers.get("content-type")).toContain("spreadsheetml");
    expect(response.headers.get("content-disposition")).toContain('filename="office-frankfurt-tower-reference-model.xlsx"');

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load((await response.arrayBuffer()) as ExcelJS.Buffer);
    expect(workbook.getWorksheet("Model")).toBeDefined();
  });
});

describe("/api/defaults", () => {
  it("returns a complete, valid default input", async () => {
    const body = await defaultsRoute.GET().json();
    expect(scenarioInputSchema.safeParse(body.input).success).toBe(true);
    expect(body.input).toEqual(defaultScenarioInput());
    expect(body.businessModels).toEqual(["contracting", "ownerFinancing"]);
  });

  it("describes the unit and allowed range of every field", async () => {
    const { fields } = await defaultsRoute.GET().json();
    expect(Object.keys(fields)).toEqual(NUMERIC_FIELD_KEYS);
    expect(fields.seasonalCop).toEqual({ label: "Jahresarbeitszahl (seasonal COP)", group: "system", unit: "factor", min: 1, max: 7, integer: false });
    expect(fields.horizonYears.integer).toBe(true);
  });

  it("supports the Heatload Yield Modeller flow: defaults + sizing overrides → new scenario", async () => {
    const { input } = await defaultsRoute.GET().json();
    const sizing = { pvKwp: 640, pvSpecificYield: 905, pvSelfConsumptionRatio: 0.74, heatPumpKw: 310, heatPumpCoverage: 0.91, seasonalCop: 3.1 };

    const response = await scenariosRoute.POST(
      jsonRequest(`${BASE}/scenarios`, "POST", { name: "Office Frankfurt 3 – sized", input: { ...input, ...sizing } }),
    );

    expect(response.status).toBe(201);
    expect((await response.json()).scenario.input).toMatchObject(sizing);
  });
});
