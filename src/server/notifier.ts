export interface ScenarioChangedEvent {
  event: "scenario.created" | "scenario.updated";
  scenarioId: string;
  scenarioName: string;
  occurredAt: string;
}

export type ScenarioChangeNotifier = (event: ScenarioChangedEvent) => Promise<void>;

export const noopNotifier: ScenarioChangeNotifier = async () => {};

const WEBHOOK_TIMEOUT_MS = 3_000;

/**
 * Posts scenario changes to an n8n webhook, which then runs the reconciliation
 * and emails a discrepancy report. A failing webhook never blocks saving.
 */
export function webhookNotifier(url: string, secret?: string): ScenarioChangeNotifier {
  return async (event) => {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...(secret ? { "x-webhook-secret": secret } : {}) },
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      });
      if (!response.ok) console.warn(`n8n webhook answered ${response.status} for ${event.event}`);
    } catch (error) {
      console.warn("n8n webhook not reachable:", error instanceof Error ? error.message : error);
    }
  };
}

export function notifierFromEnv(): ScenarioChangeNotifier {
  const url = process.env.N8N_WEBHOOK_URL;
  return url ? webhookNotifier(url, process.env.N8N_WEBHOOK_SECRET) : noopNotifier;
}
