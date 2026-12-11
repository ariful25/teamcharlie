import { NextRequest, NextResponse } from "next/server";
import { getCurrentUserOrNull, can } from "@/lib/session";
import { walls } from "@/lib/scope";
import { prisma } from "@/lib/prisma";
import { PmsError } from "@/lib/pms/clients";
import { isPmsProvider, syncClientPms } from "@/lib/pms/sync";

// "Sync now" on the client page. Admin only, like connecting.
export const maxDuration = 60;

export async function POST(_req: NextRequest, props: { params: Promise<{ id: string; provider: string }> }) {
  const params = await props.params;
  const user = await getCurrentUserOrNull();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(user, "manageIntegrations")) return NextResponse.json({ error: "Only an admin syncs a client's tools." }, { status: 403 });
  if (!isPmsProvider(params.provider)) return NextResponse.json({ error: "This tool can't sync." }, { status: 400 });
  const { clientWall } = await walls();
  const client = await prisma.client.findFirst({ where: { id: params.id, ...clientWall }, select: { id: true } });
  if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });
  const integration = await prisma.clientIntegration.findUnique({ where: { clientId_provider: { clientId: client.id, provider: params.provider } } });
  if (!integration?.credentialsEnc) return NextResponse.json({ error: "Connect it first." }, { status: 400 });
  try {
    return NextResponse.json(await syncClientPms(integration.id));
  } catch (err) {
    return NextResponse.json({ error: err instanceof PmsError ? err.message : "Sync failed." }, { status: 502 });
  }
}
