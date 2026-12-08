import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { getCurrentUser, can } from "@/lib/session";
import { getScope, inSquad } from "@/lib/scope";
import { prisma } from "@/lib/prisma";
import { getRecurringTasks } from "@/lib/queries/tasks";
import { RecurringTasksView } from "@/components/tasks/recurring-tasks-view";

export default async function RecurringTasksPage() {
  const currentUser = await getCurrentUser();
  const scope = await getScope(currentUser);
  const [series, shifts, clients, categories] = await Promise.all([
    getRecurringTasks(scope),
    prisma.shiftType.findMany({ where: { teamId: currentUser.teamId, active: true }, orderBy: { startTime: "asc" }, select: { id: true, name: true, startTime: true } }),
    prisma.client.findMany({ where: { ...inSquad(scope), active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.category.findMany({ where: { teamId: currentUser.teamId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  return (
    <div className="space-y-8">
      <div>
        <Link href="/tasks" className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ChevronLeft className="h-3.5 w-3.5" /> Tasks
        </Link>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Recurring tasks</h1>
        <p className="mt-1 text-sm text-muted-foreground">The tasks each shift repeats. Change one here and every copy it makes from now on follows.</p>
      </div>
      <RecurringTasksView series={series} shifts={shifts} clients={clients} categories={categories} canManage={can(currentUser, "manageRecurringTasks")} />
    </div>
  );
}
