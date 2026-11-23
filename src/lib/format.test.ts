import { describe, expect, it } from "vitest";
import {
  displayUnit,
  formatEuro,
  formatEuroCompact,
  formatLineItem,
  formatNumber,
  formatPercent,
  formatYears,
  fromDisplayValue,
  toDisplayValue,
} from "./format";

describe("formatEuro", () => {
  it("rounds to whole euros by default", () => {
    expect(formatEuro(1_138_800.4)).toBe("€1,138,800");
  });

  it("shows cents on request", () => {
    expect(formatEuro(83_528.9, { cents: true })).toBe("€83,528.90");
  });

  it("never shows negative zero", () => {
    expect(formatEuro(-0.0000001)).toBe("€0");
  });

  it("shows a dash for missing values", () => {
    expect(formatEuro(null)).toBe("—");
  });
});

describe("formatEuroCompact", () => {
  it.each([
    [1_250_000, "€1.3m"],
    [-1_138_800, "−€1.1m"],
    [85_000, "€85k"],
    [999, "€999"],
  ])("formats %d as %s", (value, expected) => {
    expect(formatEuroCompact(value)).toBe(expected);
  });
});

describe("other formats", () => {
  it("formats ratios as percent", () => {
    expect(formatPercent(0.0531097)).toBe("5.3 %");
    expect(formatPercent(0.0531097, 2)).toBe("5.31 %");
    expect(formatPercent(null)).toBe("—");
  });

  it("formats payback, including never", () => {
    expect(formatYears(12.53)).toBe("12.5 years");
    expect(formatYears(null)).toBe("not paid back");
  });

  it("formats numbers with grouping", () => {
    expect(formatNumber(720_000)).toBe("720,000");
    expect(formatNumber(3.456, 2)).toBe("3.46");
  });

  it("formats line items in their own unit", () => {
    expect(formatLineItem(62_100, "€")).toBe("€62,100");
    expect(formatLineItem(24.606, "ct/kWh")).toBe("24.61");
    expect(formatLineItem(null, "x")).toBe("—");
  });
});

describe("display conversion", () => {
  it("shows ratios as percent and converts back without float noise", () => {
    expect(toDisplayValue(0.07, "ratio")).toBe(7);
    expect(fromDisplayValue(7, "ratio")).toBe(0.07);
    expect(fromDisplayValue(toDisplayValue(0.045, "ratio"), "ratio")).toBe(0.045);
  });

  it("leaves other units untouched", () => {
    expect(toDisplayValue(800, "kWp")).toBe(800);
    expect(fromDisplayValue(800, "kWp")).toBe(800);
  });

  it("labels units for the form", () => {
    expect(displayUnit("ratio")).toBe("%");
    expect(displayUnit("factor")).toBe("");
    expect(displayUnit("ct/kWh")).toBe("ct/kWh");
  });
});
