import { describe, expect, it } from "vitest";
import { defaultScenarioInput } from "@/domain/inputs";
import { fieldErrors } from "./fieldErrors";

describe("fieldErrors", () => {
  it("returns no errors for a valid input", () => {
    expect(fieldErrors(defaultScenarioInput())).toEqual({});
  });

  it("asks for a number when a field is empty", () => {
    expect(fieldErrors({ ...defaultScenarioInput(), pvKwp: Number.NaN }).pvKwp).toBe("Enter a number");
  });

  it("asks for a whole number in integer fields", () => {
    expect(fieldErrors({ ...defaultScenarioInput(), loanTenorYears: 2.5 }).loanTenorYears).toBe("Enter a whole number");
  });

  it("states ratio ranges in percent, as the form shows them", () => {
    expect(fieldErrors({ ...defaultScenarioInput(), pvSelfConsumptionRatio: 2 }).pvSelfConsumptionRatio).toBe(
      "Enter a value between 0 and 100 %",
    );
  });

  it("states other ranges in the field's own unit", () => {
    expect(fieldErrors({ ...defaultScenarioInput(), pvKwp: -1 }).pvKwp).toBe("Enter a value between 0 and 20,000 kWp");
    expect(fieldErrors({ ...defaultScenarioInput(), seasonalCop: 0 }).seasonalCop).toBe("Enter a value between 1 and 7");
  });

  it("keeps the cross-field rule's own message", () => {
    const input = { ...defaultScenarioInput(), horizonYears: 10, loanTenorYears: 15 };
    expect(fieldErrors(input).loanTenorYears).toBe("Loan tenor cannot be longer than the contract term");
  });

  it("still reports a loan longer than the term while another field is empty", () => {
    const errors = fieldErrors({ ...defaultScenarioInput(), loanTenorYears: 25, pvKwp: Number.NaN });
    expect(errors.pvKwp).toBe("Enter a number");
    expect(errors.loanTenorYears).toBe("Loan tenor cannot be longer than the contract term");
  });
});
