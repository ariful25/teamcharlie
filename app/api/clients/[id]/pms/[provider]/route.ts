import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserOrNull, can } from "@/lib/session";
import { walls } from "@/lib/scope";
import { prisma } from "@/lib/prisma";
import { encryptSecret } from "@/lib/crypto";
import { PmsError } from "@/lib/pms/clients";
import { isPmsProvider, pmsKey, testCredentials } from "@/lib/pms/sync";

// Connect (POST) or disconnect (DELETE) a client's own Guesty, Hostaway or
// Hospitable account. Admin only (manageIntegrations). Keys are checked with
// one read-only call before they're kept, stored encrypted, and never sent
// back to the browser.

const SCHEMAS = {
  GUESTY: z.object({
    clientId: z.string().trim().min(5, "That client ID looks too short. Copy it again from Guesty.").max(200, "That client ID is too long."),
    clientSecret: z.string().trim().min(5, "That secret looks too short. Copy it again from Guesty.").max(500, "That secret is too long."),
  }),
  HOSTAWAY: z.object({
    accountId: z.string().trim().regex(/^\d{1,12}$/, "The account ID is a number."),
    apiKey: z.string().trim().min(10, "That API key looks too short. Copy it again from Hostaway.").max(500, "That API key is too long."),
  }),
  HOSPITABLE: z.object({ token: z.string().trim().min(20, "That token looks too short. Copy the whole token from Hospitable.").max(5000, "That token is too long.") }),
} as const;

async function guard(id: string, provider: string) {
  const user = await getCurrentUserOrNull();
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!can(user, "manageIntegrations")) return { error: NextResponse.json({ error: "Only an admin connects a client's tools." }, { status: 403 }) };
  if (!isPmsProvider(provider)) return { error: NextResponse.json({ error: "This tool can't be connected." }, { status: 400 }) };
  const { clientWall } = await walls();
  const client = await prisma.client.findFirst({ where: { id, ...clientWall }, select: { id: true } });
  if (!client) return { error: NextResponse.json({ error: "Client not found" }, { status: 404 }) };
  return { user, client, provider };
}

export async function POST(req: NextRequest, props: { params: Promise<{ id: string; provider: string }> }) {
  const params = await props.params;
  const g = await guard(params.id, params.provider);
  if (g.error) return g.error;
  const parsed = SCHEMAS[g.provider].safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the fields." }, { status: 400 });

  const where = { clientId_provider: { clientId: g.client.id, provider: g.provider } };
  const before = await prisma.clientIntegration.findUnique({ where });
  const integration = await prisma.clientIntegration.upsert({
    where,
    create: { clientId: g.client.id, provider: g.provider, status: "NEEDS_AUTHORIZATION" },
    update: {},
  });
  // Keep the new key only if the PMS accepts it; otherwise put back what was there.
  await prisma.clientIntegration.update({
    where: { id: integration.id },
    data: { credentialsEnc: encryptSecret(JSON.stringify(parsed.data)), accessTokenEnc: null, accessTokenExpiresAt: null },
  });
  try {
    const found = await testCredentials({ ...parsed.data, provider: pmsKey(g.provider) } as never, integration.id);
    const now = new Date();
    await prisma.clientIntegration.update({
      where: { id: integration.id },
      data: { status: "CONNECTED", connectedAt: now, lastCheckedAt: now, lastError: null, connectedById: g.user.id },
    });
    return NextResponse.json({ ok: true, ...found });
  } catch (err) {
    await prisma.clientIntegration.update({
      where: { id: integration.id },
      data: {
        credentialsEnc: before?.credentialsEnc ?? null,
        accessTokenEnc: before?.accessTokenEnc ?? null,
        accessTokenExpiresAt: before?.accessTokenExpiresAt ?? null,
        status: before?.status ?? "NOT_CONNECTED",
      },
    });
    const message = err instanceof PmsError ? err.message : "Couldn't reach the PMS. Try again.";
    if (!(err instanceof PmsError)) console.error("PMS connect failed", err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(_req: NextRequest, props: { params: Promise<{ id: string; provider: string }> }) {
  const params = await props.params;
  const g = await guard(params.id, params.provider);
  if (g.error) return g.error;
  await prisma.clientIntegration.updateMany({
    where: { clientId: g.client.id, provider: g.provider },
    data: { credentialsEnc: null, accessTokenEnc: null, accessTokenExpiresAt: null, status: "NOT_CONNECTED", lastError: null, lastSyncSummary: undefined },
  });
  return NextResponse.json({ ok: true });
}
