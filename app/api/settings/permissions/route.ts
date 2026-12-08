import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { getCurrentUserOrNull } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { applyGrid, parseGrants } from "@/lib/permissions/catalog";

const schema = z.object({ grid: z.record(z.string(), z.array(z.string())) });

// Settings, Permissions. Only admins change who may do what: this is never
// itself a box anyone can be given. Every ticked or unticked box is logged.
export async function PUT(req: NextRequest) {
  const user = await getCurrentUserOrNull();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ error: "Only an admin changes permissions." }, { status: 403 });

  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });

  const result = await prisma.$transaction(async (tx) => {
    // Read inside the transaction so two admins saving at once log against what was really there.
    const settings = await tx.teamSettings.findUnique({ where: { teamId: user.teamId }, select: { permissions: true } });
    const applied = applyGrid(parseGrants(settings?.permissions), parsed.data.grid);
    if ("error" in applied) return applied;
    const value = Object.keys(applied.grants).length ? (applied.grants as Prisma.InputJsonValue) : Prisma.DbNull;
    await tx.teamSettings.upsert({
      where: { teamId: user.teamId },
      update: { permissions: value },
      create: { teamId: user.teamId, permissions: value },
    });
    if (applied.changes.length) {
      await tx.permissionChange.createMany({
        data: applied.changes.map((c) => ({ teamId: user.teamId, action: c.action, role: c.role, allowed: c.allowed, changedById: user.id })),
      });
    }
    return applied;
  });

  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ changed: result.changes.length });
}
