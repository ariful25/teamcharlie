// Occupancy and pricing for one listing over a date range. Pure, tested in
// scripts/test-performance.ts (`npm run test:performance`).
//
// A night is booked when a stay from the booking emails or a "Reserved" day
// on the calendar export covers it (counted once). Blocked nights only come
// from the calendar export and don't count as available, so occupancy is
// booked ÷ (nights − blocked). Without a calendar nothing is known to be
// blocked, and the row says so.

export type DayRange = { from: string; to: string }; // yyyy-MM-dd, `to` exclusive

export type StayInput = {
  checkIn: string;
  checkOut: string;
  /** From the booking email; null when we never saw it. */
  roomCents: number | null;
  payoutCents: number | null;
  /** Nights at booking time. When the dates changed since, value per night is carried over. */
  bookedNights: number | null;
};

export type BlockInput = { start: string; end: string; kind: "RESERVED" | "BLOCKED" };

export type Performance = {
  nights: number;
  bookedNights: number;
  blockedNights: number;
  availableNights: number;
  occupancy: number | null; // 0 to 1
  /** Booked nights we know the price of (from a booking email). */
  pricedNights: number;
  roomCents: number;
  payoutCents: number;
  /** Room revenue per priced night. */
  avgRateCents: number | null;
  /** Room revenue per available night, scaled up for nights we couldn't price. */
  revparCents: number | null;
  /** Stays whose dates changed after booking: their value per night is an estimate. */
  estimatedStays: number;
};

const DAY = 86_400_000;
const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

function* nightsOf(start: string, end: string, range: DayRange) {
  const from = Math.max(ms(start), ms(range.from));
  const to = Math.min(ms(end), ms(range.to));
  for (let t = from; t < to; t += DAY) yield iso(t);
}

export function rangeNights(range: DayRange) {
  return Math.max(0, Math.round((ms(range.to) - ms(range.from)) / DAY));
}

/** Which nights in the range are booked, which are blocked, and what each priced night earned. */
function nightSets(range: DayRange, stays: StayInput[], blocks: BlockInput[]) {
  const booked = new Set<string>();
  const priced = new Map<string, { room: number; payout: number }>();
  let estimatedStays = 0;

  for (const s of stays) {
    const length = Math.round((ms(s.checkOut) - ms(s.checkIn)) / DAY);
    if (length <= 0) continue;
    const perNightBase = s.bookedNights && s.bookedNights > 0 ? s.bookedNights : length;
    const touches = ms(s.checkIn) < ms(range.to) && ms(s.checkOut) > ms(range.from);
    if (touches && s.roomCents != null && s.bookedNights != null && s.bookedNights !== length) estimatedStays++;
    for (const night of nightsOf(s.checkIn, s.checkOut, range)) {
      booked.add(night);
      if (s.roomCents != null && s.payoutCents != null) priced.set(night, { room: s.roomCents / perNightBase, payout: s.payoutCents / perNightBase });
    }
  }
  for (const b of blocks) if (b.kind === "RESERVED") for (const night of nightsOf(b.start, b.end, range)) booked.add(night);

  const blocked = new Set<string>();
  for (const b of blocks) if (b.kind === "BLOCKED") for (const night of nightsOf(b.start, b.end, range)) if (!booked.has(night)) blocked.add(night);
  return { booked, blocked, priced, estimatedStays };
}

export function listingPerformance(range: DayRange, stays: StayInput[], blocks: BlockInput[]): Performance {
  const { booked, blocked, priced, estimatedStays } = nightSets(range, stays, blocks);
  const nights = rangeNights(range);
  const availableNights = nights - blocked.size;
  let roomCents = 0;
  let payoutCents = 0;
  for (const v of priced.values()) {
    roomCents += v.room;
    payoutCents += v.payout;
  }
  const avgRate = priced.size ? roomCents / priced.size : null;
  return {
    nights,
    bookedNights: booked.size,
    blockedNights: blocked.size,
    availableNights,
    occupancy: availableNights > 0 ? booked.size / availableNights : null,
    pricedNights: priced.size,
    roomCents: Math.round(roomCents),
    payoutCents: Math.round(payoutCents),
    avgRateCents: avgRate == null ? null : Math.round(avgRate),
    revparCents: avgRate != null && availableNights > 0 ? Math.round((avgRate * booked.size) / availableNights) : null,
    estimatedStays,
  };
}

/** Portfolio totals: nights add up, rates are re-derived (never averaged). */
export function totalPerformance(rows: Performance[]): Performance {
  const sum = (k: keyof Performance) => rows.reduce((a, r) => a + ((r[k] as number | null) ?? 0), 0);
  const bookedNights = sum("bookedNights");
  const availableNights = sum("availableNights");
  const pricedNights = sum("pricedNights");
  const roomCents = sum("roomCents");
  const avgRate = pricedNights ? roomCents / pricedNights : null;
  return {
    nights: sum("nights"),
    bookedNights,
    blockedNights: sum("blockedNights"),
    availableNights,
    occupancy: availableNights > 0 ? bookedNights / availableNights : null,
    pricedNights,
    roomCents,
    payoutCents: sum("payoutCents"),
    avgRateCents: avgRate == null ? null : Math.round(avgRate),
    revparCents: avgRate != null && availableNights > 0 ? Math.round((avgRate * bookedNights) / availableNights) : null,
    estimatedStays: sum("estimatedStays"),
  };
}

export type PeriodKey = "last30" | "next30" | "next90" | "thisMonth" | "lastMonth";
export const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: "last30", label: "Last 30 days" },
  { key: "next30", label: "Next 30 days" },
  { key: "next90", label: "Next 90 days" },
  { key: "thisMonth", label: "This month" },
  { key: "lastMonth", label: "Last month" },
];

export type DayPoint = { date: string; booked: number; available: number };

/** Portfolio occupancy night by night: how many listings were booked, out of those that could be sold. */
export function dailyOccupancy(range: DayRange, listings: { stays: StayInput[]; blocks: BlockInput[] }[]): DayPoint[] {
  const days: DayPoint[] = [];
  for (let t = ms(range.from); t < ms(range.to); t += DAY) days.push({ date: iso(t), booked: 0, available: listings.length });
  const index = new Map(days.map((d, i) => [d.date, i]));
  for (const l of listings) {
    const { booked, blocked } = nightSets(range, l.stays, l.blocks);
    for (const night of booked) days[index.get(night)!]!.booked++;
    for (const night of blocked) days[index.get(night)!]!.available--;
  }
  return days;
}

/**
 * The stretch to compare against, only when both are finished: a period that
 * runs into the future is still filling up, so a change would mislead.
 */
export function previousRange(key: PeriodKey, range: DayRange): DayRange | null {
  if (key === "last30") return { from: iso(ms(range.from) - 30 * DAY), to: range.from };
  if (key === "lastMonth") {
    const [y, m] = range.from.split("-").map(Number);
    return { from: iso(Date.UTC(y!, m! - 2, 1)), to: range.from };
  }
  return null;
}

export type Flag = "CALENDAR_ERROR" | "NO_CALENDAR" | "NO_BOOKINGS" | "LOW_OCCUPANCY" | "UNPRICED" | "ESTIMATED";

export const LOW_OCCUPANCY = 0.45;

/** What a person should look at on this listing, most urgent first. */
export function flagsFor(perf: Performance, calendar: "CONNECTED" | "ERROR" | "NONE"): Flag[] {
  const flags: Flag[] = [];
  if (calendar === "ERROR") flags.push("CALENDAR_ERROR");
  if (perf.availableNights > 0 && perf.bookedNights === 0) flags.push("NO_BOOKINGS");
  else if (perf.occupancy != null && perf.occupancy < LOW_OCCUPANCY) flags.push("LOW_OCCUPANCY");
  if (perf.pricedNights < perf.bookedNights) flags.push("UNPRICED");
  if (perf.estimatedStays > 0) flags.push("ESTIMATED");
  if (calendar === "NONE") flags.push("NO_CALENDAR");
  return flags;
}

/** `today` is the team's calendar day (yyyy-MM-dd). */
export function periodRange(key: PeriodKey, today: string): DayRange {
  const t = ms(today);
  const [y, m] = today.split("-").map(Number);
  const month = (yy: number, mm: number) => iso(Date.UTC(yy, mm - 1, 1));
  switch (key) {
    case "last30":
      return { from: iso(t - 30 * DAY), to: today };
    case "next30":
      return { from: today, to: iso(t + 30 * DAY) };
    case "next90":
      return { from: today, to: iso(t + 90 * DAY) };
    case "thisMonth":
      return { from: month(y, m), to: month(y, m + 1) };
    case "lastMonth":
      return { from: month(y, m - 1), to: month(y, m) };
  }
}
