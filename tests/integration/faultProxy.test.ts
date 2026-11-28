import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildScenarioInput, defaultScenarioInput } from "@/domain/inputs";
import { createFaultProxy, reconcileWithEngineBug } from "../../scripts/demo/faultProxy";

const faulty = { id: "11111111-1111-4111-8111-111111111111", name: "Faulty", input: defaultScenarioInput() };
const healthy = { id: "22222222-2222-4222-8222-222222222222", name: "Healthy", input: buildScenarioInput({ pvKwp: 400 }) };

let app: Server;
let proxy: Server;
let proxyUrl: string;
let forwardedAuth: string | undefined;

function listen(server: Server): Promise<string> {
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)),
  );
}

beforeAll(async () => {
  // Stand-in for the app: just the read endpoints the proxy needs, plus one route to check forwarding.
  app = createServer((request, response) => {
    forwardedAuth = request.headers.authorization;
    const json = (status: number, body: unknown) =>
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (request.url === "/api/scenarios") return json(200, { scenarios: [faulty, healthy] });
    const match = /^\/api\/scenarios\/([^/]+)$/.exec(request.url ?? "");
    const scenario = [faulty, healthy].find((s) => s.id === match?.[1]);
    if (scenario) return json(200, { scenario });
    if (request.url === "/api/health") return json(200, { status: "ok" });
    json(404, { error: "Not found" });
  });
  const appUrl = await listen(app);
  proxy = createFaultProxy({ appUrl, faultyScenarioId: faulty.id });
  proxyUrl = await listen(proxy);
});

afterAll(async () => {
  await new Promise((resolve) => proxy.close(resolve));
  await new Promise((resolve) => app.close(resolve));
});

describe("reconcileWithEngineBug", () => {
  it("produces real discrepancies with workbook cell addresses", () => {
    const report = reconcileWithEngineBug(defaultScenarioInput());
    expect(report.ok).toBe(false);
    expect(report.discrepancies.length).toBeGreaterThan(0);
    expect(report.discrepancies.some((d) => d.item === "heatRevenue" && /^Model!/.test(d.cell))).toBe(true);
  });
});

describe("fault proxy", () => {
  it("reports a mismatch for the faulty scenario in the run shape n8n reads", async () => {
    const response = await fetch(`${proxyUrl}/api/scenarios/${faulty.id}/reconcile?trigger=n8n`, {
      method: "POST",
      headers: { authorization: "Bearer token" },
    });
    expect(response.status).toBe(200);
    const { run } = await response.json();
    expect(run).toMatchObject({ scenarioId: faulty.id, ok: false, trigger: "n8n" });
    expect(run.discrepancyCount).toBe(run.report.discrepancies.length);
    expect(run.report.discrepancies[0]).toHaveProperty("cell");
    expect(forwardedAuth).toBe("Bearer token");
  });

  it("lets every other scenario reconcile normally", async () => {
    const response = await fetch(`${proxyUrl}/api/scenarios/${healthy.id}/reconcile`, { method: "POST" });
    const { run } = await response.json();
    expect(run.ok).toBe(true);
    expect(run.discrepancyCount).toBe(0);
  });

  it("marks exactly the faulty scenario in the daily summary", async () => {
    const summary = await (await fetch(`${proxyUrl}/api/reconcile?trigger=n8n`, { method: "POST" })).json();
    expect(summary).toMatchObject({ total: 2, failed: 1 });
    expect(summary.runs.find((r: { ok: boolean }) => !r.ok)).toMatchObject({ scenarioName: "Faulty" });
    expect(summary.runs[0]).not.toHaveProperty("report");
  });

  it("forwards every other request to the app", async () => {
    const response = await fetch(`${proxyUrl}/api/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("passes app errors through", async () => {
    const response = await fetch(`${proxyUrl}/api/scenarios/missing/reconcile`, { method: "POST" });
    expect(response.status).toBe(404);
  });
});
