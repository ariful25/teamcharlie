"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import type { DayPoint } from "@/lib/performance/calc";
import { day, pct } from "./format";

// Portfolio occupancy night by night. One series, so no legend: the card
// title names it. Plain HTML bars keep text crisp at every width.
export function OccupancyChart({ days, average, today }: { days: DayPoint[]; average: number | null; today: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const rate = (d: DayPoint) => (d.available > 0 ? d.booked / d.available : null);
  const active = hover == null ? null : days[hover];
  const dense = days.length > 40;
  const ticks = tickIndexes(days.length);

  return (
    <div className="space-y-3">
      <div className="flex min-h-[2.75rem] items-end justify-between gap-3 text-xs text-muted-foreground">
        {active ? (
          <p aria-live="polite">
            <span className="font-medium text-foreground">{day(active.date)}</span>
            {active.date >= today && " · on the books"}
            <br />
            <span className="font-display text-xl font-semibold tabular-nums text-foreground">{pct(rate(active))}</span> {active.booked} of {active.available} listings
            booked
          </p>
        ) : (
          <p>
            Period average
            <br />
            <span className="font-display text-xl font-semibold tabular-nums text-foreground">{pct(average)}</span> hover a night for detail
          </p>
        )}
      </div>

      <div className="relative h-40" onMouseLeave={() => setHover(null)}>
        {[1, 0.5].map((g) => (
          <div key={g} className="pointer-events-none absolute inset-x-0 border-t border-border/40" style={{ bottom: `${g * 100}%` }}>
            <span className="absolute -top-2 right-0 bg-transparent text-[10px] leading-none text-muted-foreground">{g * 100}%</span>
          </div>
        ))}
        {average != null && (
          <div className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-foreground/40" style={{ bottom: `${average * 100}%` }} aria-hidden />
        )}
        <div className={cn("absolute inset-0 bottom-0 right-8 flex items-end border-b border-border/60", dense ? "gap-px" : "gap-[2px]")}>
          {days.map((d, i) => {
            const r = rate(d);
            const future = d.date >= today;
            return (
              <button
                key={d.date}
                type="button"
                aria-label={`${day(d.date)}: ${pct(r)}, ${d.booked} of ${d.available} listings booked`}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="group flex h-full min-w-0 flex-1 items-end rounded-t-[4px] outline-none focus-visible:bg-muted/40"
              >
                <span
                  className={cn(
                    "block w-full rounded-t-[4px] transition-colors",
                    future ? "bg-primary/45" : "bg-primary",
                    hover === i && "bg-foreground",
                    hover != null && hover !== i && "opacity-60"
                  )}
                  style={{ height: r == null ? 0 : `max(${r * 100}%, 2px)` }}
                />
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative mr-8 h-4 text-[10px] text-muted-foreground">
        {ticks.map((i) => (
          <span key={i} className="absolute -translate-x-1/2 whitespace-nowrap first:translate-x-0 last:-translate-x-full" style={{ left: `${((i + 0.5) / days.length) * 100}%` }}>
            {day(days[i]!.date)}
          </span>
        ))}
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-muted-foreground">
        {days.some((d) => d.date < today) && (
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-primary" /> Stayed
          </span>
        )}
        {days.some((d) => d.date >= today) && (
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-primary/45" /> On the books
          </span>
        )}
        <span className="flex items-center gap-1.5">
          <span className="w-3 border-t border-dashed border-foreground/60" /> Period average
        </span>
      </div>
    </div>
  );
}

/** First, last and up to three evenly spaced nights between. */
function tickIndexes(n: number) {
  if (n <= 1) return n ? [0] : [];
  const steps = Math.min(4, n - 1);
  return [...new Set(Array.from({ length: steps + 1 }, (_, k) => Math.round((k * (n - 1)) / steps)))];
}
