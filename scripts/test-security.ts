// Security suite — run against a RUNNING server with its database:
//   BASE_URL=http://localhost:3123 DATABASE_URL=… npm run test:security
// Creates two throwaway teams (victim + attacker), signs in for real through
// NextAuth, attacks, asserts, and deletes everything it created. Never point
// it at production.

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.BASE_URL ?? "http://localhost:3123";
if (/vercel\.app|teamhq|charlie/i.test(BASE) && !BASE.includes("localhost")) throw new Error("Refusing to run the security suite against a non-local URL.");
const prisma = new PrismaClient();
const run = randomBytes(4).toString("hex");
const pw = () => `T3st-${randomBytes(9).toString("base64url")}`;

let passed = 0;
async function test(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

/* ------------------------------------------------------------- http client */

class Client {
  private cookies = new Map<string, string>();
  private store(res: Response) {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      this.cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
  }
  private header() {
    return Array.from(this.cookies, ([k, v]) => `${k}=${v}`).join("; ");
  }
  async req(method: string, path: string, body?: unknown, raw?: string) {
    const res = await fetch(BASE + path, {
      method,
      redirect: "manual",
      headers: { cookie: this.header(), "content-type": "application/json", "x-forwarded-for": `10.9.${run.length}.1` },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
    this.store(res);
    return { status: res.status, text: await res.text() };
  }
  /** Signs in; returns the NextAuth error code, or null on success. */
  async signIn(email: string, password: string, ip = "10.1.1.1", provider = "credentials"): Promise<string | null> {
    const csrfRes = await fetch(BASE + "/api/auth/csrf", { headers: { cookie: this.header() } });
    this.store(csrfRes);
    const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };
    const res = await fetch(BASE + `/api/auth/callback/${provider}`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: this.header(), "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": ip },
      body: new URLSearchParams({ csrfToken, email, password, json: "true" }).toString(),
    });
    this.store(res);
    const location = res.headers.get("location") ?? (await res.text());
    const error = location.match(/error=([A-Z_]+)/)?.[1];
    return error ?? null;
  }
}

/* ---------------------------------------------------------------- fixtures */

async function makeTeam(label: string) {
  const team = await prisma.team.create({ data: { name: `${label} ${run}`, slug: `${label.toLowerCase()}-${run}` } });
  const users: Record<string, { id: string; email: string; password: string }> = {};
  for (const role of ["ADMIN", "TEAM_LEAD", "EMPLOYEE"] as const) {
    const password = pw();
    const email = `${role.toLowerCase()}-${label.toLowerCase()}-${run}@example.test`;
    const u = await prisma.user.create({ data: { name: `${label} ${role}`, email, passwordHash: await bcrypt.hash(password, 4), role, teamId: team.id } });
    users[role] = { id: u.id, email, password };
  }
  const client = await prisma.client.create({ data: { name: `${label} client ${run}`, teamId: team.id } });
  const property = await prisma.propertyKnowledgeItem.create({ data: { clientId: client.id, internalName: `${label} home`, airbnbUrl: "https://www.airbnb.com/rooms/1" } as never });
  const task = await prisma.task.create({ data: { teamId: team.id, clientId: client.id, title: `${label} task`, date: new Date() } });
  const shift = await prisma.shiftType.create({ data: { teamId: team.id, name: `Evening ${run}`, startTime: "17:00", endTime: "01:00" } });
  const stay = await prisma.guestStay.create({ data: { teamId: team.id, propertyId: property.id, guestName: "Guest", checkOut: new Date() } });
  const review = await prisma.listingReview.create({ data: { propertyId: property.id, source: "MANUAL", rating: 4, comment: "ok", fingerprint: run + label, createdById: users.ADMIN.id } });
  return { team, users, client, property, task, shift, stay, review };
}

async function cleanup(teamIds: string[]) {
  const where = { teamId: { in: teamIds } };
  const props = await prisma.propertyKnowledgeItem.findMany({ where: { client: where }, select: { id: true } });
  const pids = props.map((p) => p.id);
  const users = await prisma.user.findMany({ where, select: { id: true, email: true } });
  await prisma.listingReview.deleteMany({ where: { propertyId: { in: pids } } });
  await prisma.guestStay.deleteMany({ where });
  await prisma.employeeEvent.deleteMany({ where });
  await prisma.employeeProfile.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
  await prisma.task.deleteMany({ where });
  await prisma.notice.deleteMany({ where });
  await prisma.leaveRequest.deleteMany({ where });
  await prisma.teamInvite.deleteMany({ where });
  await prisma.propertyKnowledgeItem.deleteMany({ where: { id: { in: pids } } });
  await prisma.client.deleteMany({ where });
  await prisma.shiftType.deleteMany({ where });
  await prisma.teamSettings.deleteMany({ where });
  await prisma.user.deleteMany({ where });
  await prisma.squad.deleteMany({ where });
  await prisma.team.deleteMany({ where: { id: { in: teamIds } } });
  await prisma.rateLimit.deleteMany({ where: { key: { contains: run } } });
  await prisma.rateLimit.deleteMany({ where: { key: { in: users.map((u) => `login:account:${u.email}`) } } });
  await prisma.rateLimit.deleteMany({ where: { key: { startsWith: "login:client:owner" } } });
}

/** Two teams inside one company: the victim's existing lead, employee and
 *  client become Team Charlie, and Team Alfa gets its own lead, employee,
 *  client, listing, task, notice, stay, review and leave request. Plus HR. */
async function makeSquads(company: Awaited<ReturnType<typeof makeTeam>>) {
  const teamId = company.team.id;
  const charlie = await prisma.squad.create({ data: { teamId, name: `Charlie ${run}` } });
  const alfa = await prisma.squad.create({ data: { teamId, name: `Alfa ${run}` } });
  await prisma.user.updateMany({ where: { id: { in: [company.users.TEAM_LEAD.id, company.users.EMPLOYEE.id] } }, data: { squadId: charlie.id } });
  await prisma.client.update({ where: { id: company.client.id }, data: { squadId: charlie.id } });
  await prisma.task.update({ where: { id: company.task.id }, data: { squadId: charlie.id } });
  const person = async (role: "TEAM_LEAD" | "EMPLOYEE" | "HR", squadId: string | null) => {
    const password = pw();
    const email = `${role.toLowerCase()}-alfa-${run}@example.test`;
    const u = await prisma.user.create({ data: { name: `Alfa ${role}`, email, passwordHash: await bcrypt.hash(password, 4), role, teamId, squadId } });
    return { id: u.id, email, password };
  };
  const lead = await person("TEAM_LEAD", alfa.id);
  const employee = await person("EMPLOYEE", alfa.id);
  const hr = await person("HR", null);
  const client = await prisma.client.create({ data: { name: `Alfa client ${run}`, teamId, squadId: alfa.id } });
  const property = await prisma.propertyKnowledgeItem.create({ data: { clientId: client.id, internalName: "Alfa home", airbnbUrl: "https://www.airbnb.com/rooms/2" } as never });
  const task = await prisma.task.create({ data: { teamId, squadId: alfa.id, clientId: client.id, title: `Alfa secret task ${run}`, date: new Date() } });
  const notice = await prisma.notice.create({ data: { teamId, squadId: alfa.id, authorId: lead.id, content: `Alfa secret notice ${run}` } });
  const stay = await prisma.guestStay.create({ data: { teamId, propertyId: property.id, guestName: "Alfa guest", checkOut: new Date() } });
  const review = await prisma.listingReview.create({ data: { propertyId: property.id, source: "MANUAL", rating: 5, comment: "great", fingerprint: run + "alfa", createdById: lead.id } });
  const day = new Date(Date.UTC(2027, 0, 4));
  const leave = await prisma.leaveRequest.create({ data: { teamId, userId: employee.id, type: "PAID", startDate: day, endDate: day, days: 1, reason: "trip" } });
  return { charlie, alfa, lead, employee, hr, client, property, task, notice, stay, review, leave };
}

/* ------------------------------------------------------------------- tests */

async function main() {
  const victim = await makeTeam("Victim");
  const attacker = await makeTeam("Attacker");
  try {
    const mallory = new Client();
    assert.equal(await mallory.signIn(attacker.users.ADMIN.email, attacker.users.ADMIN.password), null, "attacker admin can sign in");

    await test("another team's admin can't read or change anything of ours", async () => {
      const v = victim;
      const attempts: [string, string, unknown?][] = [
        ["PATCH", `/api/clients/${v.client.id}`, { name: "pwned" }],
        ["GET", `/api/clients/${v.client.id}`],
        ["PATCH", `/api/tasks/${v.task.id}`, { status: "COMPLETED" }],
        ["DELETE", `/api/tasks/${v.task.id}`],
        ["PATCH", `/api/users/${v.users.EMPLOYEE.id}`, { role: "ADMIN" }],
        ["PATCH", `/api/shift-types/${v.shift.id}`, { name: "pwned" }],
        ["PATCH", `/api/people/${v.users.EMPLOYEE.id}`, { jobTitle: "pwned" }],
        ["POST", `/api/people/${v.users.EMPLOYEE.id}/items`, { type: "event", kind: "PRAISE", title: "pwned" }],
        ["POST", `/api/listing-health/${v.property.id}/refresh`, {}],
        ["PATCH", `/api/reviews/stays/${v.stay.id}`, { action: "CLOSE" }],
        ["PATCH", `/api/reviews/${v.review.id}`, { rating: 1 }],
        ["POST", `/api/reviews/stays`, { guestName: "x", propertyId: v.property.id, checkOut: "2026-10-20" }],
        ["POST", `/api/listing-health/reviews/paste`, { action: "read", clientId: v.client.id, text: "Sam\nOctober 2026\nGreat stay" }],
        // Pointing our client at the attacker's own PMS account, or reading ours.
        ["POST", `/api/clients/${v.client.id}/pms/HOSPITABLE`, { token: "attacker-token-long-enough-to-pass" }],
        ["POST", `/api/clients/${v.client.id}/pms/HOSPITABLE/sync`, {}],
        ["DELETE", `/api/clients/${v.client.id}/pms/HOSPITABLE`],
      ];
      for (const [m, p, b] of attempts) {
        const r = await mallory.req(m, p, b);
        assert.ok(r.status >= 400, `${m} ${p} must be refused, got ${r.status}: ${r.text.slice(0, 120)}`);
      }
      const after = await prisma.client.findUniqueOrThrow({ where: { id: v.client.id } });
      assert.notEqual(after.name, "pwned");
      assert.equal(await prisma.clientIntegration.count({ where: { clientId: v.client.id, credentialsEnc: { not: null } } }), 0, "no PMS key was saved on our client");
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: v.users.EMPLOYEE.id } })).role, "EMPLOYEE");
    });

    const emp = new Client();
    assert.equal(await emp.signIn(victim.users.EMPLOYEE.email, victim.users.EMPLOYEE.password, "10.2.2.2"), null, "employee can sign in");

    await test("an employee can't do admin things", async () => {
      const me = victim.users.EMPLOYEE.id;
      const attempts: [string, string, unknown?][] = [
        ["PATCH", `/api/users/${me}`, { role: "ADMIN" }],
        ["PATCH", `/api/users/${victim.users.TEAM_LEAD.id}`, { active: false }],
        ["GET", `/api/payroll?month=2026-10`],
        ["POST", `/api/settings/review-inbox`],
        ["PATCH", `/api/settings/ai`, { enabled: true }],
        ["PATCH", `/api/settings/team`, { name: "pwned" }],
        ["PATCH", `/api/people/${me}`, { jobTitle: "CEO" }],
        ["POST", `/api/people/${me}/items`, { type: "event", kind: "PRAISE", title: "self" }],
        ["PUT", `/api/reviews/templates`, { key: "FOLLOW_UP", body: "x" }],
        ["POST", `/api/invites`, { email: `x-${run}@example.test`, role: "ADMIN" }],
        ["POST", `/api/clients/${victim.client.id}/pms/HOSTAWAY`, { accountId: "123", apiKey: "employee-key-123" }],
        ["POST", `/api/clients/${victim.client.id}/pms/HOSTAWAY/sync`, {}],
      ];
      for (const [m, p, b] of attempts) {
        const r = await emp.req(m, p, b);
        assert.ok(r.status === 401 || r.status === 403, `${m} ${p} must be forbidden, got ${r.status}`);
      }
    });

    const sq = await makeSquads(victim);
    const charlieLead = new Client();
    assert.equal(await charlieLead.signIn(victim.users.TEAM_LEAD.email, victim.users.TEAM_LEAD.password, "10.5.5.5"), null);

    await test("a team lead never reaches another team inside the same company", async () => {
      const a = sq;
      const attempts: [string, string, unknown?][] = [
        ["PATCH", `/api/tasks/${a.task.id}`, { status: "COMPLETED" }],
        ["DELETE", `/api/tasks/${a.task.id}`],
        ["PATCH", `/api/notices/${a.notice.id}`, { pinned: true }],
        ["PATCH", `/api/leave/${a.leave.id}`, { action: "APPROVE" }],
        ["POST", `/api/listing-health/${a.property.id}/refresh`, {}],
        ["PATCH", `/api/reviews/stays/${a.stay.id}`, { action: "CLOSE" }],
        ["PATCH", `/api/reviews/${a.review.id}`, { rating: 1 }],
        ["POST", `/api/listing-health/reviews`, { propertyId: a.property.id, rating: 1, comment: "fake" }],
        ["POST", `/api/tasks`, { title: "into alfa", clientId: a.client.id, date: "2026-10-27" }],
        ["POST", `/api/shift-schedule`, { userId: a.employee.id, shiftTypeId: victim.shift.id, weekStart: "2026-10-26" }],
        ["POST", `/api/people/add`, { people: [{ name: "Spy", email: `spy-${run}@example.test` }], role: "EMPLOYEE", squadId: a.alfa.id, method: "invite" }],
        ["POST", `/api/people/add`, { people: [{ name: "Boss", email: `boss-${run}@example.test` }], role: "TEAM_LEAD", squadId: a.charlie.id, method: "invite" }],
        ["PATCH", `/api/users/${victim.users.EMPLOYEE.id}`, { squadId: a.alfa.id }],
      ];
      for (const [m, p, b] of attempts) {
        const r = await charlieLead.req(m, p, b);
        assert.ok(r.status >= 400, `${m} ${p} must be refused, got ${r.status}: ${r.text.slice(0, 120)}`);
      }
      assert.equal((await prisma.task.findUniqueOrThrow({ where: { id: a.task.id } })).status, "UPCOMING");
      assert.equal((await prisma.leaveRequest.findUniqueOrThrow({ where: { id: a.leave.id } })).status, "PENDING");
      assert.equal(await prisma.teamInvite.count({ where: { email: { in: [`spy-${run}@example.test`, `boss-${run}@example.test`] } } }), 0);
      for (const path of ["/api/tasks", "/api/notices", "/dashboard", "/tasks", "/notices", "/people", "/reviews", "/knowledge-base"]) {
        const r = await charlieLead.req("GET", path);
        assert.ok(!r.text.includes("Alfa secret") && !r.text.includes(`Alfa client ${run}`), `${path} shows another team's data`);
      }
      // The page streams (loading.tsx), so "not found" arrives inside a 200.
      // What matters is that none of the person's details do.
      const profile = await charlieLead.req("GET", `/people/${a.employee.id}`);
      assert.ok(!profile.text.includes(a.employee.email) && !profile.text.includes("Alfa EMPLOYEE"), "another team's profile is shown");
      assert.match(profile.text, /NEXT_HTTP_ERROR_FALLBACK;404|could not be found/i);
    });

    await test("a team lead adds employees to their own team", async () => {
      const r = await charlieLead.req("POST", `/api/people/add`, { people: [{ name: "New Hire", email: `hire-${run}@example.test` }], role: "EMPLOYEE", squadId: sq.charlie.id, method: "invite" });
      assert.equal(r.status, 200, r.text);
      const link: string = JSON.parse(r.text).results[0].link;
      assert.ok(link.startsWith(BASE), `invite link uses the address in use, got ${link}`);
      const invite = await prisma.teamInvite.findFirstOrThrow({ where: { email: `hire-${run}@example.test` } });
      assert.deepEqual([invite.squadId, invite.role, invite.name], [sq.charlie.id, "EMPLOYEE", "New Hire"]);
    });

    const hr = new Client();
    assert.equal(await hr.signIn(sq.hr.email, sq.hr.password, "10.6.6.6"), null);

    await test("HR sees every team but can't create or change an admin", async () => {
      const tasks = (await hr.req("GET", "/api/tasks")).text;
      assert.ok(tasks.includes("Alfa secret task") && tasks.includes("Victim task"), "HR sees all teams");
      assert.equal((await hr.req("PATCH", `/api/users/${victim.users.EMPLOYEE.id}`, { role: "ADMIN" })).status, 403);
      assert.equal((await hr.req("PATCH", `/api/users/${victim.users.ADMIN.id}`, { active: false })).status, 403);
      assert.equal((await hr.req("POST", `/api/people/add`, { people: [{ name: "X", email: `x2-${run}@example.test` }], role: "ADMIN", squadId: null, method: "invite" })).status, 403);
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: victim.users.EMPLOYEE.id } })).role, "EMPLOYEE");
    });

    await test("moving someone to another team takes effect on their next request", async () => {
      const charlieEmp = new Client();
      assert.equal(await charlieEmp.signIn(victim.users.EMPLOYEE.email, victim.users.EMPLOYEE.password, "10.7.7.7"), null);
      assert.ok(!(await charlieEmp.req("GET", "/api/tasks")).text.includes("Alfa secret task"));
      await prisma.user.update({ where: { id: victim.users.EMPLOYEE.id }, data: { squadId: sq.alfa.id } });
      assert.ok((await charlieEmp.req("GET", "/api/tasks")).text.includes("Alfa secret task"), "same session, new team");
      await prisma.user.update({ where: { id: victim.users.EMPLOYEE.id }, data: { active: false } });
      assert.equal((await charlieEmp.req("GET", "/api/tasks")).status, 401, "deactivated mid-session loses access at once");
      await prisma.user.update({ where: { id: victim.users.EMPLOYEE.id }, data: { active: true, squadId: sq.charlie.id } });
    });

    // --- Client portal: an owner of the Charlie client, and one of Alfa's.
    await prisma.propertyKnowledgeItem.update({ where: { id: victim.property.id }, data: { doorCode: `DOOR-${run}`, wifiPassword: `WIFI-${run}`, internalNotes: `INTERNAL-${run}`, checkInInfo: "Lockbox on the side door, code 48213. Park in the driveway." } });
    const ownerPw = pw();
    const owner = await prisma.clientUser.create({
      data: { teamId: victim.team.id, clientId: victim.client.id, name: "Dana Owner", email: `owner-${run}@example.test`, passwordHash: await bcrypt.hash(ownerPw, 4) },
    });
    await prisma.clientUser.create({
      data: { teamId: victim.team.id, clientId: sq.client.id, name: "Alfa Owner", email: `owner-alfa-${run}@example.test`, passwordHash: await bcrypt.hash(pw(), 4) },
    });
    const dana = new Client();

    await test("an owner signs in to the portal, never to the staff app", async () => {
      assert.equal(await dana.signIn(owner.email, "wrong", "10.8.8.1", "client-credentials"), "INVALID_CREDENTIALS");
      assert.equal(await dana.signIn(owner.email, ownerPw, "10.8.8.2", "credentials"), "INVALID_CREDENTIALS", "an owner email isn't a staff login");
      assert.equal(await dana.signIn(owner.email, ownerPw, "10.8.8.3", "client-credentials"), null);
      for (const path of ["/api/tasks", "/api/users", "/api/notices", "/api/payroll?month=2026-10"]) {
        const r = await dana.req("GET", path);
        assert.ok(r.status === 401 || r.status === 403, `${path} answered ${r.status} to an owner`);
      }
      assert.ok([302, 303, 307].includes((await dana.req("GET", "/dashboard")).status), "staff pages send an owner to sign in");
      assert.equal((await dana.req("GET", "/portal")).status, 200);
    });

    await test("an owner sees only their own client, and never codes, notes or staff", async () => {
      const pages = [await dana.req("GET", "/portal"), await dana.req("GET", `/portal/listings/${victim.property.id}`), await dana.req("GET", "/portal/reviews"), await dana.req("GET", "/portal/requests")];
      // Streamed pages answer 200 even when they crash, so check real content
      // rendered and no error screen, not just the status.
      for (const p of pages) assert.ok(!/couldn.t load|Something went wrong|data-dgst=/i.test(p.text), "a portal page crashed");
      assert.ok(pages[0].text.includes("Victim home") && pages[1].text.includes("Victim home"), "their own listing shows");
      for (const p of pages) {
        for (const secret of [`DOOR-${run}`, `WIFI-${run}`, `INTERNAL-${run}`, "48213", "Alfa home", `Alfa client ${run}`, "Victim TEAM_LEAD", "passwordHash"]) {
          assert.ok(!p.text.includes(secret), `the portal shows ${secret}`);
        }
      }
      const other = await dana.req("GET", `/portal/listings/${sq.property.id}`);
      assert.ok(!other.text.includes("Alfa home"), "another client's listing is not found");
      const r = await dana.req("POST", "/api/portal/requests", { kind: "LISTING", message: "Change their listing", propertyId: sq.property.id });
      assert.equal(r.status, 404, "a request can't target another client's listing");
    });

    await test("an owner's request lands on their team's board, and completing it closes the request", async () => {
      const r = await dana.req("POST", "/api/portal/requests", { kind: "KNOWLEDGE_BASE", message: "The Wi-Fi password changed", propertyId: victim.property.id });
      assert.equal(r.status, 200, r.text);
      const request = await prisma.clientRequest.findFirstOrThrow({ where: { clientUserId: owner.id } });
      const task = await prisma.task.findUniqueOrThrow({ where: { id: request.taskId! } });
      assert.deepEqual([task.squadId, task.clientId, task.sourceRef], [sq.charlie.id, victim.client.id, `creq:${request.id}`]);
      const leadTasks = (await charlieLead.req("GET", "/api/tasks")).text;
      assert.ok(leadTasks.includes("asked to update property details"), "Charlie's lead sees it");
      const done = await charlieLead.req("PATCH", `/api/tasks/${task.id}`, { status: "COMPLETED" });
      assert.equal(done.status, 200, done.text);
      assert.equal((await prisma.clientRequest.findUniqueOrThrow({ where: { id: request.id } })).status, "DONE");
    });

    await test("only an admin or the client's own team lead hands out owner logins", async () => {
      const body = { name: "New Owner", email: `owner2-${run}@example.test` };
      assert.equal((await emp.req("POST", `/api/clients/${victim.client.id}/portal`, body)).status, 403, "employee");
      assert.equal((await hr.req("POST", `/api/clients/${victim.client.id}/portal`, body)).status, 403, "HR");
      const alfaLead = new Client();
      assert.equal(await alfaLead.signIn(sq.lead.email, sq.lead.password, "10.8.8.4"), null);
      assert.equal((await alfaLead.req("POST", `/api/clients/${victim.client.id}/portal`, body)).status, 404, "another team's lead");
      const ok = await charlieLead.req("POST", `/api/clients/${victim.client.id}/portal`, body);
      assert.equal(ok.status, 200, ok.text);
      assert.ok(JSON.parse(ok.text).link.startsWith(`${BASE}/portal/invite/`));
      assert.equal((await dana.req("POST", `/api/clients/${victim.client.id}/portal`, body)).status, 401, "an owner can't invite");
    });

    await test("staff sessions aren't portal sessions, and a turned-off owner is out on the next click", async () => {
      assert.ok([302, 303, 307].includes((await charlieLead.req("GET", "/portal")).status), "staff are sent to the owner sign-in");
      await prisma.clientUser.update({ where: { id: owner.id }, data: { active: false } });
      assert.ok([302, 303, 307].includes((await dana.req("GET", "/portal")).status), "turned off");
      assert.equal((await dana.req("POST", "/api/portal/requests", { kind: "OTHER", message: "still here?" })).status, 401);
    });

    await test("password hashes never reach a browser", async () => {
      for (const path of ["/api/users", "/tasks", "/tasks/history", "/dashboard", "/people", "/attendance", "/reviews"]) {
        const r = await emp.req("GET", path);
        assert.ok(!/passwordHash|\$2[aby]\$\d\d\$/.test(r.text), `${path} leaks a password hash`);
      }
    });

    const admin = new Client();
    assert.equal(await admin.signIn(victim.users.ADMIN.email, victim.users.ADMIN.password, "10.3.3.3"), null);

    await test("a team always keeps an active admin", async () => {
      const r = await admin.req("PATCH", `/api/users/${victim.users.ADMIN.id}`, { role: "EMPLOYEE" });
      assert.equal(r.status, 400);
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: victim.users.ADMIN.id } })).role, "ADMIN");
    });

    await test("permissions: only an admin changes them, and a box never crosses the team wall", async () => {
      // Nobody else may change who may do what, and no box opens payroll to a lead.
      assert.equal((await hr.req("PUT", "/api/settings/permissions", { grid: { manageClients: ["HR"] } })).status, 403);
      assert.equal((await charlieLead.req("PUT", "/api/settings/permissions", { grid: { manageClients: ["TEAM_LEAD"] } })).status, 403);
      // Another company's admin changes their own company only.
      assert.equal((await mallory.req("PUT", "/api/settings/permissions", { grid: { manageClients: ["TEAM_LEAD"] } })).status, 200);
      assert.equal((await prisma.teamSettings.findUnique({ where: { teamId: victim.team.id } }))?.permissions ?? null, null, "another company's save reached ours");
      assert.equal((await admin.req("PUT", "/api/settings/permissions", { grid: { managePayroll: ["TEAM_LEAD"] } })).status, 400);

      // By default a lead can't add clients.
      assert.equal((await charlieLead.req("POST", "/api/clients", { name: `Lead client ${run}`, status: "STABLE" })).status, 403);

      // The admin ticks "Team lead: Add and edit clients".
      const saved = await admin.req("PUT", "/api/settings/permissions", { grid: { manageClients: ["TEAM_LEAD"] } });
      assert.equal(saved.status, 200, saved.text);
      assert.equal(await prisma.permissionChange.count({ where: { teamId: victim.team.id, action: "manageClients", role: "TEAM_LEAD", allowed: true } }), 1, "the change is logged");
      assert.equal(await prisma.permissionChange.count({ where: { teamId: victim.team.id, changedById: attacker.users.ADMIN.id } }), 0, "nothing logged against us by them");

      // Now the lead adds a client, and it lands in their own team, never another.
      const ok = await charlieLead.req("POST", "/api/clients", { name: `Lead client ${run}`, status: "STABLE", createGoogleSheet: true, integrations: ["GUESTY"] });
      assert.equal(ok.status, 200, ok.text);
      const created = await prisma.client.findFirstOrThrow({ where: { name: `Lead client ${run}`, status: "STABLE" }, include: { integrations: true } });
      assert.equal(created.squadId, sq.charlie.id);
      assert.equal(created.integrations.length, 0, "integrations stay with admins");
      assert.equal((await charlieLead.req("POST", "/api/clients", { name: `Into alfa ${run}`, status: "STABLE", squadId: sq.alfa.id })).status, 403);
      assert.equal((await charlieLead.req("PATCH", `/api/clients/${created.id}`, { squadId: sq.alfa.id })).status, 403, "a lead can't move a client out");
      assert.ok((await charlieLead.req("PATCH", `/api/clients/${sq.client.id}`, { name: "pwned" })).status >= 400, "or edit another team's");
      assert.equal((await prisma.client.findUniqueOrThrow({ where: { id: sq.client.id } })).name, `Alfa client ${run}`);
      // The other company's lead got nothing.
      assert.equal(await prisma.client.count({ where: { name: `Into alfa ${run}` } }), 0);

      // Unticking takes effect on the lead's very next request.
      assert.equal((await admin.req("PUT", "/api/settings/permissions", { grid: { manageClients: [] } })).status, 200);
      assert.equal((await charlieLead.req("POST", "/api/clients", { name: `Again ${run}`, status: "STABLE" })).status, 403);
    });

    await test("recurring tasks belong to a shift, and only your own team's can be changed", async () => {
      const alfaSeries = await prisma.task.create({
        data: { teamId: victim.team.id, squadId: sq.alfa.id, title: `Alfa series ${run}`, date: new Date(), isRecurringTemplate: true, repeatMode: "DAILY", shiftTypeId: victim.shift.id },
      });
      const edit = { title: "pwned", shiftTypeId: victim.shift.id, priority: "NORMAL", startDate: "2026-12-08", repeatMode: "DAILY", repeatDays: [] };
      for (const c of [charlieLead, mallory]) {
        assert.equal((await c.req("PATCH", `/api/tasks/series/${alfaSeries.id}`, edit)).status, 404);
        assert.equal((await c.req("DELETE", `/api/tasks/series/${alfaSeries.id}`)).status, 404);
      }
      assert.equal((await prisma.task.findUniqueOrThrow({ where: { id: alfaSeries.id } })).title, `Alfa series ${run}`);

      const create = { title: `Charlie series ${run}`, date: "2026-12-08", priority: "NORMAL", status: "UPCOMING", repeatMode: "DAILY" };
      assert.equal((await charlieLead.req("POST", "/api/tasks", { ...create, assignedUserId: victim.users.EMPLOYEE.id })).status, 400, "no shift: refused");
      const made = await charlieLead.req("POST", "/api/tasks", { ...create, shiftTypeId: victim.shift.id, assignedUserId: victim.users.EMPLOYEE.id });
      assert.equal(made.status, 200, made.text);
      const series = await prisma.task.findFirstOrThrow({ where: { title: `Charlie series ${run}`, isRecurringTemplate: true } });
      assert.equal(series.assignedUserId, null, "never tied to one person");
      assert.equal(series.squadId, sq.charlie.id);

      const changed = await charlieLead.req("PATCH", `/api/tasks/series/${series.id}`, { ...edit, title: `Charlie series ${run}`, repeatMode: "WEEKLY", repeatDays: [3, 1] });
      assert.equal(changed.status, 200, changed.text);
      assert.deepEqual((await prisma.task.findUniqueOrThrow({ where: { id: series.id } })).repeatDays, [1, 3]);

      // The admin takes the box away from team leads: blocked on the next request.
      assert.equal((await admin.req("PUT", "/api/settings/permissions", { grid: { manageRecurringTasks: ["HR", "EMPLOYEE"] } })).status, 200);
      assert.equal((await charlieLead.req("PATCH", `/api/tasks/series/${series.id}`, edit)).status, 403);
      assert.equal((await charlieLead.req("DELETE", `/api/tasks/series/${series.id}`)).status, 403);
      assert.equal((await charlieLead.req("POST", "/api/tasks", { ...create, title: "again", shiftTypeId: victim.shift.id })).status, 403);
      assert.equal((await admin.req("PUT", "/api/settings/permissions", { grid: { manageRecurringTasks: ["HR", "TEAM_LEAD", "EMPLOYEE"] } })).status, 200);

      assert.equal((await charlieLead.req("DELETE", `/api/tasks/series/${series.id}`)).status, 200);
      assert.ok((await prisma.task.findUniqueOrThrow({ where: { id: series.id } })).deletedAt, "deleting stops the series");
    });

    await test("broken input is a 400, never a 500", async () => {
      for (const path of ["/api/tasks", "/api/clients", "/api/notices", "/api/leave", "/api/reviews/stays"]) {
        for (const raw of ["{not json", "[1,2,3]", "{}"]) {
          const r = await admin.req("POST", path, undefined, raw);
          assert.ok(r.status >= 400 && r.status < 500, `${path} with ${raw} → ${r.status}`);
        }
      }
    });

    await test("sign-in locks after 10 wrong passwords, even with the right one", async () => {
      const target = victim.users.TEAM_LEAD;
      const c = new Client();
      for (let i = 0; i < 10; i++) assert.equal(await c.signIn(target.email, "wrong-password", `10.4.${i}.1`), "INVALID_CREDENTIALS");
      assert.equal(await c.signIn(target.email, target.password, "10.4.99.1"), "TOO_MANY_ATTEMPTS");
      await prisma.rateLimit.deleteMany({ where: { key: `login:account:${target.email}` } });
      assert.equal(await c.signIn(target.email, target.password, "10.4.99.2"), null, "works again once the window is cleared");
    });

    await test("Airbnb email sync rejects missing or wrong keys", async () => {
      const anon = new Client();
      assert.equal((await anon.req("POST", "/api/inbound/reviews", { messages: [] })).status, 401);
      const r = await fetch(BASE + "/api/inbound/reviews", { method: "POST", headers: { authorization: "Bearer thq_rev_wrong", "content-type": "application/json" }, body: "{}" });
      assert.equal(r.status, 401);
    });

    await test("signed-out visitors get nothing", async () => {
      const anon = new Client();
      for (const path of ["/api/users", "/api/tasks", "/api/payroll?month=2026-10"]) {
        const r = await anon.req("GET", path);
        assert.ok(r.status === 401 || r.status === 403 || r.status === 307, `${path} → ${r.status}`);
      }
      const page = await anon.req("GET", "/dashboard");
      assert.ok([302, 303, 307].includes(page.status), "dashboard redirects to sign-in");
    });
  } finally {
    await cleanup([victim.team.id, attacker.team.id]);
    await prisma.$disconnect();
  }
  console.log(`\n${passed} passed`);
}

main().catch(async (err) => {
  console.error(err);
  process.exit(1);
});
