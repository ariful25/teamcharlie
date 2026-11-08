import { prisma } from "@/lib/prisma";
import { inSquad, reachable, type Scope } from "@/lib/scope";
import { getTeamTimezone } from "@/lib/team-timezone";
import { clientDateKey } from "@/lib/time";
import { listingPerformance, periodRange, totalPerformance, type BlockInput, type PeriodKey, type Performance, type StayInput } from "./calc";
import { marketSource, type MarketBenchmark } from "./market";

const day = (d: Date) => d.toISOString().slice(0, 10);

export type PerformanceRow = {
  id: string;
  name: string;
  clientName: string;
  calendar: "CONNECTED" | "ERROR" | "NONE";
  calendarError: string | null;
  calendarSyncedAt: Date | null;
  currency: string | null;
  perf: Performance;
  market: MarketBenchmark | null;
};

/** Every listing in the clients this person sees (one client, or all of them). */
export async function getPerformance(scope: Scope, clientId: string | null, period: PeriodKey) {
  const tz = await getTeamTimezone(scope.teamId);
  const range = periodRange(period, clientDateKey(new Date(), tz));
  const from = new Date(`${range.from}T00:00:00Z`);
  const to = new Date(`${range.to}T00:00:00Z`);

  const listings = await prisma.propertyKnowledgeItem.findMany({
    where: { client: clientId ? { id: clientId, active: true, ...reachable(scope) } : { ...inSquad(scope), active: true } },
    orderBy: [{ client: { name: "asc" } }, { internalName: "asc" }],
    select: {
      id: true,
      internalName: true,
      listingName: true,
      airbnbListingId: true,
      location: true,
      bedrooms: true,
      guestCapacity: true,
      calendarSyncedAt: true,
      calendarError: true,
      client: { select: { name: true } },
    },
  });
  const ids = listings.map((l) => l.id);
  const [stays, blocks, linked] = await Promise.all([
    prisma.guestStay.findMany({
      where: { teamId: scope.teamId, propertyId: { in: ids }, stage: { not: "CANCELLED" }, checkIn: { lt: to }, checkOut: { gt: from } },
      select: { propertyId: true, checkIn: true, checkOut: true, roomCents: true, payoutCents: true, bookedNights: true, currency: true },
    }),
    prisma.calendarBlock.findMany({ where: { propertyId: { in: ids }, start: { lt: to }, end: { gt: from } }, select: { propertyId: true, start: true, end: true, kind: true } }),
    prisma.propertyKnowledgeItem.findMany({ where: { id: { in: ids }, calendarUrl: { not: null } }, select: { id: true } }),
  ]);
  const hasLink = new Set(linked.map((l) => l.id));

  const staysBy = new Map<string, StayInput[]>();
  const currencyBy = new Map<string, string>();
  for (const s of stays) {
    if (!s.propertyId || !s.checkIn || !s.checkOut) continue;
    const list = staysBy.get(s.propertyId) ?? [];
    list.push({ checkIn: day(s.checkIn), checkOut: day(s.checkOut), roomCents: s.roomCents, payoutCents: s.payoutCents, bookedNights: s.bookedNights });
    staysBy.set(s.propertyId, list);
    if (s.currency) currencyBy.set(s.propertyId, s.currency);
  }
  const blocksBy = new Map<string, BlockInput[]>();
  for (const b of blocks) {
    const list = blocksBy.get(b.propertyId) ?? [];
    list.push({ start: day(b.start), end: day(b.end), kind: b.kind === "RESERVED" ? "RESERVED" : "BLOCKED" });
    blocksBy.set(b.propertyId, list);
  }

  const source = marketSource();
  const market = source
    ? await source
        .benchmarks(
          listings.map((l) => ({ id: l.id, airbnbListingId: l.airbnbListingId, location: l.location, bedrooms: l.bedrooms, guestCapacity: l.guestCapacity })),
          range
        )
        .catch(() => new Map<string, MarketBenchmark>())
    : new Map<string, MarketBenchmark>();

  const rows: PerformanceRow[] = listings.map((l) => ({
    id: l.id,
    name: l.internalName,
    clientName: l.client.name,
    calendar: !hasLink.has(l.id) ? "NONE" : l.calendarError ? "ERROR" : "CONNECTED",
    calendarError: hasLink.has(l.id) ? l.calendarError : null,
    calendarSyncedAt: l.calendarSyncedAt,
    currency: currencyBy.get(l.id) ?? null,
    perf: listingPerformance(range, staysBy.get(l.id) ?? [], hasLink.has(l.id) ? (blocksBy.get(l.id) ?? []) : []),
    market: market.get(l.id) ?? null,
  }));
  const currencies = new Set(rows.map((r) => r.currency).filter(Boolean));
  return {
    range,
    rows,
    total: totalPerformance(rows.map((r) => r.perf)),
    // Amounts in different currencies can't be added up.
    currency: currencies.size === 1 ? [...currencies][0]! : currencies.size === 0 ? "USD" : null,
    calendarsConnected: rows.filter((r) => r.calendar !== "NONE").length,
    marketSource: source?.name ?? null,
  };
}
