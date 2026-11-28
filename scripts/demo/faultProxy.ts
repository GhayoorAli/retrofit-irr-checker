/**
 * A reverse proxy in front of the app that simulates an engine bug for one scenario.
 *
 * n8n is pointed at this proxy during the failure demo. Every request is forwarded
 * to the app unchanged, except the two reconcile endpoints n8n calls: those are
 * answered here, with the engine fed a slightly wrong heat price for the faulty
 * scenario while the Excel reference workbook keeps the real input. The result is
 * a genuine mismatch report with real cell addresses, produced by the same
 * comparison code the app uses. Nothing is written to the database.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { ScenarioInput } from "../../src/domain/inputs";
import { runModel } from "../../src/domain/model";
import { evaluateWorkbook } from "../../src/excel/evaluate";
import { compareWithWorkbook, reconcileScenario, type ReconciliationReport } from "../../src/excel/reconcile";
import { buildReferenceWorkbook } from "../../src/excel/referenceModel";

/** The simulated bug: the engine uses a heat price this many ct/kWh too high. */
export const HEAT_PRICE_DRIFT_CT = 0.3;

interface StoredScenario {
  id: string;
  name: string;
  input: ScenarioInput;
}

/** Reconciles the scenario with the simulated bug in the engine; the workbook keeps the real input. */
export function reconcileWithEngineBug(input: ScenarioInput): ReconciliationReport {
  const { spec, layout } = buildReferenceWorkbook(input);
  const buggyEngine = runModel({ ...input, heatPrice: input.heatPrice + HEAT_PRICE_DRIFT_CT });
  return compareWithWorkbook(buggyEngine, evaluateWorkbook(spec), layout);
}

/** Same shape as the app's ReconciliationRun, marked as simulated and never stored. */
function simulatedRun(scenarioId: string, report: ReconciliationReport) {
  return {
    id: `simulated-${scenarioId}`,
    scenarioId,
    ok: report.ok,
    checkedValues: report.checkedValues,
    discrepancyCount: report.discrepancies.length + report.formulaErrors.length,
    maxAbsDifference: report.maxAbsDifference,
    trigger: "n8n" as const,
    createdAt: new Date().toISOString(),
    report,
  };
}

const RECONCILE_ONE = /^\/api\/scenarios\/([^/]+)\/reconcile$/;
const RECONCILE_ALL = /^\/api\/reconcile$/;

export interface FaultProxyOptions {
  /** Base URL of the running app, e.g. http://localhost:3000. */
  appUrl: string;
  /** Scenario that gets the simulated engine bug. All others reconcile normally. */
  faultyScenarioId: string;
}

export function createFaultProxy({ appUrl, faultyScenarioId }: FaultProxyOptions): Server {
  async function getJson<T>(path: string, request: IncomingMessage): Promise<T> {
    const response = await fetch(new URL(path, appUrl), { headers: forwardedHeaders(request) });
    if (!response.ok) throw new HttpError(response.status, await response.text());
    return (await response.json()) as T;
  }

  function reportFor(scenario: StoredScenario): ReconciliationReport {
    return scenario.id === faultyScenarioId ? reconcileWithEngineBug(scenario.input) : reconcileScenario(scenario.input);
  }

  async function route(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const { pathname } = new URL(request.url ?? "/", "http://proxy");

    if (request.method === "POST") {
      const one = RECONCILE_ONE.exec(pathname);
      if (one) {
        const { scenario } = await getJson<{ scenario: StoredScenario }>(`/api/scenarios/${one[1]}`, request);
        return sendJson(response, 200, { run: simulatedRun(scenario.id, reportFor(scenario)) });
      }
      if (RECONCILE_ALL.test(pathname)) {
        const { scenarios } = await getJson<{ scenarios: StoredScenario[] }>("/api/scenarios", request);
        const summaryRuns = scenarios.map((scenario) => {
          const { report: _report, ...run } = simulatedRun(scenario.id, reportFor(scenario));
          return { ...run, scenarioName: scenario.name };
        });
        return sendJson(response, 200, {
          total: summaryRuns.length,
          failed: summaryRuns.filter((run) => !run.ok).length,
          runs: summaryRuns,
        });
      }
    }

    await forward(request, response);
  }

  async function forward(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const hasBody = request.method !== "GET" && request.method !== "HEAD";
    const upstream = await fetch(new URL(request.url ?? "/", appUrl), {
      method: request.method,
      headers: forwardedHeaders(request),
      body: hasBody ? await readBody(request) : undefined,
      redirect: "manual",
    });
    const headers = Object.fromEntries([...upstream.headers].filter(([name]) => !HOP_BY_HOP.has(name)));
    response.writeHead(upstream.status, headers).end(Buffer.from(await upstream.arrayBuffer()));
  }

  return createServer((request, response) => {
    route(request, response).catch((error: unknown) => {
      const status = error instanceof HttpError ? error.status : 502;
      sendJson(response, status, { error: error instanceof Error ? error.message : String(error) });
    });
  });
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// fetch decodes the body itself, so encoding and length headers from upstream no longer apply.
const HOP_BY_HOP = new Set(["connection", "keep-alive", "transfer-encoding", "content-encoding", "content-length"]);

function forwardedHeaders(request: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined || name === "host" || HOP_BY_HOP.has(name)) continue;
    headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  return headers;
}

async function readBody(request: IncomingMessage): Promise<Uint8Array<ArrayBuffer>> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  // Copy into a plain ArrayBuffer-backed array, the body type fetch accepts.
  return new Uint8Array(Buffer.concat(chunks));
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}
