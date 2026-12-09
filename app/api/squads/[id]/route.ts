import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserOrNull, can } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { squadNameSchema } from "@/lib/validations";
import { parseDiscordDestination } from "@/lib/discord-destination";
import { encryptSecret } from "@/lib/crypto";

// discord: a channel link/ID or webhook URL for this team's own channel; "" removes it.
const schema = z.object({ name: squadNameSchema.optional(), active: z.boolean().optional(), discord: z.string().max(500).optional() });

// Rename a team, or close it. Closing is refused while anyone or any client
// is still in it, so nothing silently ends up without a team.
export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getCurrentUserOrNull();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(user, "manageSquads")) return NextResponse.json({ error: "Only an admin changes teams." }, { status: 403 });
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });

  const squad = await prisma.squad.findFirst({ where: { id: params.id, teamId: user.teamId } });
  if (!squad) return NextResponse.json({ error: "Team not found" }, { status: 404 });

  const data: { name?: string; active?: boolean; discordChannelId?: string | null; discordWebhook?: string | null } = {};
  if (parsed.data.discord !== undefined) {
    if (parsed.data.discord.trim() === "") {
      data.discordChannelId = null;
      data.discordWebhook = null;
    } else {
      const dest = parseDiscordDestination(parsed.data.discord);
      if ("error" in dest) return NextResponse.json({ error: dest.error }, { status: 400 });
      data.discordChannelId = dest.kind === "channel" ? dest.channelId : null;
      // A webhook URL works like a password: stored encrypted, never sent back.
      data.discordWebhook = dest.kind === "webhook" ? encryptSecret(dest.url) : null;
    }
  }
  if (parsed.data.name) {
    const name = parsed.data.name;
    const clash = await prisma.squad.findFirst({ where: { teamId: user.teamId, id: { not: squad.id }, name: { equals: name, mode: "insensitive" } } });
    if (clash) return NextResponse.json({ error: `There's already a team called ${clash.name}.` }, { status: 409 });
    data.name = name;
  }
  if (parsed.data.active === false) {
    const [people, clients] = await Promise.all([
      prisma.user.count({ where: { squadId: squad.id, active: true } }),
      prisma.client.count({ where: { squadId: squad.id, active: true } }),
    ]);
    if (people || clients) {
      return NextResponse.json(
        { error: `Move its ${[people && `${people} ${people === 1 ? "person" : "people"}`, clients && `${clients} ${clients === 1 ? "client" : "clients"}`].filter(Boolean).join(" and ")} to another team first.` },
        { status: 409 }
      );
    }
    data.active = false;
  } else if (parsed.data.active === true) data.active = true;

  const updated = await prisma.squad.update({ where: { id: squad.id }, data, select: { id: true, name: true, active: true, discordChannelId: true } });
  return NextResponse.json({ squad: updated });
}
