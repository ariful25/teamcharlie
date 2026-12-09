import { NextRequest, NextResponse } from "next/server";
import { getCurrentUserOrNull, can } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { sendTeamTest } from "@/lib/notifications";

// Sends a test message to one team's own Discord channel (Settings, Teams).
export async function POST(req: NextRequest) {
  const user = await getCurrentUserOrNull();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(user, "manageSquads")) return NextResponse.json({ error: "Only an admin sets up team channels." }, { status: 403 });

  const { squadId } = await req.json().catch(() => ({}));
  const squad = typeof squadId === "string" ? await prisma.squad.findFirst({ where: { id: squadId, teamId: user.teamId }, select: { id: true, name: true } }) : null;
  if (!squad) return NextResponse.json({ error: "Team not found" }, { status: 404 });

  const result = await sendTeamTest({ teamId: user.teamId, squadId: squad.id }, squad.name);
  if (!result.ok) {
    const hint = /50001|Missing Access|403/.test(result.error ?? "")
      ? " The bot can't see that channel: in Discord, add the bot (or its role) to the channel's permissions."
      : "";
    return NextResponse.json({ error: `${result.error ?? "Test failed"}.${hint}` }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
