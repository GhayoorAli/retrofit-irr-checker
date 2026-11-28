import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  // Only used by `pnpm db:studio` (a browser view of the tables). Falls back to the
  // PostgreSQL from docker-compose.yml, whose credentials are local development defaults.
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://retrofit:retrofit@localhost:5440/retrofit" },
});
