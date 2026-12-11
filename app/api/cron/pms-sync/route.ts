import { NextRequest, NextResponse } from "next/server";
import { syncDuePms } from "@/lib/pms/sync";

// Daily Vercel cron (vercel.json): syncs every connected Guesty, Hostaway and
// Hospitable account, longest-ago first, until the time budget runs out (the
// rest go first tomorrow). Same CRON_SECRET guard as the others.
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await syncDuePms(45_000));
}
