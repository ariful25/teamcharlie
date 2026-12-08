import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { walls } from "@/lib/scope";
import { getCurrentUserOrNull, can } from "@/lib/session";
import { seriesSchema } from "@/lib/validations";
import { getTeamTimezone } from "@/lib/team-timezone";
import { startOfDayUTC } from "@/lib/time";

// A recurring task itself (Tasks, Recurring), as opposed to one day's copy
// of it on the board. Editing changes every copy it makes from now on;
// deleting stops it. Past copies are never touched: they're the record of
// what was done.

async function load(id: string) {
  const user = await getCurrentUserOrNull();
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!can(user, "manageRecurringTasks")) return { error: NextResponse.json({ error: "You can't change recurring tasks. Ask an admin." }, { status: 403 }) };
  const { teamId, clientWall } = await walls();
  const series = await prisma.task.findFirst({ where: { id, ...clientWall, isRecurringTemplate: true, deletedAt: null } });
  if (!series) return { error: NextResponse.json({ error: "Recurring task not found" }, { status: 404 }) };
  const today = startOfDayUTC(new Date(), await getTeamTimezone(teamId));
  return { user, teamId, clientWall, series, today };
}

export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const ctx = await load(id);
  if ("error" in ctx) return ctx.error;
  const { teamId, clientWall, series, today } = ctx;

  const parsed = seriesSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const d = parsed.data;

  let squadId = series.squadId;
  if (d.clientId) {
    const client = await prisma.client.findFirst({ where: { id: d.clientId, ...clientWall } });
    if (!client) return NextResponse.json({ error: "Invalid clientId" }, { status: 400 });
    squadId = client.squadId ?? squadId;
  }
  if (d.categoryId && !(await prisma.category.findFirst({ where: { id: d.categoryId, teamId } }))) {
    return NextResponse.json({ error: "Invalid categoryId" }, { status: 400 });
  }
  if (!(await prisma.shiftType.findFirst({ where: { id: d.shiftTypeId!, teamId } }))) {
    return NextResponse.json({ error: "That shift doesn't exist" }, { status: 400 });
  }

  const content = {
    title: d.title,
    clientId: d.clientId || null,
    propertyName: d.propertyName || null,
    categoryId: d.categoryId || null,
    startTime: d.startTime || null,
    dueTime: d.dueTime || null,
    priority: d.priority,
    notes: d.notes || null,
  };
  const weekly = d.repeatMode === "WEEKLY" || d.repeatMode === "CUSTOM";
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.task.update({
      where: { id: series.id },
      data: {
        ...content,
        squadId,
        shiftTypeId: d.shiftTypeId,
        // An older recurring task tied to one person becomes a shift task.
        assignedUserId: null,
        date: new Date(`${d.startDate}T00:00:00.000Z`),
        repeatMode: d.repeatMode,
        repeatDays: weekly ? Array.from(new Set(d.repeatDays)).sort() : [],
        repeatDayOfMonth: d.repeatMode === "MONTHLY" ? d.repeatDayOfMonth ?? Number(d.startDate.slice(8, 10)) : null,
      },
    });
    // Today's copy, if nobody has finished it, gets the new wording and times
    // too. Its shift and person stay: someone may already be on it.
    await tx.task.updateMany({
      where: { recurringTemplateId: series.id, date: today, deletedAt: null, status: { not: "COMPLETED" } },
      data: { ...content, squadId },
    });
    return row;
  });
  return NextResponse.json({ series: updated });
}

// ?open=remove also takes away copies from today on that nobody has
// finished; by default today's copy stays on the board.
export async function DELETE(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const ctx = await load(id);
  if ("error" in ctx) return ctx.error;
  const { user, series, today } = ctx;
  const now = new Date();
  const removeOpen = new URL(req.url).searchParams.get("open") === "remove";

  const removed = await prisma.$transaction(async (tx) => {
    await tx.task.update({ where: { id: series.id }, data: { deletedAt: now, deletedBy: user.id } });
    if (!removeOpen) return 0;
    const r = await tx.task.updateMany({
      where: { recurringTemplateId: series.id, date: { gte: today }, deletedAt: null, status: { not: "COMPLETED" } },
      data: { deletedAt: now, deletedBy: user.id },
    });
    return r.count;
  });
  return NextResponse.json({ ok: true, removedCopies: removed });
}
