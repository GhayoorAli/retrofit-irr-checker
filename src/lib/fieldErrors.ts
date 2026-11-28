import { NUMERIC_FIELDS, TENOR_EXCEEDS_TERM_MESSAGE, scenarioInputSchema, type NumericFieldKey } from "@/domain/inputs";
import { displayUnit, toDisplayValue } from "./format";

/**
 * Validates a draft input and returns one message per invalid field, written in
 * the units the form shows. The schema stores ratios as 0–1 while the form shows
 * percent, so Zod's own range messages ("expected number to be <=1") would be wrong
 * for the user.
 */
export function fieldErrors(draft: unknown): Partial<Record<string, string>> {
  const parsed = scenarioInputSchema.safeParse(draft);
  if (parsed.success) return {};

  const errors: Partial<Record<string, string>> = {};
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0] ?? "");
    errors[key] ??= messageFor(key, issue.code, (draft as Record<string, unknown>)?.[key]) ?? issue.message;
  }

  // Zod skips the cross-field rule while any field has the wrong type (an empty
  // field, for example), so the loan tenor message would vanish until the other
  // field is fixed. Check it here as well so it always shows.
  const { loanTenorYears, horizonYears } = (draft ?? {}) as Record<string, unknown>;
  if (typeof loanTenorYears === "number" && typeof horizonYears === "number" && loanTenorYears > horizonYears) {
    errors.loanTenorYears ??= TENOR_EXCEEDS_TERM_MESSAGE;
  }
  return errors;
}

function messageFor(key: string, code: string, value: unknown): string | undefined {
  if (!(key in NUMERIC_FIELDS)) return undefined;
  const spec = NUMERIC_FIELDS[key as NumericFieldKey];
  const isNumber = typeof value === "number" && Number.isFinite(value);

  if (code === "invalid_type") return isNumber ? "Enter a whole number" : "Enter a number";
  if (code === "too_small" || code === "too_big") {
    const unit = displayUnit(spec.unit);
    const show = (n: number) => toDisplayValue(n, spec.unit).toLocaleString("en-GB");
    return `Enter a value between ${show(spec.min)} and ${show(spec.max)}${unit ? ` ${unit}` : ""}`;
  }
  return undefined;
}
