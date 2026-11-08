"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, ChevronRight, Info, RefreshCw, Swords } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { inputClass } from "@/components/shared/form-field";
import { useTeamTimezone } from "@/components/providers/team-timezone";
import { formatClientDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { LOW_OCCUPANCY, PERIODS, type Flag, type PeriodKey, type Performance } from "@/lib/performance/calc";
import type { getPerformance, PerformanceRow } from "@/lib/performance/queries";
import { FLAGS, money, occupancyTone, pct, rangeLabel } from "./format";
import { OccupancyChart } from "./occupancy-chart";
import { ListingsTable, matches, type RowFilter } from "./listings-table";

type Props = {
  clients: { id: string; name: string }[];
  clientId: string | null;
  period: PeriodKey;
  data: Awaited<ReturnType<typeof getPerformance>>;
};

export function PerformanceDashboard({ clients, clientId, period, data }: Props) {
  const { rows, total, currency, range, previous } = data;
  const router = useRouter();
  const tz = useTeamTimezone();
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState<PerformanceRow | null>(null);
  const [filter, setFilter] = useState<RowFilter>("all");

  const go = (next: { clientId?: string | null; period?: PeriodKey }) => {
    const q = new URLSearchParams();
    const c = next.clientId === undefined ? clientId : next.clientId;
    if (c) q.set("clientId", c);
    q.set("period", next.period ?? period);
    setFilter("all");
    router.push(`/performance?${q}`);
  };

  async function refresh() {
    setRefreshing(true);
    const res = await fetch("/api/performance/refresh", { method: "POST" });
    setRefreshing(false);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(body.error ?? "Couldn't refresh");
      return;
    }
    const parts = [`${body.calendars.synced} calendar${body.calendars.synced === 1 ? "" : "s"} updated`];
    if (body.amounts.filled) parts.push(`${body.amounts.filled} booking amounts filled in`);
    if (body.calendars.failed) parts.push(`${body.calendars.failed} failed`);
    toast.success(parts.join(", "));
    router.refresh();
  }

  const showFiltered = (f: RowFilter) => {
    setFilter(f);
    document.getElementById("listings")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const mixed = currency == null;
  const forward = range.to > data.today;
  const prev = previous?.total ?? null;

  return (
    <div className="space-y-8">
      <header className="space-y-5">
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-end">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight">Performance</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {rangeLabel(range)} · {rows.length} listing{rows.length === 1 ? "" : "s"}
              {data.lastSyncedAt ? ` · calendars read ${formatClientDateTime(new Date(data.lastSyncedAt), tz)}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Select
              className="min-w-0 flex-1 sm:w-[200px] sm:flex-none"
              value={clientId ?? "all"}
              onValueChange={(id) => go({ clientId: id === "all" ? null : id })}
              options={[{ value: "all", label: "All clients" }, ...clients.map((c) => ({ value: c.id, label: c.name }))]}
            />
            <Button onClick={refresh} disabled={refreshing}>
              <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} /> {refreshing ? "Refreshing" : "Refresh"}
            </Button>
          </div>
        </div>
        <nav aria-label="Period" className="-mx-1 flex gap-1 overflow-x-auto px-1">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              onClick={() => go({ period: p.key })}
              aria-current={p.key === period ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-lg px-3 py-1.5 text-sm transition-colors",
                p.key === period ? "bg-primary/15 font-medium text-primary shadow-glow-sm" : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"
              )}
            >
              {p.label}
            </button>
          ))}
        </nav>
      </header>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">No listings here yet. Add them in the Knowledge Base first.</CardContent>
        </Card>
      ) : (
        <>
          <section aria-label="Headline numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi
              label="Occupancy"
              value={pct(total.occupancy)}
              tone={occupancyTone(total.occupancy)}
              delta={prev && total.occupancy != null && prev.occupancy != null ? points(total.occupancy - prev.occupancy) : null}
              detail={`${total.bookedNights} of ${total.availableNights} sellable nights`}
            />
            <Kpi
              label="Avg nightly rate"
              value={mixed ? "·" : money(total.avgRateCents, currency)}
              delta={prev && !mixed ? change(total.avgRateCents, prev.avgRateCents) : null}
              detail={mixed ? "several currencies" : `room fee over ${total.pricedNights} priced nights`}
            />
            <Kpi
              label="Per available night"
              value={mixed ? "·" : money(total.revparCents, currency)}
              delta={prev && !mixed ? change(total.revparCents, prev.revparCents) : null}
              detail="rate × occupancy"
            />
            <Kpi
              label="Payout"
              value={mixed ? "·" : money(total.payoutCents, currency)}
              delta={prev && !mixed ? change(total.payoutCents, prev.payoutCents) : null}
              detail={forward ? "includes nights still to come" : "what you earn"}
            />
            <p className="col-span-2 text-xs text-muted-foreground lg:col-span-4">
              {previous
                ? `Compared with ${rangeLabel(previous.range)}.`
                : forward
                  ? "No comparison: this period runs into the future and is still filling up."
                  : "No comparison yet: booking emails don't reach back over the period before this one."}
            </p>
          </section>

          <div className="grid gap-5 lg:grid-cols-golden">
            <Card>
              <CardHeader className="flex flex-row items-baseline justify-between gap-3">
                <CardTitle>Occupancy night by night</CardTitle>
                <span className="hidden text-xs text-muted-foreground sm:inline">share of sellable listings booked</span>
              </CardHeader>
              <CardContent>
                <OccupancyChart days={data.daily} average={total.occupancy} today={data.today} />
              </CardContent>
            </Card>
            <AttentionPanel rows={rows} total={total} calendarsConnected={data.calendarsConnected} onShow={showFiltered} />
          </div>

          <ListingsTable
            rows={rows}
            total={total}
            currency={currency}
            showClient={!clientId}
            showMarket={!!data.marketSource}
            filter={filter}
            onFilter={setFilter}
            tz={tz}
            onEditCalendar={setEditing}
          />

          <div className="grid gap-5 lg:grid-cols-golden">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Info className="h-4 w-4 text-primary" /> How these numbers are made
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 text-sm text-muted-foreground md:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
                <p>
                  <span className="block font-medium text-foreground">Booked nights</span>
                  From Airbnb&apos;s booking emails and, once connected, the listing&apos;s calendar. Each night counts once.
                </p>
                <p>
                  <span className="block font-medium text-foreground">Occupancy</span>
                  Booked nights ÷ nights you could sell. Blocked nights only drop out once the calendar is connected.
                </p>
                <p>
                  <span className="block font-medium text-foreground">Rate and payout</span>
                  From each booking email&apos;s host payout. Changed dates carry the original value per night
                  {total.estimatedStays ? ` (${total.estimatedStays} stay${total.estimatedStays === 1 ? "" : "s"} here)` : ""}.
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Swords className="h-4 w-4 text-primary" /> Competitors
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                {data.marketSource
                  ? `Market occupancy and rate from ${data.marketSource} sit next to yours in the table.`
                  : "Not connected yet. Your numbers are exact; competitors' only exist as estimates from a market data provider such as AirDNA. Once one is connected, Market columns appear in the table."}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      <CalendarDialog row={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

type Delta = { text: string; up: boolean } | null;
const points = (d: number): Delta => ({ text: `${d >= 0 ? "+" : ""}${Math.round(d * 100)} pts`, up: d >= 0 });
function change(now: number | null, before: number | null): Delta {
  if (now == null || before == null || before === 0) return null;
  const d = (now - before) / before;
  return { text: `${d >= 0 ? "+" : ""}${Math.round(d * 100)}%`, up: d >= 0 };
}

function Kpi({ label, value, detail, delta, tone }: { label: string; value: string; detail: string; delta: Delta; tone?: string }) {
  return (
    <div className="glass rounded-2xl px-5 py-3 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        {delta && (
          <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium tabular-nums", delta.up ? "text-success" : "text-danger")}>
            {delta.up ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
            {delta.text}
          </span>
        )}
      </div>
      <div className={cn("mt-2 font-display text-3xl font-semibold tabular-nums [font-stretch:112%]", tone)}>{value}</div>
      <span className="mt-1 block text-xs text-muted-foreground">{detail}</span>
    </div>
  );
}

function AttentionPanel({
  rows,
  total,
  calendarsConnected,
  onShow,
}: {
  rows: PerformanceRow[];
  total: Performance;
  calendarsConnected: number;
  onShow: (f: RowFilter) => void;
}) {
  const count = (f: Flag) => rows.filter((r) => matches(r, f)).length;
  const unpriced = total.bookedNights - total.pricedNights;
  const items = [
    { flag: "CALENDAR_ERROR" as Flag, n: count("CALENDAR_ERROR"), text: (n: number) => `${n} calendar link${n === 1 ? "" : "s"} failing` },
    { flag: "NO_BOOKINGS" as Flag, n: count("NO_BOOKINGS"), text: (n: number) => `${n} listing${n === 1 ? "" : "s"} with no bookings` },
    { flag: "LOW_OCCUPANCY" as Flag, n: count("LOW_OCCUPANCY"), text: (n: number) => `${n} below ${LOW_OCCUPANCY * 100}% occupancy` },
    { flag: "UNPRICED" as Flag, n: count("UNPRICED"), text: () => `${unpriced} booked night${unpriced === 1 ? "" : "s"} without an amount` },
  ].filter((i) => i.n > 0);
  const missing = rows.length - calendarsConnected;
  const coverage = total.bookedNights ? total.pricedNights / total.bookedNights : null;

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle>Needs attention</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        {items.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-success" /> Nothing stands out in this period.
          </p>
        ) : (
          <ul className="space-y-2">
            {items.map((i) => (
              <li key={i.flag}>
                <button
                  onClick={() => onShow(i.flag)}
                  className="flex w-full items-center gap-3 rounded-xl border border-border/60 bg-muted/20 px-3 py-2 text-left text-sm hover:border-primary/40 hover:bg-muted/40"
                >
                  <AlertTriangle className={cn("h-4 w-4 shrink-0", FLAGS[i.flag].tone === "danger" ? "text-danger" : FLAGS[i.flag].tone === "warning" ? "text-warning" : "text-info")} />
                  <span className="flex-1">{i.text(i.n)}</span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-auto space-y-3 border-t border-border/60 pt-3">
          <Coverage
            label="Nights with an amount"
            value={coverage}
            text={`${total.pricedNights} of ${total.bookedNights}`}
          />
          <Coverage label="Calendars connected" value={rows.length ? calendarsConnected / rows.length : null} text={`${calendarsConnected} of ${rows.length}`} />
          {missing > 0 && (
            <button onClick={() => onShow("NO_CALENDAR")} className="text-xs text-primary hover:underline">
              Connect the {missing} missing calendar{missing === 1 ? "" : "s"} for exact occupancy
            </button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function Coverage({ label, value, text }: { label: string; value: number | null; text: string }) {
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular-nums">{text}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className={cn("h-full rounded-full", value != null && value >= 0.95 ? "bg-success" : "bg-warning")} style={{ width: `${(value ?? 0) * 100}%` }} />
      </div>
    </div>
  );
}

function CalendarDialog({ row, onClose }: { row: PerformanceRow | null; onClose: () => void }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(next: string | null) {
    if (!row) return;
    setBusy(true);
    const res = await fetch(`/api/performance/listings/${row.id}/calendar`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: next }),
    });
    setBusy(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error ?? "Couldn't save the link");
      return;
    }
    if (next && !data.ok) toast.error(`Saved, but the first sync failed: ${data.error}`);
    else toast.success(next ? `Calendar connected: ${data.events} entries read` : "Calendar link removed");
    setUrl("");
    onClose();
    router.refresh();
  }

  return (
    <Dialog
      open={!!row}
      onOpenChange={(open) => {
        if (!open) {
          setUrl("");
          onClose();
        }
      }}
    >
      <DialogContent title={row ? `Calendar · ${row.name}` : "Calendar"} className="max-w-lg">
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            On Airbnb, open this listing&apos;s <b>Calendar</b>, then <b>Availability</b>, <b>Sync calendars</b>, <b>Export calendar</b>, and copy the link. It shows booked and
            blocked nights and is re-read every few hours.
          </p>
          {row?.calendar === "ERROR" && (
            <p className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {row.calendarError}
            </p>
          )}
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.airbnb.com/calendar/ical/…"
            aria-label="Calendar export link"
            className={inputClass}
            autoComplete="off"
            spellCheck={false}
          />
          <p className="text-xs text-muted-foreground">Anyone with this link can see the calendar, so it&apos;s stored encrypted and never shown again, not even here.</p>
          <div className="flex flex-wrap justify-end gap-2">
            {row && row.calendar !== "NONE" && (
              <Button variant="danger" onClick={() => save(null)} disabled={busy}>
                Remove link
              </Button>
            )}
            <Button onClick={() => save(url)} disabled={busy || !url.trim()}>
              {busy ? "Connecting" : row?.calendar === "NONE" ? "Connect calendar" : "Replace link"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
