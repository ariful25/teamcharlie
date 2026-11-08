import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { setCalendarUrl } from "@/lib/performance/service";
import { listingHealthErrorResponse, requireListingManager } from "@/lib/listing-health/http";

const schema = z.object({ url: z.string().max(1000).nullable() });

// Saves or removes a listing's Airbnb calendar export link. The link itself
// is never sent back: the answer only says whether the first sync worked.
export async function PUT(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const auth = await requireListingManager({ propertyId: id });
  if (auth.error) return auth.error;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  try {
    return NextResponse.json(await setCalendarUrl(id, parsed.data.url));
  } catch (err) {
    return listingHealthErrorResponse(err, "Couldn't save the calendar link.");
  }
}
