import type { InputUnit } from "@/domain/inputs";
import type { LineItemUnit } from "@/domain/lineItems";

const LOCALE = "en-GB";
const DASH = "—";

// signDisplay "negative" hides the minus sign when a value rounds to zero ("-€0").
const euro0 = new Intl.NumberFormat(LOCALE, { style: "currency", currency: "EUR", maximumFractionDigits: 0, signDisplay: "negative" });
const euro2 = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: "negative",
});
const integer = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });

function decimals(value: number, digits: number): string {
  return new Intl.NumberFormat(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay: "negative" }).format(value);
}

export function formatEuro(value: number | null | undefined, { cents = false } = {}): string {
  if (value === null || value === undefined) return DASH;
  return (cents ? euro2 : euro0).format(value);
}

/** Compact euro for chart axes: €1.2m, €850k. */
export function formatEuroCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${value < 0 ? "−" : ""}€${decimals(abs / 1_000_000, 1)}m`;
  if (abs >= 1_000) return `${value < 0 ? "−" : ""}€${integer.format(abs / 1_000)}k`;
  return formatEuro(value);
}

export function formatPercent(ratio: number | null | undefined, digits = 1): string {
  if (ratio === null || ratio === undefined) return DASH;
  return `${decimals(ratio * 100, digits)} %`;
}

export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined) return DASH;
  return decimals(value, digits);
}

export function formatYears(value: number | null | undefined): string {
  if (value === null || value === undefined) return "not paid back";
  return `${decimals(value, 1)} years`;
}

/** Formats a yearly line-item value in its own unit. */
export function formatLineItem(value: number | null, unit: LineItemUnit): string {
  if (value === null) return DASH;
  switch (unit) {
    case "€":
      return formatEuro(value);
    case "kWh":
      return formatNumber(value);
    case "ct/kWh":
      return formatNumber(value, 2);
    case "€/t":
      return formatNumber(value, 1);
    case "t":
      return formatNumber(value, 1);
    case "x":
      return formatNumber(value, 2);
  }
}

/** Input values are stored as fractions for ratios; the form shows percent. */
export function toDisplayValue(value: number, unit: InputUnit): number {
  return unit === "ratio" ? Number((value * 100).toPrecision(12)) : value;
}

export function fromDisplayValue(value: number, unit: InputUnit): number {
  return unit === "ratio" ? Number((value / 100).toPrecision(12)) : value;
}

export function displayUnit(unit: InputUnit): string {
  return unit === "ratio" ? "%" : unit === "factor" ? "" : unit;
}
