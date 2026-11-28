import type { ScenarioInput } from "./inputs";
import type { ModelResult } from "./model";
import { PLAUSIBILITY_LIMITS } from "./plausibility";

/**
 * A one-glance answer to "does this project work?", built from four checks
 * that each party cares about: the investor (return), the bank (DSCR), the
 * contract (paid back within the term) and the customer (lower energy bill).
 */
export type VerdictStatus = "good" | "warning" | "critical";

export interface VerdictCheck {
  id: "return" | "bankability" | "payback" | "customer";
  label: string;
  passed: boolean;
  detail: string;
}

export interface Verdict {
  status: VerdictStatus;
  headline: string;
  checks: VerdictCheck[];
}

const percent = (ratio: number) => `${(ratio * 100).toFixed(1)} %`;
const euro = (value: number) => `€${Math.round(Math.abs(value)).toLocaleString("en-GB")}`;

export function assessProject(input: ScenarioInput, result: ModelResult): Verdict {
  const { metrics } = result;
  const { minBankableDscr } = PLAUSIBILITY_LIMITS;
  const firstYearSavings = result.years[0].customerSavings;

  const checks: VerdictCheck[] = [
    {
      id: "return",
      label: "Return",
      passed: metrics.projectIrr !== null && metrics.projectIrr >= input.discountRate,
      detail:
        metrics.projectIrr === null
          ? metrics.paybackYears === null
            ? "The project never earns back its investment, so it has no IRR."
            : "There is no investment to earn a return on, so no IRR is defined."
          : `Project IRR ${percent(metrics.projectIrr)} against a required ${percent(input.discountRate)}.`,
    },
    {
      id: "bankability",
      label: "Bank loan",
      passed: metrics.minDscr === null || metrics.minDscr >= minBankableDscr,
      detail:
        metrics.minDscr === null
          ? "No loan, so there is no debt service to cover."
          : `Lowest DSCR ${metrics.minDscr.toFixed(2)}; lenders usually ask for at least ${minBankableDscr.toFixed(2)}.`,
    },
    {
      id: "payback",
      label: "Payback",
      passed: metrics.paybackYears !== null,
      detail:
        metrics.paybackYears === null
          ? `The investment is not paid back within the ${input.horizonYears}-year term.`
          : `Paid back after ${metrics.paybackYears.toFixed(1)} of ${input.horizonYears} years.`,
    },
    {
      id: "customer",
      label: "Customer",
      passed: firstYearSavings >= 0,
      detail:
        firstYearSavings >= 0
          ? `The building's energy bill falls by ${euro(firstYearSavings)} in year 1.`
          : `The building's energy bill rises by ${euro(firstYearSavings)} in year 1.`,
    },
  ];

  const failed = checks.filter((check) => !check.passed);
  const cannotRepay = metrics.minDscr !== null && metrics.minDscr < 1;
  const neverPaysBack = metrics.paybackYears === null;

  let status: VerdictStatus = "good";
  let headline = "Viable: meets the return target, the bank's cover ratio and saves the customer money.";
  if (cannotRepay || neverPaysBack) {
    status = "critical";
    headline = neverPaysBack
      ? "Not viable: the investment is not paid back within the term."
      : "Not viable: in at least one year the project cannot cover its loan payment.";
  } else if (failed.length > 0) {
    status = "warning";
    headline = `Needs work: ${failed.map((check) => check.label.toLowerCase()).join(", ")} ${failed.length === 1 ? "is" : "are"} below target.`;
  }

  return { status, headline, checks };
}
