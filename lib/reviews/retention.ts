import { prisma } from "@/lib/prisma";
import { backfillStayMoney } from "@/lib/performance/service";

// Airbnb emails arrive with guest details we don't need once they're read:
// what the app uses is already saved on the stay, review and `parsed`. The
// raw text is kept for 90 days (room to re-read after a reader fix), then
// cleared. An email still waiting in the Review inbox keeps its text until a
// person deals with it. Promised on /privacy, so change both together.

export const EMAIL_TEXT_DAYS = 90;

export function emailTextCutoff(now: Date) {
  return new Date(now.getTime() - EMAIL_TEXT_DAYS * 86_400_000);
}

export async function clearOldEmailText(now = new Date()) {
  // Amounts first: the backfill reads them from this same text.
  const amounts = await backfillStayMoney();
  const { count } = await prisma.reviewInboxItem.updateMany({
    where: { receivedAt: { lt: emailTextCutoff(now) }, status: { not: "NEEDS_REVIEW" }, body: { not: "" } },
    data: { body: "" },
  });
  return { amounts, cleared: count };
}
