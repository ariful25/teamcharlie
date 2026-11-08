import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { ListingHealthError } from "@/lib/listing-health/service";
import { stayMoneyData } from "@/lib/reviews/service";
import { isAirbnbCalendarUrl, parseCalendar } from "./ical";

// Calendar sync and the payout backfill behind /performance. The export link
// is the only secret here: encrypted at rest, omitted from every other query
// (lib/prisma.ts), never sent back to a browser.

const SYNC_EVERY_MS = 3 * 60 * 60 * 1000;
const MAX_BYTES = 2_000_000;

/** Saves (or clears) a listing's calendar link, then syncs it once so a bad link fails right away. */
export async function setCalendarUrl(propertyId: string, raw: string | null) {
  const url = raw?.trim() || null;
  if (url && !isAirbnbCalendarUrl(url)) {
    throw new ListingHealthError("That isn't an Airbnb calendar export link. On Airbnb: Calendar, Availability, Sync calendars, Export calendar.");
  }
  if (!url) {
    await prisma.propertyKnowledgeItem.update({ where: { id: propertyId }, data: { calendarUrl: null, calendarError: null, calendarSyncedAt: null } });
    return { connected: false };
  }
  await prisma.propertyKnowledgeItem.update({ where: { id: propertyId }, data: { calendarUrl: encryptSecret(url), calendarError: null } });
  const result = await syncCalendar(propertyId);
  return { connected: true, ...result };
}

async function fetchCalendar(url: string): Promise<string> {
  let target = url;
  // One redirect at most, and only to another Airbnb calendar link.
  for (let hop = 0; hop < 2; hop++) {
    const res = await fetch(target, { redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { accept: "text/calendar" } });
    if (res.status >= 300 && res.status < 400) {
      const next = new URL(res.headers.get("location") ?? "", target).toString();
      if (!isAirbnbCalendarUrl(next)) throw new Error("Airbnb redirected the link somewhere unexpected.");
      target = next;
      continue;
    }
    if (res.status === 404 || res.status === 410) throw new Error("Airbnb says this link no longer exists. Export a fresh link from the listing's calendar.");
    if (!res.ok) throw new Error(`Airbnb answered ${res.status}. We'll try again later.`);
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new Error("The calendar file is unexpectedly large.");
    if (!text.includes("BEGIN:VCALENDAR")) throw new Error("The link didn't return a calendar.");
    return text;
  }
  throw new Error("Too many redirects.");
}

export async function syncCalendar(propertyId: string) {
  const row = await prisma.propertyKnowledgeItem.findUnique({ where: { id: propertyId }, select: { calendarUrl: true } });
  const url = row?.calendarUrl ? decryptSecret(row.calendarUrl) : null;
  if (!url) return { ok: false, error: "No calendar link saved." };
  try {
    const events = parseCalendar(await fetchCalendar(url));
    const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
    await prisma.$transaction([
      // The export is the truth for today onwards; finished stretches stay as history.
      prisma.calendarBlock.deleteMany({ where: { propertyId, end: { gt: today } } }),
      prisma.calendarBlock.createMany({
        data: events.map((e) => ({ propertyId, uid: e.uid.slice(0, 300), start: new Date(`${e.start}T00:00:00Z`), end: new Date(`${e.end}T00:00:00Z`), kind: e.kind, code: e.code })),
        skipDuplicates: true,
      }),
      prisma.propertyKnowledgeItem.update({ where: { id: propertyId }, data: { calendarSyncedAt: new Date(), calendarError: null } }),
    ]);
    return { ok: true, events: events.length };
  } catch (err) {
    const error = err instanceof Error && err.name !== "TimeoutError" ? err.message : "Airbnb didn't answer in time. We'll try again later.";
    await prisma.propertyKnowledgeItem.update({ where: { id: propertyId }, data: { calendarError: error.slice(0, 300) } });
    return { ok: false, error };
  }
}

/** Calendars not synced in the last few hours, oldest first, within a time budget. */
export async function syncStaleCalendars(where: { teamId?: string; propertyIds?: string[] } = {}, budgetMs = 40_000) {
  const started = Date.now();
  const due = await prisma.propertyKnowledgeItem.findMany({
    where: {
      calendarUrl: { not: null },
      OR: [{ calendarSyncedAt: null }, { calendarSyncedAt: { lt: new Date(Date.now() - SYNC_EVERY_MS) } }],
      ...(where.teamId ? { client: { teamId: where.teamId } } : {}),
      ...(where.propertyIds ? { id: { in: where.propertyIds } } : {}),
    },
    orderBy: { calendarSyncedAt: { sort: "asc", nulls: "first" } },
    select: { id: true },
  });
  let synced = 0;
  let failed = 0;
  // Five at a time: polite to Airbnb, fast enough for a portfolio.
  for (let i = 0; i < due.length && Date.now() - started < budgetMs; i += 5) {
    const results = await Promise.all(due.slice(i, i + 5).map((l) => syncCalendar(l.id)));
    for (const r of results) r.ok ? synced++ : failed++;
  }
  return { due: due.length, synced, failed };
}

/** Stays booked before amounts were read: take them from the stored booking email. */
export async function backfillStayMoney(teamId?: string, limit = 500) {
  const stays = await prisma.guestStay.findMany({ where: { payoutCents: null, stage: { not: "CANCELLED" }, ...(teamId ? { teamId } : {}) }, select: { id: true } });
  const items = await prisma.reviewInboxItem.findMany({
    where: { kind: "CONFIRMED", body: { contains: "YOU EARN" }, stayId: { in: stays.map((s) => s.id) } },
    orderBy: { receivedAt: "asc" },
    take: limit,
    select: { stayId: true, body: true },
  });
  let filled = 0;
  for (const item of items) {
    const money = stayMoneyData(item.body);
    if (!money || !item.stayId) continue;
    await prisma.guestStay.updateMany({ where: { id: item.stayId, payoutCents: null }, data: money });
    filled++;
  }
  return { checked: items.length, filled };
}
