"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CalendarCheck2, CalendarPlus, CalendarX2, RefreshCw, Swords } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { IconTooltip } from "@/components/ui/tooltip";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { inputClass } from "@/components/shared/form-field";
import { useTeamTimezone } from "@/components/providers/team-timezone";
import { formatClientDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { PERIODS, type DayRange, type Performance, type PeriodKey } from "@/lib/performance/calc";
import type { PerformanceRow } from "@/lib/performance/queries";

type Props = {
  clients: { id: string; name: string }[];
  clientId: string | null;
  period: PeriodKey;
  range: DayRange;
  rows: PerformanceRow[];
  total: Performance;
  currency: string | null;
  calendarsConnected: number;
  marketSource: string | null;
};

const pct = (n: number | null) => (n == null ? "·" : `${Math.round(n * 100)}%`);

function money(cents: number | null, currency: string | null) {
  if (cents == null || !currency) return "·";
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(cents / 100);
}

function day(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function occupancyTone(n: number | null) {
  if (n == null) return "text-muted-foreground";
  return n >= 0.7 ? "text-success" : n >= 0.45 ? "text-foreground" : "text-warning";
}

export function PerformanceDashboard(props: Props) {
  const { rows, total, currency, range } = props;
  const router = useRouter();
  const tz = useTeamTimezone();
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState<PerformanceRow | null>(null);

  const go = (next: { clientId?: string | null; period?: PeriodKey }) => {
    const q = new URLSearchParams();
    const c = next.clientId === undefined ? props.clientId : next.clientId;
    if (c) q.set("clientId", c);
    q.set("period", next.period ?? props.period);
    router.push(`/performance?${q}`);
  };

  async function refresh() {
    setRefreshing(true);
    const res = await fetch("/api/performance/refresh", { method: "POST" });
    setRefreshing(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error ?? "Couldn't refresh");
      return;
    }
    const parts = [`${data.calendars.synced} calendar${data.calendars.synced === 1 ? "" : "s"} updated`];
    if (data.amounts.filled) parts.push(`${data.amounts.filled} booking amounts filled in`);
    if (data.calendars.failed) parts.push(`${data.calendars.failed} failed`);
    toast.success(parts.join(", "));
    router.refresh();
  }

  const unpriced = total.bookedNights - total.pricedNights;
  const mixed = currency == null;

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Performance</h1>
          <p className="mt-1 max-w-[68ch] text-sm text-muted-foreground">
            Occupancy, nightly rate and payout for every listing, from Airbnb&apos;s booking emails and each listing&apos;s calendar export. {day(range.from)} to{" "}
            {day(new Date(Date.parse(`${range.to}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10))}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          <Select
            className="w-[180px]"
            value={props.clientId ?? "all"}
            onValueChange={(id) => go({ clientId: id === "all" ? null : id })}
            options={[{ value: "all", label: "All clients" }, ...props.clients.map((c) => ({ value: c.id, label: c.name }))]}
          />
          <Select className="w-[160px]" value={props.period} onValueChange={(p) => go({ period: p as PeriodKey })} options={PERIODS.map((p) => ({ value: p.key, label: p.label }))} />
          <Button onClick={refresh} disabled={refreshing}>
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} /> {refreshing ? "Refreshing" : "Refresh"}
          </Button>
        </div>
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">No listings here yet. Add them in the Knowledge Base first.</CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Tile label="Occupancy" value={pct(total.occupancy)} hint={`${total.bookedNights} of ${total.availableNights} nights`} tone={occupancyTone(total.occupancy)} />
            <Tile label="Avg nightly rate" value={mixed ? "·" : money(total.avgRateCents, currency)} hint={mixed ? "several currencies" : "room fee per night"} />
            <Tile label="Per available night" value={mixed ? "·" : money(total.revparCents, currency)} hint="rate × occupancy" />
            <Tile label="Payout" value={mixed ? "·" : money(total.payoutCents, currency)} hint="what you earn" />
            <Tile label="Priced nights" value={`${total.pricedNights}/${total.bookedNights}`} hint={unpriced ? "some had no amount" : "every booked night"} tone={unpriced ? "text-warning" : undefined} />
            <Tile label="Calendars connected" value={`${props.calendarsConnected}/${rows.length}`} hint="for blocked nights" tone={props.calendarsConnected < rows.length ? "text-warning" : undefined} />
          </div>

          <div className="grid gap-5 lg:grid-cols-golden">
            <Card>
              <CardHeader>
                <CardTitle>How these numbers are made</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-muted-foreground">
                <p>
                  <span className="text-foreground">Booked nights</span> come from Airbnb&apos;s booking emails and, once connected, the listing&apos;s calendar. A night is counted
                  once.
                </p>
                <p>
                  <span className="text-foreground">Occupancy</span> is booked nights ÷ nights you could sell. Nights you blocked on the calendar aren&apos;t sellable, so they
                  only count once the calendar is connected. Until then occupancy can read low.
                </p>
                <p>
                  <span className="text-foreground">Rate and payout</span> are read from each booking email&apos;s host payout. When a guest changes dates, Airbnb&apos;s email
                  has no new amount, so the original value per night is carried over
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
              <CardContent className="space-y-3 text-sm text-muted-foreground">
                {props.marketSource ? (
                  <p>Market occupancy and rate from {props.marketSource} sit next to yours in the table below.</p>
                ) : (
                  <>
                    <p>Not connected yet. Your numbers above are exact; competitors&apos; numbers only exist as estimates from a market data provider such as AirDNA.</p>
                    <p>Once one is connected, the Market columns in the table fill in for each listing.</p>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Listings</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full min-w-[1040px] text-sm">
                <thead>
                  <tr className="border-y border-border/60 text-left text-xs text-muted-foreground">
                    <th className="px-5 py-2.5 font-medium">Listing</th>
                    <th className="px-3 py-2.5 font-medium">Occupancy</th>
                    <th className="px-3 py-2.5 font-medium">Booked</th>
                    <th className="px-3 py-2.5 font-medium">Blocked</th>
                    <th className="px-3 py-2.5 font-medium">Avg rate</th>
                    <th className="px-3 py-2.5 font-medium">Per available night</th>
                    <th className="px-3 py-2.5 font-medium">Payout</th>
                    <th className="px-3 py-2.5 font-medium">Market occupancy</th>
                    <th className="px-3 py-2.5 font-medium">Market rate</th>
                    <th className="px-3 py-2.5 font-medium">Calendar</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const cur = r.currency ?? currency;
                    const p = r.perf;
                    return (
                      <tr key={r.id} className="border-b border-border/40 last:border-0 hover:bg-muted/20">
                        <td className="max-w-[260px] px-5 py-3">
                          <p className="truncate font-medium">{r.name}</p>
                          {!props.clientId && <p className="truncate text-xs text-muted-foreground">{r.clientName}</p>}
                        </td>
                        <td className={cn("px-3 py-3 font-medium tabular-nums", occupancyTone(p.occupancy))}>{pct(p.occupancy)}</td>
                        <td className="px-3 py-3 tabular-nums">
                          {p.bookedNights}/{p.availableNights}
                          {p.pricedNights < p.bookedNights && (
                            <span className="block text-[11px] text-muted-foreground">{p.bookedNights - p.pricedNights} unpriced</span>
                          )}
                        </td>
                        <td className="px-3 py-3 tabular-nums text-muted-foreground">{r.calendar === "NONE" ? "·" : p.blockedNights}</td>
                        <td className="px-3 py-3 tabular-nums">
                          {money(p.avgRateCents, cur)}
                          {p.estimatedStays > 0 && <span className="block text-[11px] text-muted-foreground">dates changed, estimated</span>}
                        </td>
                        <td className="px-3 py-3 tabular-nums">{money(p.revparCents, cur)}</td>
                        <td className="px-3 py-3 tabular-nums">{money(p.pricedNights ? p.payoutCents : null, cur)}</td>
                        <td className="px-3 py-3 tabular-nums text-muted-foreground">{pct(r.market?.occupancy ?? null)}</td>
                        <td className="px-3 py-3 tabular-nums text-muted-foreground">{money(r.market?.avgRateCents ?? null, r.market?.currency ?? null)}</td>
                        <td className="px-3 py-3">
                          <CalendarStatus row={r} tz={tz} onEdit={() => setEditing(r)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}

      <CalendarDialog row={editing} onClose={() => setEditing(null)} />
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

function Tile({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: string }) {
  return (
    <div className="glass rounded-2xl px-5 py-3 shadow-card">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className={cn("mt-3 text-2xl font-semibold tabular-nums", tone)}>{value}</div>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}
