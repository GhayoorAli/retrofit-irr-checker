import { describe, expect, it } from "vitest";
import { reconciliationStatus } from "./reconciliationStatus";

const run = (ok: boolean, createdAt: string) => ({ ok, createdAt });

describe("reconciliationStatus", () => {
  it("is unchecked without a run", () => {
    expect(reconciliationStatus(null, "2026-11-25T10:00:00.000Z")).toBe("unchecked");
  });

  it("reports the result of a run made after the last save", () => {
    expect(reconciliationStatus(run(true, "2026-11-25T10:00:01.000Z"), "2026-11-25T10:00:00.000Z")).toBe("matches");
    expect(reconciliationStatus(run(false, "2026-11-25T10:00:01.000Z"), "2026-11-25T10:00:00.000Z")).toBe("differs");
  });

  it("is outdated when the scenario was saved after the run, whatever the run said", () => {
    expect(reconciliationStatus(run(true, "2026-11-25T09:59:59.000Z"), "2026-11-25T10:00:00.000Z")).toBe("outdated");
    expect(reconciliationStatus(run(false, "2026-11-25T09:59:59.000Z"), "2026-11-25T10:00:00.000Z")).toBe("outdated");
  });

  it("treats a run at the same instant as the save as current", () => {
    expect(reconciliationStatus(run(true, "2026-11-25T10:00:00.000Z"), "2026-11-25T10:00:00.000Z")).toBe("matches");
  });
});
