import { userCan } from "@/lib/session";
import { walls } from "@/lib/scope";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { propertyKnowledgeItemsToCsv } from "@/lib/services/property-knowledge-export";
import { notifyKnowledgeExport } from "@/lib/notifications";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // The CSV includes operational fields like wifi passwords and door codes —
  // exporting it is a bulk sensitive-data action and must be gated the same
  // way create/edit/extract already are, not left reachable by any team
  // member just because the download link exists.
  if (!(await userCan("manageKnowledgeBase"))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { teamId, clientWall } = await walls();
  const clientId = req.nextUrl.searchParams.get("clientId") ?? undefined;
  const where = { client: clientWall, ...(clientId ? { clientId } : {}) };

  const items = await prisma.propertyKnowledgeItem.findMany({
    where,
    include: { client: true },
    orderBy: [{ client: { name: "asc" } }, { internalName: "asc" }],
  });

  // Downloading a CSV is a read — it must never change a property's
  // workflow status (see property-knowledge.ts's MANUAL_KNOWLEDGE_STATUSES
  // for why PENDING/NEEDS_REVIEW/FAILED must stay meaningful). exportedAt is
  // purely informational ("last downloaded at") and intentionally does not
  // touch `status`.
  if (items.length > 0) {
    await prisma.propertyKnowledgeItem.updateMany({
      where: { id: { in: items.map((item) => item.id) } },
      data: { exportedAt: new Date() },
    });
  }

  // Best-effort visibility into who exported sensitive operational data and
  // when — never blocks or fails the download itself if Discord isn't
  // configured or is unreachable.
  const client = clientId ? items[0]?.client ?? (await prisma.client.findFirst({ where: { id: clientId, ...clientWall } })) : null;
  // Each team hears about its own clients' properties, in its own channel.
  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { name: true } });
  const perSquad = new Map<string | null, number>();
  for (const item of items) perSquad.set(item.client.squadId, (perSquad.get(item.client.squadId) ?? 0) + 1);
  await Promise.all(
    [...perSquad].map(([squadId, itemCount]) =>
      notifyKnowledgeExport(
        { teamId, squadId },
        { actorName: session.user.name ?? "Unknown user", teamName: team?.name ?? "", clientName: client?.name ?? null, itemCount }
      ).catch(() => {})
    )
  );

  const csv = propertyKnowledgeItemsToCsv(items);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="property-knowledge-base.csv"`,
    },
  });
}
