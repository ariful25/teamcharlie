import { NextRequest, NextResponse } from "next/server";
import { clearOldEmailText } from "@/lib/reviews/retention";

// Daily Vercel cron (vercel.json): clears the text of Airbnb emails older
// than 90 days. Same CRON_SECRET guard as the others.
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await clearOldEmailText());
}
