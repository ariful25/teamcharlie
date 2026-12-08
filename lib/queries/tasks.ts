import { prisma } from "@/lib/prisma";
import { getTeamTimezone } from "@/lib/team-timezone";
import { startOfDayUTC } from "@/lib/time";
import { releaseAt } from "@/lib/tasks/visibility";
import { inSquad, type Scope } from "@/lib/scope";
import { describeRepeat, nextDueOn } from "@/lib/tasks/recurrence";

export async function getTasksPageData(scope: Scope) {
  const { teamId } = scope;
  const tz = await getTeamTimezone(teamId);
  const today = startOfDayUTC(new Date(), tz);
  const [rows, future, series, clients, employees, categories, shiftTypes] = await Promise.all([
    prisma.task.findMany({
      where: {
        ...inSquad(scope),
        deletedAt: null,
        // Templates are the recurrence rule, not a to-do item themselves —
        // they never get marked COMPLETED, so without this they'd get
        // caught by the "carried over" branch below and sit on the board
        // forever. Only the generated instances belong here.
        isRecurringTemplate: false,
        // Today's tasks (any status), plus anything from an earlier day
        // that's still not COMPLETED — incomplete work stays on the board
        // until someone actually deals with it, instead of silently
        // dropping off the moment its original day ends.
        OR: [{ date: today }, { date: { lt: today }, status: { not: "COMPLETED" } }],
      },
      include: { client: true, category: true, assignedUser: true, shiftType: true },
      orderBy: { startTime: "asc" },
    }),
    // Tasks dated after today aren't on today's board, but they must be
    // findable: before this, a task saved for tomorrow showed "Task created"
    // and then appeared nowhere until its day came.
    prisma.task.findMany({
      where: { ...inSquad(scope), deletedAt: null, isRecurringTemplate: false, date: { gt: today }, status: { not: "COMPLETED" } },
      include: { client: true, category: true, assignedUser: true, shiftType: true },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      take: 200,
    }),
    // Recurring series, to list the ones with nothing on the board today.
    prisma.task.findMany({
      where: { ...inSquad(scope), deletedAt: null, isRecurringTemplate: true },
      select: { id: true, title: true, date: true, repeatMode: true, repeatDays: true, repeatDayOfMonth: true, client: { select: { name: true } } },
    }),
    prisma.client.findMany({ where: { ...inSquad(scope), active: true }, orderBy: { name: "asc" } }),
    prisma.user.findMany({ where: { ...inSquad(scope), active: true }, orderBy: { name: "asc" } }),
    prisma.category.findMany({ where: { teamId }, orderBy: { name: "asc" } }),
    prisma.shiftType.findMany({ where: { teamId, active: true }, orderBy: { startTime: "asc" } }),
  ]);

  // releaseAt tells the board when a shift's recurring task joins it; the
  // board itself hides "later" and long-completed tasks (lib/tasks/visibility).
  const tasks = rows.map((t) => ({ ...t, releaseAt: releaseAt(t, tz)?.toISOString() ?? null }));
  const upcoming = future.map((t) => ({ ...t, releaseAt: null as string | null }));
  // A series with an instance today is already on the board.
  const onBoard = new Set(rows.map((t) => t.recurringTemplateId).filter(Boolean));
  const upcomingSeries = series
    .filter((t) => !onBoard.has(t.id))
    .map((t) => ({ id: t.id, title: t.title, client: t.client?.name ?? null, repeatMode: t.repeatMode, next: nextDueOn(t, today)?.toISOString() ?? null }))
    .filter((t) => t.next && t.next > today.toISOString())
    .sort((a, b) => a.next!.localeCompare(b.next!));
  return { tasks, upcoming, upcomingSeries, clients, employees, categories, shiftTypes };
}

export type TaskHistoryFilters = {
  status?: "ALL" | "COMPLETED" | "DELETED";
  clientId?: string;
  assignedUserId?: string;
  from?: string; // "yyyy-MM-dd"
  to?: string; // "yyyy-MM-dd"
};

// Everything that's left the daily board the normal way — completed or
// deleted — so a task that's "done" or "removed" stays findable by date
// instead of just being gone. Templates are excluded; they're a recurrence
// rule, not a task someone did or didn't do.
export async function getTaskHistory(scope: Scope, filters: TaskHistoryFilters = {}) {
  const statusFilter = filters.status ?? "ALL";
  const where: Record<string, unknown> = { ...inSquad(scope), isRecurringTemplate: false };

  if (statusFilter === "COMPLETED") {
    where.status = "COMPLETED";
    where.deletedAt = null;
  } else if (statusFilter === "DELETED") {
    where.deletedAt = { not: null };
  } else {
    where.OR = [{ status: "COMPLETED", deletedAt: null }, { deletedAt: { not: null } }];
  }

  if (filters.clientId) where.clientId = filters.clientId;
  if (filters.assignedUserId) where.assignedUserId = filters.assignedUserId;
  if (filters.from || filters.to) {
    where.date = {
      ...(filters.from ? { gte: new Date(`${filters.from}T00:00:00.000Z`) } : {}),
      ...(filters.to ? { lte: new Date(`${filters.to}T00:00:00.000Z`) } : {}),
    };
  }

  return prisma.task.findMany({
    where,
    include: { client: true, category: true, assignedUser: true, shiftType: true },
    orderBy: { date: "desc" },
    take: 300,
  });
}

export type TasksPageData = Awaited<ReturnType<typeof getTasksPageData>>;
/** One task as the board receives it (Dates arrive as Dates from the server component). */
export type BoardTask = TasksPageData["tasks"][number];

// Tasks, Recurring: every recurring task in view, with its schedule in
// words, the next day it makes a copy and today's copy if there is one.
export async function getRecurringTasks(scope: Scope) {
  const tz = await getTeamTimezone(scope.teamId);
  const today = startOfDayUTC(new Date(), tz);
  const [series, copies] = await Promise.all([
    prisma.task.findMany({
      where: { ...inSquad(scope), deletedAt: null, isRecurringTemplate: true },
      include: { client: { select: { id: true, name: true } }, category: { select: { id: true, name: true } }, shiftType: { select: { id: true, name: true, startTime: true } }, assignedUser: { select: { name: true } } },
      orderBy: [{ startTime: "asc" }, { title: "asc" }],
    }),
    prisma.task.findMany({
      where: { ...inSquad(scope), deletedAt: null, date: today, recurringTemplateId: { not: null } },
      select: { recurringTemplateId: true, status: true, assignedUser: { select: { name: true } } },
    }),
  ]);
  const todayOf = new Map(copies.map((c) => [c.recurringTemplateId, c]));
  return series.map((t) => {
    const copy = todayOf.get(t.id);
    return {
      id: t.id,
      title: t.title,
      notes: t.notes,
      propertyName: t.propertyName,
      priority: t.priority,
      startTime: t.startTime,
      dueTime: t.dueTime,
      client: t.client,
      category: t.category,
      shiftType: t.shiftType,
      // Older recurring tasks were tied to one person; they keep running until given a shift.
      legacyAssignee: t.shiftTypeId ? null : t.assignedUser?.name ?? null,
      startDate: t.date.toISOString().slice(0, 10),
      repeatMode: t.repeatMode,
      repeatDays: t.repeatDays,
      repeatDayOfMonth: t.repeatDayOfMonth,
      schedule: describeRepeat(t),
      next: nextDueOn(t, today)?.toISOString().slice(0, 10) ?? null,
      today: copy ? { status: copy.status, assignee: copy.assignedUser?.name ?? null } : null,
    };
  });
}

export type RecurringTask = Awaited<ReturnType<typeof getRecurringTasks>>[number];
