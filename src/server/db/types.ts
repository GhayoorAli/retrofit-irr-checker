import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type * as schema from "./schema";

/** Driver-independent database handle: postgres.js in production, PGlite in dev and tests. */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;
