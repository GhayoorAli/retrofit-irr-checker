import type { z } from "zod";

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = "NotFoundError";
  }
}

/** A stored row no longer fits the current schema. The request was fine; the data needs attention. */
export class StoredDataError extends Error {
  constructor(message: string, cause: unknown) {
    super(message, { cause });
    this.name = "StoredDataError";
  }
}

export interface FieldIssue {
  path: string;
  message: string;
}

export class ValidationError extends Error {
  constructor(readonly issues: FieldIssue[]) {
    super(issues.map((issue) => `${issue.path || "(root)"}: ${issue.message}`).join("; "));
    this.name = "ValidationError";
  }

  static fromZod(error: z.ZodError): ValidationError {
    return new ValidationError(error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })));
  }
}
