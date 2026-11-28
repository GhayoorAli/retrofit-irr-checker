/**
 * Shows the n8n failure path live: a discrepancy email and a daily summary email in Mailpit.
 *
 *   docker compose up -d && pnpm n8n:setup && pnpm dev     (in another terminal)
 *   pnpm demo:n8n-failure [scenario name]                 default: "Base case, contracting"
 *
 * The app's numbers always match Excel, so there is nothing to report on its own.
 * This script starts a proxy (scripts/demo/faultProxy.ts) that simulates an engine
 * bug for one scenario, points n8n at it, triggers the webhook and the daily check,
 * waits for both emails and then points n8n back at the app. Nothing is stored.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createFaultProxy, HEAT_PRICE_DRIFT_CT } from "./demo/faultProxy";

// Always async: the proxy runs in this process, and a blocking call would stop it from answering n8n.
const run = promisify(execFile);

const APP_URL = process.env.APP_URL ?? "http://localhost:3000";
const N8N_URL = "http://localhost:5690";
const MAILPIT_URL = "http://localhost:8026";
const PROXY_PORT = 3300;
const WORKFLOW_ID = "rtfReconcileWf01";
const DEFAULT_SCENARIO = "Base case, contracting";

// The secret n8n checks, resolved the same way docker-compose.yml does.
const WEBHOOK_SECRET = process.env.N8N_WEBHOOK_SECRET || "local-dev-secret";
const originalAppUrl = process.env.RETROFIT_APP_URL;

function step(message: string) {
  console.log(`→ ${message}`);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor<T>(what: string, probe: () => Promise<T | undefined>, timeoutMs = 90_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await probe().catch(() => undefined);
    if (value !== undefined) return value;
    await sleep(1_000);
  }
  throw new Error(`Timed out waiting for ${what}`);
}

async function reachable(url: string, name: string, hint: string) {
  const ok = await fetch(url).then((r) => r.ok, () => false);
  if (!ok) throw new Error(`${name} is not reachable at ${url}. ${hint}`);
}

/** Recreates the n8n container so it reads RETROFIT_APP_URL again; the workflow stays active in its volume. */
async function recreateN8n(appUrl: string | undefined) {
  const env = { ...process.env };
  if (appUrl === undefined) delete env.RETROFIT_APP_URL;
  else env.RETROFIT_APP_URL = appUrl;
  await run("docker", ["compose", "up", "-d", "--force-recreate", "n8n"], { env });
  await waitFor("n8n to start", async () => ((await fetch(`${N8N_URL}/healthz`)).ok ? true : undefined));
}

interface MailpitMessage {
  ID: string;
  Subject: string;
}

async function messageIds(): Promise<Set<string>> {
  const { messages } = (await (await fetch(`${MAILPIT_URL}/api/v1/messages?limit=200`)).json()) as { messages: MailpitMessage[] };
  return new Set(messages.map((m) => m.ID));
}

async function waitForEmail(before: Set<string>, subjectStart: string): Promise<MailpitMessage> {
  return waitFor(`the "${subjectStart}…" email`, async () => {
    const { messages } = (await (await fetch(`${MAILPIT_URL}/api/v1/messages?limit=50`)).json()) as { messages: MailpitMessage[] };
    return messages.find((m) => !before.has(m.ID) && m.Subject.startsWith(subjectStart));
  });
}

async function main() {
  const scenarioName = process.argv[2] ?? DEFAULT_SCENARIO;

  step("Checking app, n8n and Mailpit");
  await reachable(`${APP_URL}/api/health`, "The app", "Start it with `pnpm dev`.");
  await reachable(`${N8N_URL}/healthz`, "n8n", "Start it with `docker compose up -d` and `pnpm n8n:setup`.");
  await reachable(`${MAILPIT_URL}/api/v1/messages`, "Mailpit", "Start it with `docker compose up -d`.");

  const { scenarios } = (await (await fetch(`${APP_URL}/api/scenarios`)).json()) as { scenarios: { id: string; name: string }[] };
  const scenario = scenarios.find((s) => s.name === scenarioName);
  if (!scenario) {
    throw new Error(`No scenario named "${scenarioName}". Click "Load 25 reference scenarios" in the app, or pass an existing name.`);
  }

  step(`Starting the fault proxy on :${PROXY_PORT} (engine heat price +${HEAT_PRICE_DRIFT_CT} ct/kWh for "${scenario.name}")`);
  const proxy = createFaultProxy({ appUrl: APP_URL, faultyScenarioId: scenario.id });
  await new Promise<void>((resolve) => proxy.listen(PROXY_PORT, resolve));

  let restoring = false;
  const restore = async () => {
    if (restoring) return;
    restoring = true;
    step("Pointing n8n back at the app");
    await recreateN8n(originalAppUrl);
    proxy.close();
  };
  process.once("SIGINT", () => void restore().finally(() => process.exit(130)));

  try {
    step("Pointing n8n at the proxy");
    await recreateN8n(`http://host.docker.internal:${PROXY_PORT}`);

    const before = await messageIds();

    step("Sending the scenario-changed webhook, as the app does after a save");
    await waitFor("the n8n webhook", async () => {
      const response = await fetch(`${N8N_URL}/webhook/retrofit-scenario-changed`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-webhook-secret": WEBHOOK_SECRET },
        body: JSON.stringify({
          event: "scenario.updated",
          scenarioId: scenario.id,
          scenarioName: scenario.name,
          occurredAt: new Date().toISOString(),
        }),
      });
      return response.ok ? true : undefined; // 404 until n8n has registered the active workflow
    });
    const discrepancyEmail = await waitForEmail(before, "Excel reconciliation failed");
    console.log(`  ✓ ${discrepancyEmail.Subject}`);

    step("Running the daily check");
    await run("docker", ["compose", "exec", "-T", "n8n", "n8n", "execute", `--id=${WORKFLOW_ID}`], { timeout: 120_000 });
    const dailyEmail = await waitForEmail(before, "Daily Excel reconciliation");
    console.log(`  ✓ ${dailyEmail.Subject}`);
  } finally {
    await restore();
  }

  console.log(`\n✓ Done. Open ${MAILPIT_URL} to read both emails. n8n is back on the real app.`);
}

main().catch((error: unknown) => {
  console.error(`✗ ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
