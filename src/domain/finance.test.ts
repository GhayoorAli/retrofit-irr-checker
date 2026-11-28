import { describe, expect, it } from "vitest";
import { annuityPayment, irr, npv, paybackPeriod } from "./finance";

describe("npv", () => {
  it("does not discount year 0", () => {
    expect(npv(0.1, [-100])).toBe(-100);
  });

  it("matches a hand calculation", () => {
    // -100 + 50/1.1 + 60/1.21
    expect(npv(0.1, [-100, 50, 60])).toBeCloseTo(-4.958677685950413, 12);
  });

  it("equals the plain sum at a zero rate", () => {
    expect(npv(0, [-100, 30, 30, 50])).toBe(10);
  });

  it("rejects rates of -100 % or lower", () => {
    expect(() => npv(-1, [-100, 50])).toThrow(RangeError);
  });
});

describe("irr", () => {
  // Reference values from Microsoft's documentation of the Excel IRR function.
  it("matches Excel for a 5-year investment", () => {
    expect(irr([-70_000, 12_000, 15_000, 18_000, 21_000, 26_000])).toBeCloseTo(0.0866309480, 9);
  });

  it("matches Excel for a negative IRR", () => {
    expect(irr([-70_000, 12_000, 15_000, 18_000, 21_000])).toBeCloseTo(-0.0212448482, 9);
  });

  it("matches the closed form for a single payoff", () => {
    // 1000 / (1 + r)^5 = 100  =>  r = 10^(1/5) - 1
    expect(irr([-100, 0, 0, 0, 0, 1_000])).toBeCloseTo(10 ** (1 / 5) - 1, 9);
  });

  it("brings NPV to zero", () => {
    const cashflows = [-1_000_000, 90_000, 95_000, 100_000, 110_000, 1_200_000];
    const rate = irr(cashflows);
    expect(rate).not.toBeNull();
    expect(npv(rate!, cashflows)).toBeCloseTo(0, 6);
  });

  it("falls back to bisection when Newton starts far away", () => {
    const cashflows = [-70_000, 12_000, 15_000, 18_000, 21_000, 26_000];
    expect(irr(cashflows, 9.5)).toBeCloseTo(0.0866309480, 8);
  });

  it("returns null when cashflows never change sign", () => {
    expect(irr([100, 200, 300])).toBeNull();
    expect(irr([-100, -200, -300])).toBeNull();
    expect(irr([0, 0, 0])).toBeNull();
  });

  it("returns 0 when the investment is paid back exactly", () => {
    expect(irr([-100, 50, 50])).toBeCloseTo(0, 9);
  });
});

describe("annuityPayment", () => {
  it("matches Excel PMT(8 %/12, 10, 10000)", () => {
    expect(annuityPayment(0.08 / 12, 10, 10_000)).toBeCloseTo(1037.0320893, 6);
  });

  it("splits the principal evenly at a zero rate", () => {
    expect(annuityPayment(0, 4, 1_000)).toBe(250);
  });

  it("repays the loan exactly over its term", () => {
    const rate = 0.045;
    const payment = annuityPayment(rate, 15, 500_000);
    let balance = 500_000;
    for (let year = 0; year < 15; year++) balance = balance * (1 + rate) - payment;
    expect(balance).toBeCloseTo(0, 6);
  });

  it("rejects a non-positive term", () => {
    expect(() => annuityPayment(0.05, 0, 1_000)).toThrow(RangeError);
  });
});

describe("paybackPeriod", () => {
  it("interpolates inside the payback year", () => {
    // cumulative: -100, -70, -40, +10  =>  2 + 40/50
    expect(paybackPeriod([-100, 30, 30, 50])).toBeCloseTo(2.8, 12);
  });

  it("returns a whole year when the cumulative hits exactly zero", () => {
    expect(paybackPeriod([-100, 50, 50])).toBe(2);
  });

  it("returns 0 when there is nothing to pay back", () => {
    expect(paybackPeriod([0, 10])).toBe(0);
  });

  it("returns null when the investment is never paid back", () => {
    expect(paybackPeriod([-100, 10, 10])).toBeNull();
  });

  it("uses the first crossing when cashflows turn negative later", () => {
    expect(paybackPeriod([-100, 60, 60, -50, 100])).toBeCloseTo(1 + 40 / 60, 12);
  });
});

describe("irr for very high returns", () => {
  it("finds returns above 1,000 %", () => {
    expect(irr([-1, 20])).toBeCloseTo(19, 8);
    // (1 + r)² − 36.14 (1 + r) − 36.14 = 0  →  1 + r = 37.1138
    expect(irr([-1, 36.14, 36.14])).toBeCloseTo(36.1138, 3);
  });

  it("still returns null when the cashflows never change sign", () => {
    expect(irr([10, 20, 30])).toBeNull();
    expect(irr([-10, -20])).toBeNull();
  });
});

describe("irr with several sign changes", () => {
  it("returns the root closest to the guess, as a spreadsheet does", () => {
    // (1 + r)² − 2.3 (1 + r) + 1.32 = 0 has the two roots 10 % and 20 %.
    const cashflows = [-100, 230, -132];
    expect(irr(cashflows, 0.05)).toBeCloseTo(0.1, 8);
    expect(irr(cashflows, 0.3)).toBeCloseTo(0.2, 8);
  });

  it("finds a root even when the NPV is negative at both ends of the range", () => {
    // Invest, earn, then pay a large clean-up cost: negative at -99 % and at very high rates.
    const cashflows = [-100, 150, 150, -190];
    const rate = irr(cashflows);
    expect(rate).not.toBeNull();
    expect(Math.abs(npv(rate as number, cashflows))).toBeLessThan(1e-6);
  });
});
