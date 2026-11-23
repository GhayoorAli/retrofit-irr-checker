import { describe, expect, it } from "vitest";
import { MAX_COMPARE, parseCompareIds } from "./compare";

describe("parseCompareIds", () => {
  it("splits a comma-separated list", () => {
    expect(parseCompareIds("a,b")).toEqual(["a", "b"]);
  });

  it("accepts repeated query parameters", () => {
    expect(parseCompareIds(["a", "b,c"])).toEqual(["a", "b", "c"]);
  });

  it("drops blanks and duplicates", () => {
    expect(parseCompareIds(" a, ,a,b,")).toEqual(["a", "b"]);
  });

  it("caps the list", () => {
    expect(parseCompareIds("a,b,c,d,e,f")).toHaveLength(MAX_COMPARE);
  });

  it("handles a missing parameter", () => {
    expect(parseCompareIds(undefined)).toEqual([]);
  });
});
