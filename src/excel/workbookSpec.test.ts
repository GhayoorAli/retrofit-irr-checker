import { describe, expect, it } from "vitest";
import { absoluteAddress, cellAddress, columnLetter, isFormula } from "./workbookSpec";

describe("columnLetter", () => {
  it.each([
    [0, "A"],
    [25, "Z"],
    [26, "AA"],
    [27, "AB"],
    [51, "AZ"],
    [52, "BA"],
    [701, "ZZ"],
    [702, "AAA"],
  ])("maps column %i to %s", (index, letters) => {
    expect(columnLetter(index)).toBe(letters);
  });
});

describe("addresses", () => {
  it("builds relative A1 addresses from 0-based coordinates", () => {
    expect(cellAddress(0, 0)).toBe("A1");
    expect(cellAddress(9, 3)).toBe("D10");
  });

  it("builds absolute sheet references", () => {
    expect(absoluteAddress("Inputs", 4, 2)).toBe("Inputs!$C$5");
  });
});

describe("isFormula", () => {
  it("distinguishes formulas from plain values", () => {
    expect(isFormula({ formula: "A1+1" })).toBe(true);
    expect(isFormula(1)).toBe(false);
    expect(isFormula("text")).toBe(false);
    expect(isFormula(null)).toBe(false);
  });
});
