import type { APIRequestContext } from "@playwright/test";
import { buildScenarioInput, type ScenarioInput } from "../src/domain/inputs";

/** Creates a scenario through the public API so each test owns its data. */
export async function createScenario(request: APIRequestContext, name: string, overrides: Partial<ScenarioInput> = {}): Promise<string> {
  const response = await request.post("/api/scenarios", {
    data: { name, description: "Created by an end-to-end test", input: buildScenarioInput(overrides) },
  });
  if (!response.ok()) throw new Error(`Could not create scenario: ${response.status()} ${await response.text()}`);
  return (await response.json()).scenario.id;
}

export function uniqueName(prefix: string): string {
  return `${prefix} ${Date.now().toString(36)}`;
}
