import { getCurrentUser } from "@/lib/session";
import { getScope, inSquad } from "@/lib/scope";
import { getTasksPageData } from "@/lib/queries/tasks";
import { runTeamMaintenance } from "@/lib/services/team-maintenance";
import { TasksBoard } from "@/components/tasks/tasks-board";

export default async function TasksPage() {
  const currentUser = await getCurrentUser();
  await runTeamMaintenance(currentUser.teamId);

  const { tasks, upcoming, upcomingSeries, clients, employees, categories, shiftTypes } = await getTasksPageData(await getScope(currentUser));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Tasks</h1>
        <p className="mt-1 text-sm text-muted-foreground">Everything due today.<span className="hidden md:inline"> Drag a card to change its status.</span></p>
      </div>
      <TasksBoard
        tasks={tasks}
        upcoming={upcoming}
        upcomingSeries={upcomingSeries}
        clients={clients}
        employees={employees}
        categories={categories}
        shiftTypes={shiftTypes}
        currentUserId={currentUser.id}
      />
    </div>
  );
}
