/**
 * Shared by the scenario table (client) and the compare page (server). Keep it
 * in a plain module: constants exported from a "use client" file reach server
 * components as client references, not values.
 */
export const MAX_COMPARE = 4;

/** One colour per compared scenario, in order; never cycled (MAX_COMPARE entries). */
export const SERIES_COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"] as const;

/** Parses `?ids=a,b,c` (or repeated `?ids=`) into unique ids, capped at MAX_COMPARE. */
export function parseCompareIds(ids: string | string[] | undefined): string[] {
  const raw = Array.isArray(ids) ? ids.join(",") : (ids ?? "");
  const unique = [...new Set(raw.split(",").map((id) => id.trim()).filter(Boolean))];
  return unique.slice(0, MAX_COMPARE);
}
