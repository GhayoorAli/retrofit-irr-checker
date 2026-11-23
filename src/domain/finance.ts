/**
 * Financial primitives. Conventions follow Excel so the reference workbook can
 * reconcile against them: cashflows[0] is year 0 (undiscounted), cashflows[t]
 * is discounted by (1 + rate)^t.
 */

/** Net present value, cashflows[0] at t = 0. Same as Excel `=CF0 + NPV(rate, CF1:CFn)`. */
export function npv(rate: number, cashflows: readonly number[]): number {
  if (rate <= -1) throw new RangeError("Discount rate must be greater than -100 %");
  return cashflows.reduce((sum, cf, t) => sum + cf / (1 + rate) ** t, 0);
}

function npvDerivative(rate: number, cashflows: readonly number[]): number {
  return cashflows.reduce((sum, cf, t) => sum - (t * cf) / (1 + rate) ** (t + 1), 0);
}

function hasSignChange(cashflows: readonly number[]): boolean {
  return cashflows.some((cf) => cf > 0) && cashflows.some((cf) => cf < 0);
}

const IRR_TOLERANCE = 1e-10;
const IRR_MAX_ITERATIONS = 100;
const IRR_LOWER_BOUND = -0.9999;
const IRR_UPPER_BOUND = 10;

/**
 * Internal rate of return. Returns null when no IRR exists, i.e. when the
 * cashflows never change sign (Excel shows #NUM! in that case).
 *
 * Newton's method converges fast for typical project cashflows. If it diverges
 * or leaves the valid range, bisection over [-99.99 %, 1000 %] takes over, which
 * is slower but always finds a root when the bracket contains one.
 */
export function irr(cashflows: readonly number[], guess = 0.1): number | null {
  if (!hasSignChange(cashflows)) return null;

  let rate = guess;
  for (let i = 0; i < IRR_MAX_ITERATIONS; i++) {
    const value = npv(rate, cashflows);
    if (Math.abs(value) < IRR_TOLERANCE) return rate;
    const derivative = npvDerivative(rate, cashflows);
    if (derivative === 0 || !Number.isFinite(derivative)) break;
    const next = rate - value / derivative;
    if (!Number.isFinite(next) || next <= IRR_LOWER_BOUND || next > IRR_UPPER_BOUND) break;
    if (Math.abs(next - rate) < IRR_TOLERANCE) return next;
    rate = next;
  }

  return bisectIrr(cashflows);
}

function bisectIrr(cashflows: readonly number[]): number | null {
  let low = IRR_LOWER_BOUND;
  let high = IRR_UPPER_BOUND;
  let npvLow = npv(low, cashflows);
  if (Math.sign(npvLow) === Math.sign(npv(high, cashflows))) return null;

  for (let i = 0; i < 300; i++) {
    const mid = (low + high) / 2;
    const npvMid = npv(mid, cashflows);
    if (Math.abs(npvMid) < IRR_TOLERANCE || high - low < IRR_TOLERANCE) return mid;
    if (Math.sign(npvMid) === Math.sign(npvLow)) {
      low = mid;
      npvLow = npvMid;
    } else {
      high = mid;
    }
  }
  return (low + high) / 2;
}

/**
 * Constant annuity payment for a loan, returned as a positive number.
 * Excel equivalent: `=-PMT(rate, periods, principal)`.
 */
export function annuityPayment(rate: number, periods: number, principal: number): number {
  if (periods <= 0) throw new RangeError("Loan periods must be positive");
  if (rate === 0) return principal / periods;
  return (principal * rate) / (1 - (1 + rate) ** -periods);
}

/**
 * Simple (undiscounted) payback period in years, interpolated linearly inside
 * the year in which the cumulative cashflow turns non-negative.
 * Returns null if the investment is never paid back.
 */
export function paybackPeriod(cashflows: readonly number[]): number | null {
  let cumulative = cashflows[0] ?? 0;
  if (cumulative >= 0) return 0;
  for (let t = 1; t < cashflows.length; t++) {
    const next = cumulative + cashflows[t];
    if (next >= 0) return t - 1 + -cumulative / cashflows[t];
    cumulative = next;
  }
  return null;
}
