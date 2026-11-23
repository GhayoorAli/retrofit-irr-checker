import "server-only";
import { getDb } from "./db/client";
import { notifierFromEnv } from "./notifier";
import { createScenarioRepository } from "./scenarioRepository";
import { createScenarioService, type ScenarioService } from "./scenarioService";

/** Composition root: wires the service to the real database and the n8n webhook. */
export async function getScenarioService(): Promise<ScenarioService> {
  const db = await getDb();
  return createScenarioService({ repository: createScenarioRepository(db), notify: notifierFromEnv() });
}
