// Server-side ONLY. Fans every notification out to the channels of the event's
// own team — one call site per event, so adding a channel later only means
// editing this file.
//
// Routing:
// - Discord: every team (Squad: Alfa, Bravo...) has its own channel, set by an
//   admin in Settings, Teams. A message goes to the channel of the team it
//   belongs to (the task's team, the person's team, the client's team) and
//   nowhere else. There is no shared company channel and no fallback: a team
//   without a channel gets no Discord messages, and an event with no team
//   (an admin's own check-in) posts nothing.
// - Slack: unchanged, the home team's (HOME_TEAM_SLUG) env-configured app only.
//
// Each sender is a best-effort no-op ({ ok: false }) when its channel isn't
// configured, so call sites never need to guard on that.

import { prisma } from "@/lib/prisma";
import { HOME_TEAM_SLUG } from "@/lib/brand";
import { decryptSecret } from "@/lib/crypto";
import * as discord from "@/lib/discord";
import * as discordBot from "@/lib/discord-bot";
import * as slack from "@/lib/slack-bot";

type DiscordUser = { name: string; discordUserId?: string | null };
type SlackUser = { name: string; slackUserId?: string | null };
type NotifyUser = DiscordUser & SlackUser;

type TaskForNotify = {
  id: string;
  title: string;
  priority: string;
  status?: string;
  dueTime?: string | null;
  propertyName?: string | null;
  squadId?: string | null;
  client?: { name: string } | null;
  assignedUser?: NotifyUser | null;
};

type Result = { ok: boolean; error?: string };

/** Who an event belongs to: the company, and the team inside it. */
export type Audience = { teamId: string; squadId: string | null | undefined };

const NO_CHANNEL: Result = { ok: false, error: "This team has no Discord channel yet" };

/** The team's own Discord channel, or null. Always checks the team belongs
 *  to the company, so a stray squadId can never reach another company. */
export async function squadTarget(to: Audience): Promise<discordBot.TaskTarget | null> {
  if (!to.squadId) return null;
  const squad = await prisma.squad.findFirst({
    where: { id: to.squadId, teamId: to.teamId },
    select: { discordChannelId: true, discordWebhook: true },
  });
  if (squad?.discordChannelId) return { channelId: squad.discordChannelId };
  const url = squad?.discordWebhook ? decryptSecret(squad.discordWebhook) : null;
  return url ? { webhookUrl: url } : null;
}

export async function isHomeTeam(teamId: string) {
  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { slug: true } });
  return team?.slug === HOME_TEAM_SLUG;
}

async function toDiscord(to: Audience, content: string): Promise<Result> {
  const target = await squadTarget(to);
  return target ? discordBot.sendTaskChannelText(content, target) : NO_CHANNEL;
}

type CheckInPayload = discord.CheckInPayload;
type CheckOutPayload = discord.CheckOutPayload;

export async function sendCheckInVia(channel: "discord" | "slack", to: Audience, payload: CheckInPayload): Promise<Result> {
  if (channel === "slack") return (await isHomeTeam(to.teamId)) ? slack.sendCheckInNotification(payload) : { ok: false, error: "Not configured for this team" };
  return toDiscord(to, discord.checkInContent(payload));
}

export async function sendCheckOutVia(channel: "discord" | "slack", to: Audience, payload: CheckOutPayload): Promise<Result> {
  if (channel === "slack") return (await isHomeTeam(to.teamId)) ? slack.sendCheckOutNotification(payload) : { ok: false, error: "Not configured for this team" };
  return toDiscord(to, discord.checkOutContent(payload));
}

export async function notifyCheckIn(to: Audience, payload: CheckInPayload) {
  const [d, s] = await Promise.all([sendCheckInVia("discord", to, payload), sendCheckInVia("slack", to, payload)]);
  return { discord: d, slack: s };
}

export async function notifyCheckOut(to: Audience, payload: CheckOutPayload) {
  const [d, s] = await Promise.all([sendCheckOutVia("discord", to, payload), sendCheckOutVia("slack", to, payload)]);
  return { discord: d, slack: s };
}

export async function notifyKnowledgeExport(to: Audience, payload: discord.KnowledgeExportPayload) {
  await Promise.all([
    toDiscord(to, discord.knowledgeExportContent(payload)),
    (await isHomeTeam(to.teamId)) ? slack.sendKnowledgeExportNotification(payload) : null,
  ]);
}

/** Sends the team's test message. Used by Settings, Teams. */
export async function sendTeamTest(to: Audience, teamName: string): Promise<Result> {
  return toDiscord(to, discord.testContent(teamName));
}

// Shared shape of every task event: the team's Discord channel + Slack (home
// team only).
async function fanOutTask(to: Audience, send: (target: discordBot.TaskTarget) => Promise<unknown>, toSlack: () => Promise<unknown>) {
  const [target, home] = await Promise.all([squadTarget(to), isHomeTeam(to.teamId)]);
  await Promise.all([target ? send(target) : null, home ? toSlack() : null]);
}

const taskAudience = (teamId: string, task: TaskForNotify): Audience => ({ teamId, squadId: task.squadId });

export async function notifyTaskCreated(teamId: string, task: TaskForNotify, actorName: string) {
  await fanOutTask(taskAudience(teamId, task), (t) => discordBot.sendTaskCreated(task, actorName, t), () => slack.sendTaskCreated(task, actorName));
}

export async function notifyTaskEdited(teamId: string, task: TaskForNotify, actorName: string) {
  await fanOutTask(taskAudience(teamId, task), (t) => discordBot.sendTaskEdited(task, actorName, t), () => slack.sendTaskEdited(task, actorName));
}

export async function notifyTaskDeleted(teamId: string, task: TaskForNotify, actorName: string) {
  await fanOutTask(taskAudience(teamId, task), (t) => discordBot.sendTaskDeleted(task, actorName, t), () => slack.sendTaskDeleted(task, actorName));
}

export async function notifyTaskStatusChanged(
  teamId: string,
  task: TaskForNotify,
  status: "IN_PROGRESS" | "COMPLETED" | "BLOCKED",
  actorName: string
) {
  await fanOutTask(
    taskAudience(teamId, task),
    (t) => discordBot.sendTaskStatusChanged(task, status, actorName, t),
    () => slack.sendTaskStatusChanged(task, status, actorName)
  );
}

/** Overdue tasks are split by team: each team hears only about its own. */
export async function notifyTasksOverdue(teamId: string, tasks: TaskForNotify[]) {
  const bySquad = new Map<string | null, TaskForNotify[]>();
  for (const t of tasks) bySquad.set(t.squadId ?? null, [...(bySquad.get(t.squadId ?? null) ?? []), t]);
  await Promise.all(
    [...bySquad].map(([squadId, list]) =>
      fanOutTask({ teamId, squadId }, (t) => discordBot.sendTasksOverdue(list, t), () => slack.sendTasksOverdue(list))
    )
  );
}

/** Listing Health weekly-check alerts (rating drops, listings gone offline),
 *  for one team's clients. */
export async function notifyListingAlerts(to: Audience, lines: string[]) {
  if (lines.length === 0) return;
  const text = [`📉 Listing Health: ${lines.length} listing${lines.length === 1 ? "" : "s"} need attention`, "", ...lines.map((l) => `• ${l}`)].join("\n");
  await fanOutTask(to, (t) => discordBot.sendTaskChannelText(text, t), () => slack.sendTaskChannelText(text));
}

/** A person's digest goes to their own team's channel. */
export async function notifyDailyDigest(teamId: string, user: NotifyUser & { squadId: string | null }, tasks: TaskForNotify[]) {
  await fanOutTask(
    { teamId, squadId: user.squadId },
    (t) => discordBot.sendDailyDigest(user, tasks, t),
    () => slack.sendDailyDigest(user, tasks)
  );
}
