"use client";

import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ModelResult } from "@/domain/model";
import { formatEuro, formatEuroCompact } from "@/lib/format";

const AXIS = { stroke: "var(--text-muted)", fontSize: 12, tickLine: false, axisLine: false } as const;
const TOOLTIP_STYLE = { borderRadius: 8, border: "1px solid var(--border)", fontSize: 12 } as const;

interface Point {
  year: number;
  cashflow: number;
  cumulative: number;
}

function toPoints(result: ModelResult): Point[] {
  let cumulative = 0;
  return result.projectCashflows.map((cashflow, year) => {
    cumulative += cashflow;
    return { year, cashflow, cumulative };
  });
}

/** Annual project cashflow. Bars are coloured by sign: investment and losses in red. */
export function AnnualCashflowChart({ result }: { result: ModelResult }) {
  const points = toPoints(result);
  return (
    <figure>
      <figcaption className="mb-3 text-sm font-medium">Annual project cashflow</figcaption>
      <div className="h-60">
        <ResponsiveContainer>
          <BarChart data={points} margin={{ top: 4, right: 8, bottom: 0, left: 8 }} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="year" {...AXIS} tickFormatter={(year: number) => (year % 5 === 0 ? `Y${year}` : "")} interval={0} />
            <YAxis {...AXIS} tickFormatter={formatEuroCompact} width={64} />
            <ReferenceLine y={0} stroke="var(--text-muted)" />
            <Tooltip
              cursor={{ fill: "var(--grid)" }}
              contentStyle={TOOLTIP_STYLE}
              labelFormatter={(year) => `Year ${year}`}
              formatter={(value) => [formatEuro(Number(value)), "Cashflow"]}
            />
            <Bar dataKey="cashflow" radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {points.map((point) => (
                <Cell key={point.year} fill={point.cashflow < 0 ? "var(--negative)" : "var(--series-1)"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-xs text-ink-3">Year 0 is the net investment after subsidies. Hover a bar for the exact value.</p>
    </figure>
  );
}

/** Cumulative project cashflow with the payback point marked. */
export function CumulativeCashflowChart({ result }: { result: ModelResult }) {
  const points = toPoints(result);
  const payback = result.metrics.paybackYears;
  return (
    <figure>
      <figcaption className="mb-3 text-sm font-medium">Cumulative project cashflow</figcaption>
      <div className="h-60">
        <ResponsiveContainer>
          <LineChart data={points} margin={{ top: 4, right: 8, bottom: 0, left: 8 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="year" type="number" domain={[0, "dataMax"]} {...AXIS} tickFormatter={(year: number) => `Y${year}`} />
            <YAxis {...AXIS} tickFormatter={formatEuroCompact} width={64} />
            <ReferenceLine y={0} stroke="var(--text-muted)" />
            {payback !== null && (
              <ReferenceLine
                x={payback}
                stroke="var(--text-secondary)"
                strokeDasharray="4 4"
                label={{ value: `Payback ${payback.toFixed(1)} y`, position: "insideTopLeft", fontSize: 12, fill: "var(--text-secondary)" }}
              />
            )}
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              labelFormatter={(year) => `Year ${year}`}
              formatter={(value) => [formatEuro(Number(value)), "Cumulative"]}
            />
            <Line dataKey="cumulative" stroke="var(--series-1)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
