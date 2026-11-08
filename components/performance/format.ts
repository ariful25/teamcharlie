import type { Flag } from "@/lib/performance/calc";
import type { Tone } from "@/components/ui/badge";

export const pct = (n: number | null) => (n == null ? "·" : `${Math.round(n * 100)}%`);

export function money(cents: number | null, currency: string | null) {
  if (cents == null || !currency) return "·";
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(cents / 100);
}

export function day(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** "Nov 1 to Nov 30" for a range whose `to` is exclusive. */
export function rangeLabel(range: { from: string; to: string }) {
  const last = new Date(Date.parse(`${range.to}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return `${day(range.from)} to ${day(last)}`;
}

export function occupancyTone(n: number | null) {
  if (n == null) return "text-muted-foreground";
  return n >= 0.7 ? "text-success" : n >= 0.45 ? "text-foreground" : "text-warning";
}

export const FLAGS: Record<Flag, { label: string; tone: Tone; help: string }> = {
  CALENDAR_ERROR: { label: "Calendar failing", tone: "danger", help: "The calendar link stopped working. Booked and blocked nights may be out of date." },
  NO_BOOKINGS: { label: "No bookings", tone: "warning", help: "Not a single booked night in this period." },
  LOW_OCCUPANCY: { label: "Below 45%", tone: "warning", help: "Fewer than 45% of sellable nights are booked." },
  UNPRICED: { label: "Unpriced nights", tone: "info", help: "Some booked nights have no amount: no booking email was received for them." },
  ESTIMATED: { label: "Estimated rate", tone: "neutral", help: "A guest changed dates. Airbnb sends no new amount, so the original value per night is carried over." },
  NO_CALENDAR: { label: "No calendar", tone: "neutral", help: "Blocked nights are unknown until the calendar is connected, so occupancy can read low." },
};

/** Flags that call for a person. A missing calendar shows in its own column instead. */
export const ATTENTION: Flag[] = ["CALENDAR_ERROR", "NO_BOOKINGS", "LOW_OCCUPANCY", "UNPRICED"];
