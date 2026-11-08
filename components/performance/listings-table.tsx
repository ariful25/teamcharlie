"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, CalendarCheck2, CalendarPlus, CalendarX2, Download, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { IconTooltip } from "@/components/ui/tooltip";
import { inputClass } from "@/components/shared/form-field";
import { formatClientDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { Flag, Performance } from "@/lib/performance/calc";
import type { PerformanceRow } from "@/lib/performance/queries";
import { ATTENTION, FLAGS, money, occupancyTone, pct } from "./format";

export type RowFilter = "all" | "attention" | Flag;

type SortKey = "name" | "occupancy" | "booked" | "rate" | "revpar" | "payout";
const SORT_VALUE: Record<SortKey, (r: PerformanceRow) => number | string | null> = {
  name: (r) => `${r.clientName} ${r.name}`.toLowerCase(),
  occupancy: (r) => r.perf.occupancy,
  booked: (r) => r.perf.bookedNights,
  rate: (r) => r.perf.avgRateCents,
  revpar: (r) => r.perf.revparCents,
  payout: (r) => (r.perf.pricedNights ? r.perf.payoutCents : null),
};

export function matches(r: PerformanceRow, filter: RowFilter) {
  if (filter === "all") return true;
  if (filter === "attention") return r.flags.some((f) => ATTENTION.includes(f));
  return r.flags.includes(filter);
}

type Props = {
  rows: PerformanceRow[];
  total: Performance;
  currency: string | null;
  showClient: boolean;
  showMarket: boolean;
  filter: RowFilter;
  onFilter: (f: RowFilter) => void;
  tz: string;
  onEditCalendar: (r: PerformanceRow) => void;
};

export function ListingsTable(props: Props) {
  const { rows, currency, filter, tz } = props;
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((r) => matches(r, filter) && (!q || r.name.toLowerCase().includes(q) || r.clientName.toLowerCase().includes(q)));
    if (!sort) return list;
    const value = SORT_VALUE[sort.key];
    // Empty values sink to the bottom whichever way the column is sorted.
    return [...list].sort((a, b) => {
      const x = value(a);
      const y = value(b);
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [rows, filter, query, sort]);

  const toggle = (key: SortKey) =>
    setSort((s) => (s?.key !== key ? { key, dir: key === "name" ? 1 : -1 } : s.dir === (key === "name" ? 1 : -1) ? { key, dir: s.dir === 1 ? -1 : 1 } : null));

  const chips = [
    { key: "all" as RowFilter, label: "All", count: rows.length },
    { key: "attention" as RowFilter, label: "Needs attention", count: rows.filter((r) => matches(r, "attention")).length },
    ...(["CALENDAR_ERROR", "NO_BOOKINGS", "LOW_OCCUPANCY", "UNPRICED", "NO_CALENDAR"] as Flag[]).map((f) => ({
      key: f,
      label: FLAGS[f].label,
      count: rows.filter((r) => r.flags.includes(f)).length,
    })),
  ].filter((c) => c.count > 0 || c.key === "all" || c.key === filter);

  function exportCsv() {
    const head = ["Client", "Listing", "Occupancy %", "Booked nights", "Sellable nights", "Blocked nights", "Avg nightly rate", "Per available night", "Payout", "Currency", "Flags"];
    const cell = (v: string | number | null) => {
      const s = v == null ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = shown.map((r) => {
      const p = r.perf;
      return [
        r.clientName,
        r.name,
        p.occupancy == null ? null : Math.round(p.occupancy * 1000) / 10,
        p.bookedNights,
        p.availableNights,
        r.calendar === "NONE" ? null : p.blockedNights,
        p.avgRateCents == null ? null : (p.avgRateCents / 100).toFixed(2),
        p.revparCents == null ? null : (p.revparCents / 100).toFixed(2),
        p.pricedNights ? (p.payoutCents / 100).toFixed(2) : null,
        r.currency ?? currency,
        r.flags.map((f) => FLAGS[f].label).join("; "),
      ]
        .map(cell)
        .join(",");
    });
    const blob = new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `performance-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const Th = ({ k, children, className }: { k?: SortKey; children: React.ReactNode; className?: string }) => (
    <th className={cn("whitespace-nowrap px-3 py-2.5 font-medium", className)} aria-sort={k && sort?.key === k ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
      {k ? (
        <button onClick={() => toggle(k)} className={cn("inline-flex items-center gap-1 hover:text-foreground", sort?.key === k && "text-foreground")}>
          {children}
          {sort?.key === k && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
        </button>
      ) : (
        children
      )}
    </th>
  );

  return (
    <section id="listings" className="glass scroll-mt-5 rounded-2xl shadow-card">
      <div className="space-y-3 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold">
            Listings <span className="font-normal text-muted-foreground">· {shown.length === rows.length ? rows.length : `${shown.length} of ${rows.length}`}</span>
          </h2>
          <div className="flex items-center gap-2">
            <label className="relative block sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search listing or client" aria-label="Search listings" className={cn(inputClass, "pl-9")} />
            </label>
            <IconTooltip label="Download these rows as CSV">
              <button onClick={exportCsv} aria-label="Download these rows as CSV" className="shrink-0 rounded-xl border border-border bg-muted/40 p-2.5 text-muted-foreground hover:text-foreground">
                <Download className="h-4 w-4" />
              </button>
            </IconTooltip>
          </div>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter listings">
          {chips.map((c) => (
            <button
              key={c.key}
              onClick={() => props.onFilter(c.key)}
              aria-pressed={filter === c.key}
              className={cn(
                "rounded-full border px-3 py-1 text-xs transition-colors",
                filter === c.key ? "border-primary/50 bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground"
              )}
            >
              {c.label} <span className="tabular-nums opacity-70">{c.count}</span>
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="border-t border-border/60 px-5 py-8 text-center text-sm text-muted-foreground">No listings match. Clear the search or pick another filter.</p>
      ) : (
        <>
          {/* Phone: one card per listing. */}
          <ul className="divide-y divide-border/40 border-t border-border/60 md:hidden">
            {shown.map((r) => (
              <li key={r.id} className="space-y-3 px-5 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{r.name}</p>
                    {props.showClient && <p className="truncate text-xs text-muted-foreground">{r.clientName}</p>}
                  </div>
                  <CalendarStatus row={r} tz={tz} onEdit={() => props.onEditCalendar(r)} />
                </div>
                <OccupancyMeter value={r.perf.occupancy} />
                <dl className="grid grid-cols-3 gap-3 text-xs">
                  <Stat label="Booked" value={`${r.perf.bookedNights}/${r.perf.availableNights}`} />
                  <Stat label="Avg rate" value={money(r.perf.avgRateCents, r.currency ?? currency)} />
                  <Stat label="Payout" value={money(r.perf.pricedNights ? r.perf.payoutCents : null, r.currency ?? currency)} />
                </dl>
                <Flags flags={r.flags} />
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[980px] text-sm">
              <thead>
                <tr className="border-y border-border/60 text-left text-xs text-muted-foreground">
                  <Th k="name" className="sticky left-0 z-10 bg-card pl-5 xl:static xl:bg-transparent">
                    Listing
                  </Th>
                  <Th k="occupancy">Occupancy</Th>
                  <Th k="booked" className="text-right">
                    Booked
                  </Th>
                  <Th className="text-right">Blocked</Th>
                  <Th k="rate" className="text-right">
                    Avg rate
                  </Th>
                  <Th k="revpar" className="text-right">
                    Per avail. night
                  </Th>
                  <Th k="payout" className="text-right">
                    Payout
                  </Th>
                  {props.showMarket && (
                    <>
                      <Th className="text-right">Market occ.</Th>
                      <Th className="text-right">Market rate</Th>
                    </>
                  )}
                  <Th>Status</Th>
                  <Th className="pr-5 text-right">Calendar</Th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const cur = r.currency ?? currency;
                  const p = r.perf;
                  return (
                    <tr key={r.id} className="group border-b border-border/40 hover:bg-muted/20">
                      <td className="sticky left-0 z-10 max-w-[260px] bg-card py-2.5 pl-5 pr-3 group-hover:bg-muted xl:static xl:bg-transparent xl:group-hover:bg-transparent">
                        <p className="truncate font-medium">{r.name}</p>
                        {props.showClient && <p className="truncate text-xs text-muted-foreground">{r.clientName}</p>}
                      </td>
                      <td className="w-[180px] px-3 py-2.5">
                        <OccupancyMeter value={p.occupancy} />
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {p.bookedNights}
                        <span className="text-muted-foreground">/{p.availableNights}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{r.calendar === "NONE" ? "·" : p.blockedNights}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{money(p.avgRateCents, cur)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{money(p.revparCents, cur)}</td>
                      <td className="px-3 py-2.5 text-right font-medium tabular-nums">{money(p.pricedNights ? p.payoutCents : null, cur)}</td>
                      {props.showMarket && (
                        <>
                          <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{pct(r.market?.occupancy ?? null)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{money(r.market?.avgRateCents ?? null, r.market?.currency ?? null)}</td>
                        </>
                      )}
                      <td className="px-3 py-2.5">
                        <Flags flags={r.flags} />
                      </td>
                      <td className="py-1.5 pl-3 pr-5 text-right">
                        <CalendarStatus row={r} tz={tz} onEdit={() => props.onEditCalendar(r)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {filter === "all" && !query && (
                <tfoot>
                  <tr className="text-sm font-semibold">
                    <td className="sticky left-0 z-10 bg-card py-3 pl-5 pr-3 xl:static xl:bg-transparent">Portfolio</td>
                    <td className="px-3 py-3">
                      <OccupancyMeter value={props.total.occupancy} />
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {props.total.bookedNights}
                      <span className="font-normal text-muted-foreground">/{props.total.availableNights}</span>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">{props.total.blockedNights}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{money(props.total.avgRateCents, currency)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{money(props.total.revparCents, currency)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{money(props.total.pricedNights ? props.total.payoutCents : null, currency)}</td>
                    <td colSpan={props.showMarket ? 4 : 2} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function OccupancyMeter({ value }: { value: number | null }) {
  return (
    <div className="flex items-center gap-3">
      <span className={cn("w-10 shrink-0 text-right font-medium tabular-nums", occupancyTone(value))}>{pct(value)}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
        {value != null && (
          <div
            className={cn("h-full rounded-full", value >= 0.7 ? "bg-success" : value >= 0.45 ? "bg-primary" : "bg-warning")}
            style={{ width: `${Math.min(1, value) * 100}%` }}
          />
        )}
      </div>
    </div>
  );
}

function Flags({ flags }: { flags: Flag[] }) {
  const shown = flags.filter((f) => f !== "NO_CALENDAR");
  if (!shown.length) return <span className="text-xs text-muted-foreground">·</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {shown.map((f) => (
        <IconTooltip key={f} label={FLAGS[f].help}>
          <span tabIndex={0} className="outline-none">
            <Badge tone={FLAGS[f].tone}>{FLAGS[f].label}</Badge>
          </span>
        </IconTooltip>
      ))}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function CalendarStatus({ row, tz, onEdit }: { row: PerformanceRow; tz: string; onEdit: () => void }) {
  const label =
    row.calendar === "NONE"
      ? `Connect ${row.name}'s calendar`
      : row.calendar === "ERROR"
        ? `Calendar problem: ${row.calendarError}`
        : `Calendar synced ${row.calendarSyncedAt ? formatClientDateTime(new Date(row.calendarSyncedAt), tz) : "·"}. Change or remove the link`;
  const Icon = row.calendar === "NONE" ? CalendarPlus : row.calendar === "ERROR" ? CalendarX2 : CalendarCheck2;
  return (
    <IconTooltip label={label}>
      <button
        onClick={onEdit}
        aria-label={label}
        className={cn(
          "rounded-lg p-2 hover:bg-muted/50",
          row.calendar === "NONE" ? "text-muted-foreground hover:text-foreground" : row.calendar === "ERROR" ? "text-danger" : "text-success"
        )}
      >
        <Icon className="h-4 w-4" />
      </button>
    </IconTooltip>
  );
}
