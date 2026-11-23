import type { SensitivityResult } from "@/domain/sensitivity";
import { formatPercent } from "@/lib/format";

/**
 * Horizontal tornado chart in plain HTML: each row shows the project IRR when
 * one input is lowered (blue) or raised (orange) by the given step, around the
 * base IRR. Values are printed next to every bar, so colour is never the only cue.
 */
export function TornadoChart({ data }: { data: SensitivityResult }) {
  const { base, rows, delta } = data;
  if (base === null) {
    return <p className="text-sm text-ink-2">The scenario has no IRR, so there is nothing to vary around.</p>;
  }

  const deviations = rows.flatMap((row) => [row.low, row.high]).filter((v): v is number => v !== null).map((v) => Math.abs(v - base));
  const scale = Math.max(...deviations, 1e-9);
  // The longest bar takes 40 % of the row, leaving the outer 10 % on each side for its value label.
  const MAX_BAR_PERCENT = 40;
  const width = (value: number | null) => (value === null ? 0 : (Math.abs(value - base) / scale) * MAX_BAR_PERCENT);
  const side = (value: number | null) => (value !== null && value < base ? "left" : "right");
  const step = Math.round(delta * 100);

  return (
    <figure>
      <figcaption className="mb-1 text-sm font-medium">What moves the project IRR</figcaption>
      <p className="mb-4 text-xs text-ink-2">
        Each input moved by ±{step} % on its own. Base IRR {formatPercent(base, 2)}.
      </p>
      <div className="mb-3 flex gap-4 text-xs text-ink-2">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="inline-block size-2.5 rounded-sm bg-[var(--series-1)]" /> Input −{step} %
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="inline-block size-2.5 rounded-sm bg-[var(--series-2)]" /> Input +{step} %
        </span>
      </div>
      <div className="space-y-2.5">
        {rows.map((row) => (
          <div key={row.key} className="grid grid-cols-[minmax(0,16rem)_1fr] items-center gap-4">
            <div className="truncate text-right text-sm text-ink-2" title={row.label}>
              {row.label}
            </div>
            <div className="relative h-7">
              <div aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-ink-3" />
              {(
                [
                  ["low", row.low, "var(--series-1)"],
                  ["high", row.high, "var(--series-2)"],
                ] as const
              ).map(([kind, value, color]) => {
                const onLeft = side(value) === "left";
                return (
                  <div
                    key={kind}
                    className={`absolute top-1 flex h-5 items-center ${onLeft ? "justify-start" : "justify-end"}`}
                    style={{ [onLeft ? "right" : "left"]: "50%", width: `${width(value)}%`, minWidth: 2 }}
                  >
                    <div className={`h-full w-full ${onLeft ? "rounded-l" : "rounded-r"}`} style={{ background: color }} />
                    <span
                      className={`tabular absolute whitespace-nowrap text-xs text-ink-2 ${onLeft ? "right-full mr-1.5" : "left-full ml-1.5"}`}
                    >
                      {formatPercent(value, 2)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </figure>
  );
}
