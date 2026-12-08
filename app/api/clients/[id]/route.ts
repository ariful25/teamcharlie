import { userCan } from "@/lib/session";
import { walls } from "@/lib/scope";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { clientUpdateSchema } from "@/lib/validations";

export async function GET(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { teamId, clientWall } = await walls();
  const client = await prisma.client.findFirst({ where: { id: params.id, ...clientWall } });
  if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });

  return NextResponse.json({ client });
}

// Handles both Edit Client (name/status/platforms/notes) and
// Deactivate/Reactivate Client (active: false/true) — deactivating never
// deletes anything. Historical tasks/properties/files/knowledge
// items keep their clientId and stay in the database; the client just
// disappears from active dropdowns (every list query already filters
// `active: true`, e.g. app/api/clients GET, lib/queries/tasks.ts,
// lib/queries/dashboard.ts, the knowledge-base page).
export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!(await userCan("manageClients"))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { teamId, clientWall } = await walls();
  const existing = await prisma.client.findFirst({ where: { id: params.id, ...clientWall } });
  if (!existing) return NextResponse.json({ error: "Client not found" }, { status: 404 });

  const parsed = clientUpdateSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  // Moving a client to another team is for Admin and HR only.
  const { scope } = await walls();
  if (parsed.data.squadId && parsed.data.squadId !== existing.squadId && !scope?.companyWide) {
    return NextResponse.json({ error: "Only an admin or HR moves a client to another team." }, { status: 403 });
  }
  if (parsed.data.squadId && !(await prisma.squad.findFirst({ where: { id: parsed.data.squadId, teamId, active: true } }))) {
    return NextResponse.json({ error: "That team doesn't exist." }, { status: 400 });
  }
  const client = await prisma.$transaction(async (tx) => {
    const updated = await tx.client.update({ where: { id: params.id }, data: parsed.data });
    // Its open work follows it, so the new team sees the client's tasks.
    if (parsed.data.squadId && parsed.data.squadId !== existing.squadId) {
      await tx.task.updateMany({ where: { clientId: params.id, teamId }, data: { squadId: parsed.data.squadId } });
    }
    return updated;
  });
  return NextResponse.json({ client });
}
