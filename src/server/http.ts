import "server-only";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { RECONCILIATION_TRIGGERS, type ReconciliationTrigger } from "./db/schema";
import { NotFoundError, StoredDataError, ValidationError } from "./errors";

export class UnauthorizedError extends Error {
  constructor() {
    super("Missing or invalid API token");
    this.name = "UnauthorizedError";
  }
}

function tokensMatch(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Write endpoints require `Authorization: Bearer <API_TOKEN>` when API_TOKEN is
 * set. Without it (local development) the API is open.
 */
export function requireApiToken(request: Request): void {
  const expected = process.env.API_TOKEN;
  if (!expected) return;
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  if (!tokensMatch(given, expected)) throw new UnauthorizedError();
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ValidationError([{ path: "", message: "Request body must be valid JSON" }]);
  }
}

/** Runs a handler and maps domain errors to HTTP responses in one place. */
export async function handle(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ValidationError) {
      return Response.json({ error: "Validation failed", issues: error.issues }, { status: 400 });
    }
    if (error instanceof UnauthorizedError) {
      return Response.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof NotFoundError) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof StoredDataError) {
      return Response.json({ error: error.message }, { status: 422 });
    }
    console.error(error);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}

export interface IdContext {
  params: Promise<{ id: string }>;
}

const triggerSchema = z.enum(RECONCILIATION_TRIGGERS).catch("api");

/** Reads `?trigger=` from the URL; anything unknown counts as a plain API call. */
export function parseTrigger(request: Request): ReconciliationTrigger {
  return triggerSchema.parse(new URL(request.url).searchParams.get("trigger") ?? "api");
}
