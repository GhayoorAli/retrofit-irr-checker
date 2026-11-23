"use client";

import { useState } from "react";
import { LINE_ITEM_KEYS, LINE_ITEM_SECTIONS, LINE_ITEMS, type LineItemKey } from "@/domain/lineItems";
import type { ModelResult } from "@/domain/model";
import { formatEuro, formatLineItem } from "@/lib/format";

interface Selection {
  key: LineItemKey;
  year: number;
}

const HIGHLIGHT_ROWS = new Set<LineItemKey>(["totalRevenue", "totalOpex", "operatingResult", "cfads", "projectCashflow", "equityCashflow"]);

/**
 * Year-by-year table of every line item. Clicking a value opens the rule that
 * produced it, so anyone can check a number without reading code.
 */
export function CashflowTable({ result }: { result: ModelResult }) {
  const [selection, setSelection] = useState<Selection | null>({ key: "operatingResult", year: 1 });
  const selectedRow = selection ? result.years[selection.year - 1] : undefined;

  return (
    <div className="space-y-4">
      {selection && selectedRow && (
        <aside aria-live="polite" className="rounded-lg border border-line bg-card p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold">
              {LINE_ITEMS[selection.key].label}, year {selection.year}
            </h3>
            <span className="tabular text-lg font-semibold">
              {formatLineItem(selectedRow[selection.key], LINE_ITEMS[selection.key].unit)}
              {LINE_ITEMS[selection.key].unit !== "€" && <span className="ml-1 text-xs font-normal text-ink-3">{LINE_ITEMS[selection.key].unit}</span>}
            </span>
          </div>
          <p className="mt-2 font-mono text-xs text-ink-2">{LINE_ITEMS[selection.key].formula}</p>
          <p className="mt-2 text-xs text-ink-3">
            The same rule is a live formula in the Excel reference model (sheet Model, key <code>{selection.key}</code>).
          </p>
        </aside>
      )}

      <div className="overflow-auto rounded-lg border border-line bg-card" style={{ maxHeight: "70vh" }}>
        <table className="w-max min-w-full text-xs">
          <thead className="sticky top-0 z-20 bg-card">
            <tr className="border-b border-line text-ink-2">
              <th scope="col" className="sticky left-0 z-30 min-w-56 bg-card px-4 py-2 text-left font-medium">
                Line item
              </th>
              <th scope="col" className="px-2 py-2 text-left font-medium">
                Unit
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Year 0
              </th>
              {result.years.map((row) => (
                <th key={row.year} scope="col" className="px-3 py-2 text-right font-medium">
                  {row.year}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {LINE_ITEM_SECTIONS.map((section) => (
              <SectionRows key={section.id} sectionId={section.id} label={section.label} result={result} selection={selection} onSelect={setSelection} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function yearZeroValue(key: LineItemKey, result: ModelResult): string {
  switch (key) {
    case "projectCashflow":
    case "cumulativeProjectCashflow":
      return formatEuro(result.projectCashflows[0]);
    case "equityCashflow":
      return formatEuro(result.equityCashflows[0]);
    case "closingDebt":
      return formatEuro(result.capex.debtAmount);
    default:
      return "";
  }
}

function SectionRows({ sectionId, label, result, selection, onSelect }: {
  sectionId: string;
  label: string;
  result: ModelResult;
  selection: Selection | null;
  onSelect: (selection: Selection) => void;
}) {
  const keys = LINE_ITEM_KEYS.filter((key) => LINE_ITEMS[key].section === sectionId);
  return (
    <>
      <tr className="bg-page">
        <th scope="rowgroup" colSpan={3 + result.years.length} className="sticky left-0 px-4 pb-1 pt-3 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-2">
          {label}
        </th>
      </tr>
      {keys.map((key) => {
        const spec = LINE_ITEMS[key];
        const strong = HIGHLIGHT_ROWS.has(key);
        return (
          <tr key={key} className={`border-b border-line/60 ${strong ? "font-semibold" : ""}`}>
            <th scope="row" className="sticky left-0 z-10 bg-card px-4 py-1.5 text-left font-normal">
              <span className={strong ? "font-semibold" : ""}>{spec.label}</span>
            </th>
            <td className="px-2 py-1.5 text-ink-3">{spec.unit}</td>
            <td className="tabular px-3 py-1.5 text-right text-ink-2">{yearZeroValue(key, result)}</td>
            {result.years.map((row) => {
              const value = row[key];
              const active = selection?.key === key && selection.year === row.year;
              return (
                <td key={row.year} className="p-0 text-right">
                  <button
                    type="button"
                    onClick={() => onSelect({ key, year: row.year })}
                    aria-label={`${spec.label}, year ${row.year}: explain`}
                    className={`tabular w-full px-3 py-1.5 text-right hover:bg-blue-50 ${active ? "bg-blue-100" : ""} ${typeof value === "number" && value < 0 ? "text-critical" : ""}`}
                  >
                    {formatLineItem(value, spec.unit)}
                  </button>
                </td>
              );
            })}
          </tr>
        );
      })}
    </>
  );
}
