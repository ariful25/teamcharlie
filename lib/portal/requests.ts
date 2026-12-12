// Server-side ONLY. Owner requests: each one is also a task for the client's
// team, and finishing that task closes the request.
import { prisma } from "@/lib/prisma";
import { notifyTaskCreated } from "@/lib/notifications";
import { pushTaskAssigned } from "@/lib/push/notify";
import { getTeamTimezone } from "@/lib/team-timezone";
import { startOfDayUTC } from "@/lib/time";
import type { PortalUser } from "./session";
import { requestIdFromSourceRef, requestSourceRef, requestTask, type RequestKind } from "./rules";

export async function createClientRequest(owner: PortalUser, input: { kind: RequestKind; message: string; propertyId?: string | null }) {
  const listing = input.propertyId
    ? await prisma.propertyKnowledgeItem.findFirst({ where: { id: input.propertyId, clientId: owner.clientId }, select: { id: true, internalName: true, listingName: true } })
    : null;
  if (input.propertyId && !listing) return null;
  const client = await prisma.client.findFirstOrThrow({ where: { id: owner.clientId, teamId: owner.teamId }, select: { name: true, squadId: true } });
  const today = startOfDayUTC(new Date(), await getTeamTimezone(owner.teamId));
  const task = requestTask(input.kind, client.name, listing?.internalName ?? null, `${input.message}\n\nFrom ${owner.name} (owner portal).`);
  // The client's team lead picks it up (the longest-serving active one if
  // there are several). No team or no lead: it stays unassigned on the board.
  const lead = client.squadId
    ? await prisma.user.findFirst({
        where: { teamId: owner.teamId, squadId: client.squadId, role: "TEAM_LEAD", active: true },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      })
    : null;

  const saved = await prisma.$transaction(async (tx) => {
    const request = await tx.clientRequest.create({
      data: { teamId: owner.teamId, clientId: owner.clientId, clientUserId: owner.id, propertyId: listing?.id ?? null, kind: input.kind, message: input.message },
    });
    const created = await tx.task.create({
      data: {
        teamId: owner.teamId,
        squadId: client.squadId,
        clientId: owner.clientId,
        propertyName: listing?.internalName ?? null,
        title: task.title,
        description: task.description,
        priority: task.priority,
        date: today,
        assignedUserId: lead?.id ?? null,
        sourceRef: requestSourceRef(request.id),
      },
    });
    return tx.clientRequest.update({
      where: { id: request.id },
      data: { taskId: created.id },
      select: { id: true, kind: true, message: true, status: true, createdAt: true, taskId: true },
    });
  });

  // Tell the team: its Discord channel (with the Complete button) and the
  // lead's phone. Best effort: the request is saved either way.
  try {
    const created = await prisma.task.findUniqueOrThrow({ where: { id: saved.taskId! }, include: { client: true, assignedUser: true } });
    const from = `${owner.name} (owner)`;
    await notifyTaskCreated(owner.teamId, created, from);
    await pushTaskAssigned(owner.teamId, created, { id: `owner:${owner.id}`, name: from }, null);
  } catch (err) {
    console.error("Owner request saved, but the team alert failed", err);
  }
  const { taskId: _taskId, ...request } = saved;
  return request;
}

/** Called when a task is completed on the board (app/api/tasks/[id]). */
export async function onClientRequestTaskCompleted(teamId: string, sourceRef: string | null) {
  const id = requestIdFromSourceRef(sourceRef);
  if (!id) return;
  await prisma.clientRequest.updateMany({ where: { id, teamId, status: "OPEN" }, data: { status: "DONE", resolvedAt: new Date() } });
}
