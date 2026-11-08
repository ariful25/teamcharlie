import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getScope, inSquad } from "@/lib/scope";
import { backfillStayMoney, syncStaleCalendars } from "@/lib/performance/service";
import { requireListingManager } from "@/lib/listing-health/http";

export const maxDuration = 60;

// "Refresh" on /performance: re-reads calendars older than a few hours and
// fills amounts for stays whose booking email arrived before we read them.
export async function POST() {
  const auth = await requireListingManager();
  if (auth.error) return auth.error;
  const scope = await getScope(auth.user);
  const listings = await prisma.propertyKnowledgeItem.findMany({ where: { client: inSquad(scope) }, select: { id: true } });
  const [calendars, amounts] = await Promise.all([
    syncStaleCalendars({ teamId: scope.teamId, propertyIds: listings.map((l) => l.id) }),
    backfillStayMoney(scope.teamId),
  ]);
  return NextResponse.json({ calendars, amounts });
}
