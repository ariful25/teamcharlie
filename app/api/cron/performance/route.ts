import { NextRequest, NextResponse } from "next/server";
import { backfillStayMoney, syncStaleCalendars } from "@/lib/performance/service";

// Daily Vercel cron (vercel.json): keeps every connected calendar fresh even
// when nobody opens /performance. Same CRON_SECRET guard as the others.
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const [calendars, amounts] = await Promise.all([syncStaleCalendars({}, 45_000), backfillStayMoney()]);
  return NextResponse.json({ calendars, amounts });
}
