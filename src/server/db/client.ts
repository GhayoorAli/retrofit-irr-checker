import "server-only";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import type { Database } from "./types";
import * as schema from "./schema";

const MIGRATIONS_FOLDER = path.join(process.cwd(), "drizzle");

/**
 * DATABASE_URL set   → PostgreSQL via postgres.js (Neon, Supabase, Docker).
 * DATABASE_URL unset → embedded PGlite in .data/pglite, so `pnpm dev` works
 *                      without installing anything.
 * Migrations run once per process; drizzle's migrator skips applied ones.
 */
async function connect(): Promise<Database> {
  const url = process.env.DATABASE_URL;

  if (url) {
    // prepare: false keeps pooled connection strings (PgBouncer in transaction mode, e.g. Neon) working.
    const client = postgres(url, { max: 5, prepare: false });
    const db = drizzlePostgres(client, { schema });
    await migratePostgres(db, { migrationsFolder: MIGRATIONS_FOLDER });
    return db;
  }

  if (process.env.VERCEL) {
    // Serverless filesystems are read-only and short-lived, so the embedded database cannot work there.
    throw new Error("DATABASE_URL is not set. Configure a PostgreSQL connection string (e.g. Neon) in the Vercel project settings.");
  }

  const dataDir = process.env.PGLITE_DATA_DIR ?? path.join(process.cwd(), ".data", "pglite");
  await mkdir(dataDir, { recursive: true });
  const db = drizzlePglite(new PGlite(dataDir), { schema });
  await migratePglite(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return db;
}

// Survive Next.js hot reloads in development without opening new connections.
const globalForDb = globalThis as unknown as { dbPromise?: Promise<Database> };

export function getDb(): Promise<Database> {
  globalForDb.dbPromise ??= connect().catch((error) => {
    globalForDb.dbPromise = undefined;
    throw error;
  });
  return globalForDb.dbPromise;
}
