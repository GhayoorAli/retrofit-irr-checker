import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/server/db/schema";
import type { Database } from "@/server/db/types";
import { createScenarioRepository } from "@/server/scenarioRepository";
import { createScenarioService } from "@/server/scenarioService";
import type { ScenarioChangedEvent } from "@/server/notifier";

/** Fresh in-memory Postgres with the real migrations applied. */
export async function createTestDb(): Promise<{ db: Database; close: () => Promise<void> }> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return { db, close: () => client.close() };
}

/** Service wired to a test database, with a notifier that records events. */
export async function createTestService() {
  const { db, close } = await createTestDb();
  const events: ScenarioChangedEvent[] = [];
  const repository = createScenarioRepository(db);
  const service = createScenarioService({
    repository,
    notify: async (event) => {
      events.push(event);
    },
  });
  return { db, repository, service, events, close };
}
