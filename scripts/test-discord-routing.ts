// End-to-end: each team's notifications reach only that team's Discord
// channel. Run with `npm run test:discord-routing` against a LOCAL database
// (DATABASE_URL on localhost); it refuses anything else. A local HTTP server
// stands in for Discord and records every post.

import assert from "node:assert/strict";
import http from "node:http";
import { randomUUID } from "node:crypto";

const dbUrl = process.env.DATABASE_URL ?? "";
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(dbUrl)) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
process.env.NEXTAUTH_SECRET ||= "test-secret-for-encryption";

async function main() {
  const { prisma } = await import("../lib/prisma");
  const { encryptSecret } = await import("../lib/crypto");
  const notify = await import("../lib/notifications");

  const posts: { path: string; content: string }[] = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      posts.push({ path: req.url ?? "", content: JSON.parse(body || "{}").content ?? "" });
      res.writeHead(204).end();
    });
  });
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as { port: number }).port;
  const hook = (name: string) => encryptSecret(`http://127.0.0.1:${port}/${name}`);

  const tag = randomUUID().slice(0, 8);
  const company = await prisma.team.create({ data: { name: `Routing ${tag}`, slug: `routing-${tag}` } });
  const other = await prisma.team.create({ data: { name: `Other ${tag}`, slug: `other-${tag}` } });
  const alfa = await prisma.squad.create({ data: { teamId: company.id, name: "Alfa", discordWebhook: hook("alfa") } });
  const bravo = await prisma.squad.create({ data: { teamId: company.id, name: "Bravo", discordWebhook: hook("bravo") } });
  const delta = await prisma.squad.create({ data: { teamId: company.id, name: "Delta" } }); // no channel
  const foreign = await prisma.squad.create({ data: { teamId: other.id, name: "Alfa", discordWebhook: hook("foreign") } });

  let passed = 0;
  async function test(name: string, fn: () => Promise<void>) {
    posts.length = 0;
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  }
  const task = (squadId: string | null, title: string) => ({ id: randomUUID(), title, priority: "NORMAL", squadId });
  const checkIn = { employeeName: "Sam", teamName: company.name, timezone: "Asia/Dhaka", date: new Date(), actualCheckIn: new Date(), isLate: false };

  try {
    await test("a team's task goes to its own channel only", async () => {
      await notify.notifyTaskCreated(company.id, task(alfa.id, "Alfa job"), "Lead");
      assert.deepEqual(posts.map((p) => p.path), ["/alfa"]);
      assert.match(posts[0].content, /Alfa job/);
    });

    await test("check-ins follow the person's team", async () => {
      const r = await notify.notifyCheckIn({ teamId: company.id, squadId: bravo.id }, checkIn);
      assert.equal(r.discord.ok, true);
      assert.deepEqual(posts.map((p) => p.path), ["/bravo"]);
    });

    await test("overdue alerts are split: each team hears only about its own tasks", async () => {
      await notify.notifyTasksOverdue(company.id, [task(alfa.id, "A1"), task(bravo.id, "B1"), task(alfa.id, "A2")]);
      const alfaPost = posts.filter((p) => p.path === "/alfa");
      const bravoPost = posts.filter((p) => p.path === "/bravo");
      assert.equal(posts.length, 2);
      assert.match(alfaPost[0].content, /A1/);
      assert.match(alfaPost[0].content, /A2/);
      assert.doesNotMatch(alfaPost[0].content, /B1/);
      assert.match(bravoPost[0].content, /B1/);
      assert.doesNotMatch(bravoPost[0].content, /A1/);
    });

    await test("a team without a channel posts nowhere (no shared fallback)", async () => {
      await notify.notifyTaskCreated(company.id, task(delta.id, "Delta job"), "Lead");
      const r = await notify.notifyCheckIn({ teamId: company.id, squadId: delta.id }, checkIn);
      assert.equal(r.discord.ok, false);
      assert.equal(posts.length, 0);
    });

    await test("events with no team (an admin's own check-in) post nowhere", async () => {
      await notify.notifyCheckIn({ teamId: company.id, squadId: null }, checkIn);
      await notify.notifyTaskCreated(company.id, task(null, "Company job"), "Admin");
      assert.equal(posts.length, 0);
    });

    await test("another company's team ID never reaches that company's channel", async () => {
      await notify.notifyTaskCreated(company.id, task(foreign.id, "Leak?"), "Lead");
      await notify.notifyCheckIn({ teamId: company.id, squadId: foreign.id }, checkIn);
      assert.equal(posts.length, 0);
    });

    await test("listing alerts and the test message go to the named team", async () => {
      await notify.notifyListingAlerts({ teamId: company.id, squadId: bravo.id }, ["Beach house: rating dropped"]);
      await notify.sendTeamTest({ teamId: company.id, squadId: alfa.id }, "Alfa");
      assert.deepEqual(posts.map((p) => p.path).sort(), ["/alfa", "/bravo"]);
    });

    await test("an owner's request goes to their client's team channel, assigned to that team's lead", async () => {
      const { createClientRequest } = await import("../lib/portal/requests");
      const mk = (name: string, role: "TEAM_LEAD" | "EMPLOYEE", squadId: string, createdAt: Date) =>
        prisma.user.create({ data: { name, email: `${name.toLowerCase()}-${tag}@example.test`, passwordHash: "x", role, teamId: company.id, squadId, createdAt } });
      const lead = await mk("Bea", "TEAM_LEAD", bravo.id, new Date("2026-01-01T00:00:00Z"));
      await mk("Ben", "TEAM_LEAD", bravo.id, new Date("2026-06-01T00:00:00Z")); // newer lead
      await mk("Bob", "EMPLOYEE", bravo.id, new Date("2025-01-01T00:00:00Z"));
      await mk("Ada", "TEAM_LEAD", alfa.id, new Date("2025-01-01T00:00:00Z")); // other team
      const client = await prisma.client.create({ data: { name: `Owner client ${tag}`, teamId: company.id, squadId: bravo.id } });
      const owner = await prisma.clientUser.create({ data: { teamId: company.id, clientId: client.id, name: "Olivia", email: `olivia-${tag}@example.test`, passwordHash: "x" } });
      const request = await createClientRequest(
        { id: owner.id, name: owner.name, email: owner.email, clientId: client.id, clientName: client.name, teamId: company.id },
        { kind: "OTHER", message: "Please check the hot tub." }
      );
      assert.ok(request && !("taskId" in request), "the owner gets the request back, not internal ids");
      const t = await prisma.task.findFirstOrThrow({ where: { teamId: company.id, sourceRef: `creq:${request!.id}` } });
      assert.equal(t.assignedUserId, lead.id, "the longest-serving lead of the client's team");
      assert.deepEqual(posts.map((p) => p.path), ["/bravo"]);
      assert.match(posts[0].content, /asked for help/);
      assert.match(posts[0].content, /Olivia \(owner\)/);
    });

    await test("a client with no team lead: the request still lands, unassigned", async () => {
      const { createClientRequest } = await import("../lib/portal/requests");
      const client = await prisma.client.create({ data: { name: `Delta client ${tag}`, teamId: company.id, squadId: delta.id } });
      const owner = await prisma.clientUser.create({ data: { teamId: company.id, clientId: client.id, name: "Dan", email: `dan-${tag}@example.test`, passwordHash: "x" } });
      const request = await createClientRequest(
        { id: owner.id, name: owner.name, email: owner.email, clientId: client.id, clientName: client.name, teamId: company.id },
        { kind: "OTHER", message: "Hello" }
      );
      const t = await prisma.task.findFirstOrThrow({ where: { teamId: company.id, sourceRef: `creq:${request!.id}` } });
      assert.equal(t.assignedUserId, null);
      assert.equal(posts.length, 0, "Delta has no channel");
    });
  } finally {
    await prisma.task.deleteMany({ where: { teamId: { in: [company.id, other.id] } } });
    await prisma.clientRequest.deleteMany({ where: { teamId: { in: [company.id, other.id] } } });
    await prisma.clientUser.deleteMany({ where: { teamId: { in: [company.id, other.id] } } });
    await prisma.client.deleteMany({ where: { teamId: { in: [company.id, other.id] } } });
    await prisma.user.deleteMany({ where: { teamId: { in: [company.id, other.id] } } });
    await prisma.squad.deleteMany({ where: { teamId: { in: [company.id, other.id] } } });
    await prisma.team.deleteMany({ where: { id: { in: [company.id, other.id] } } });
    server.close();
    await prisma.$disconnect();
  }
  console.log(`\n${passed} passed`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
