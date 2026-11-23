"use client";

import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatEuro, formatEuroCompact } from "@/lib/format";

export interface CompareSeries {
  id: string;
  name: string;
  cumulative: number[];
}

/** Categorical slots in fixed order; colour follows the scenario's position in the URL. */
export const SERIES_COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"] as const;

export function CompareChart({ series }: { series: CompareSeries[] }) {
  const years = Math.max(...series.map((s) => s.cumulative.length));
  const data = Array.from({ length: years }, (_, year) =>
    Object.fromEntries([["year", year], ...series.map((s) => [s.id, s.cumulative[year] ?? null])]),
  );

  return (
    <figure>
      <figcaption className="mb-3 text-sm font-medium">Cumulative project cashflow</figcaption>
      <div className="h-72">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="year" stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(y: number) => `Y${y}`} />
            <YAxis stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={formatEuroCompact} width={64} />
            <ReferenceLine y={0} stroke="var(--text-muted)" />
            <Tooltip
              contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", fontSize: 12 }}
              labelFormatter={(year) => `Year ${year}`}
              formatter={(value, key) => [formatEuro(Number(value)), series.find((s) => s.id === key)?.name ?? key]}
            />
            <Legend
              wrapperStyle={{ fontSize: 12 }}
              formatter={(key) => <span style={{ color: "var(--text-secondary)" }}>{series.find((s) => s.id === key)?.name ?? key}</span>}
            />
            {series.map((s, index) => (
              <Line key={s.id} dataKey={s.id} stroke={SERIES_COLORS[index]} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
