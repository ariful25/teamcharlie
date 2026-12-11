// End-to-end: a client's Guesty, Hostaway or Hospitable account syncs into
// that client only. Run with `npm run test:pms-sync` against a LOCAL database
// (DATABASE_URL on localhost); it refuses anything else. A local HTTP server
// stands in for all three PMS APIs, serving the fixtures in
// scripts/fixtures/pms.ts, and records every request.

import assert from "node:assert/strict";
import http from "node:http";
import { randomUUID } from "node:crypto";
import * as fx from "./fixtures/pms";

const dbUrl = process.env.DATABASE_URL ?? "";
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(dbUrl)) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}
process.env.NEXTAUTH_SECRET ||= "test-secret-for-encryption";

type Hit = { method: string; path: string; query: URLSearchParams; auth: string };

async function main() {
  const hits: Hit[] = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://x");
      const auth = String(req.headers.authorization ?? "");
      hits.push({ method: req.method ?? "", path: url.pathname, query: url.searchParams, auth });
      const send = (status: number, json: unknown) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(json));
      const q = url.searchParams;
      const p = url.pathname;
      const firstPage = (q.get("skip") ?? q.get("offset") ?? "0") === "0" && !q.get("afterId") && (q.get("page") ?? "1") === "1";

      if (p === "/guesty/oauth2/token") {
        const form = new URLSearchParams(body);
        return form.get("client_secret") === "good" ? send(200, { access_token: "guesty-token", expires_in: 86400 }) : send(401, { error: "invalid_client" });
      }
      if (p === "/hostaway/v1/accessTokens") {
        const form = new URLSearchParams(body);
        return form.get("client_secret") === "good" ? send(200, { access_token: "hostaway-token", expires_in: 63072000 }) : send(403, { status: "fail" });
      }
      if (p.startsWith("/guesty/")) {
        if (auth !== "Bearer guesty-token") return send(401, {});
        const rows = p === "/guesty/v1/listings" ? [fx.guestyListing] : p === "/guesty/v1/reservations" ? fx.guestyReservations : p === "/guesty/v1/reviews" ? fx.guestyReviews : null;
        return rows ? send(200, { results: firstPage ? rows : [], count: rows.length }) : send(404, {});
      }
      if (p.startsWith("/hostaway/")) {
        if (auth !== "Bearer hostaway-token") return send(403, {});
        const rows = p === "/hostaway/v1/listings" ? [fx.hostawayListing] : p === "/hostaway/v1/reservations" ? fx.hostawayReservations : p === "/hostaway/v1/reviews" ? fx.hostawayReviews : null;
        return rows ? send(200, { status: "success", result: firstPage ? rows : [] }) : send(404, {});
      }
      if (p.startsWith("/hospitable/v2/")) {
        if (auth !== "Bearer hosp-good") return send(401, { message: "Unauthenticated." });
        const id = fx.hospitableProperty.id;
        const rows =
          p === "/hospitable/v2/properties" ? [fx.hospitableProperty]
          : p === "/hospitable/v2/reservations" ? (q.getAll("properties[]").includes(id) ? fx.hospitableReservations : [])
          : p === `/hospitable/v2/properties/${id}/reviews` ? fx.hospitableReviews
          : null;
        return rows ? send(200, { data: rows, meta: { current_page: 1, last_page: 1 } }) : send(404, {});
      }
      send(404, {});
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.PMS_FAKE_BASE_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  const { prisma } = await import("../lib/prisma");
  const { encryptSecret } = await import("../lib/crypto");
  const { syncClientPms } = await import("../lib/pms/sync");

  const tag = randomUUID().slice(0, 8);
  const company = await prisma.team.create({ data: { name: `PMS ${tag}`, slug: `pms-${tag}` } });
  const rival = await prisma.team.create({ data: { name: `Rival ${tag}`, slug: `rival-${tag}` } });
  const admin = await prisma.user.create({ data: { name: "PMS admin", email: `pms-${tag}@example.test`, passwordHash: "x", role: "ADMIN", teamId: company.id } });
  const client = (teamId: string, name: string) => prisma.client.create({ data: { name: `${name} ${tag}`, teamId } });
  const hospClient = await client(company.id, "Hosp");
  const awayClient = await client(company.id, "Away");
  const guestyClient = await client(company.id, "Guesty");
  const rivalClient = await client(rival.id, "Rival");

  const connect = (clientId: string, provider: "GUESTY" | "HOSTAWAY" | "HOSPITABLE", creds: object) =>
    prisma.clientIntegration.create({
      data: { clientId, provider, status: "CONNECTED", connectedAt: new Date(), connectedById: admin.id, credentialsEnc: encryptSecret(JSON.stringify(creds)) },
    });

  // Already in Charlie HQ: the Hospitable home (typed in by hand, Wi-Fi name
  // set) with one review that arrived by email. The rival company has the
  // Hostaway home's Airbnb id too: it must never be touched.
  const maple = await prisma.propertyKnowledgeItem.create({
    data: { clientId: hospClient.id, internalName: "Maple (ours)", airbnbUrl: "https://www.airbnb.com/rooms/700000000000000001?source=x", wifiName: "Keep this name" },
  });
  await prisma.listingReview.create({
    data: { propertyId: maple.id, source: "EMAIL", rating: 5, comment: "Spotless  and cozy.", fingerprint: `email-${tag}`, createdById: admin.id },
  });
  const rivalItem = await prisma.propertyKnowledgeItem.create({
    data: { clientId: rivalClient.id, internalName: "Rival chalet", airbnbUrl: "https://www.airbnb.com/rooms/800000000000000002", airbnbListingId: "800000000000000002" },
  });

  let passed = 0;
  async function test(name: string, fn: () => Promise<void>) {
    hits.length = 0;
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  }
  const now = new Date("2026-12-10T12:00:00Z");

  try {
    const hosp = await connect(hospClient.id, "HOSPITABLE", { token: "hosp-good" });

    await test("Hospitable: links the existing home by Airbnb id, fills only empty fields", async () => {
      const s = await syncClientPms(hosp.id, now);
      assert.deepEqual(s.listings, { linked: 1, created: 0, filled: 1, noAirbnb: 0 });
      const item = await prisma.propertyKnowledgeItem.findUniqueOrThrow({ where: { id: maple.id } });
      assert.equal(item.pmsProvider, "hospitable");
      assert.equal(item.pmsListingId, fx.hospitableProperty.id);
      assert.equal(item.airbnbListingId, "700000000000000001");
      assert.equal(item.wifiName, "Keep this name", "a field typed in Charlie HQ is never overwritten");
      assert.equal(item.wifiPassword, "maple-pass-1");
      assert.equal(item.internalName, "Maple (ours)");
      assert.ok(hits.every((h) => h.method === "GET"), "read only: no writes to the PMS");
    });

    await test("Hospitable: Airbnb stays tracked, cancelled never-seen stay skipped, Booking.com counted", async () => {
      const stays = await prisma.guestStay.findMany({ where: { teamId: company.id }, orderBy: { confirmationCode: "asc" } });
      assert.deepEqual(stays.map((x) => x.confirmationCode), ["HMAAAA1111"]);
      assert.equal(stays[0].guestName, "Paula Example");
      assert.equal(stays[0].propertyId, maple.id);
      assert.equal(stays[0].checkOut?.toISOString().slice(0, 10), "2026-09-26");
      const row = await prisma.clientIntegration.findUniqueOrThrow({ where: { id: hosp.id } });
      const s = row.lastSyncSummary as any;
      assert.equal(s.reservations.otherChannels.booking, 1);
    });

    await test("Hospitable: reviews saved once, the emailed one is recognised, stay gets its rating", async () => {
      const reviews = await prisma.listingReview.findMany({ where: { propertyId: maple.id }, orderBy: { rating: "asc" } });
      assert.equal(reviews.length, 2, "the emailed review is not added a second time");
      assert.deepEqual(reviews.map((r) => r.rating), [2, 5]);
      assert.equal(reviews[0].source, "HOSPITABLE");
      assert.equal(reviews[0].privateNote, "Please add a grab bar in the tub.");
      assert.ok(reviews[0].respondedAt, "already answered in Hospitable");
      assert.equal(reviews[1].source, "EMAIL");
      assert.equal(reviews[1].externalId, "hospitable:33333333-aaaa-4bbb-8ccc-000000000002");
      const stay = await prisma.guestStay.findFirstOrThrow({ where: { teamId: company.id, confirmationCode: "HMAAAA1111" } });
      assert.equal(stay.rating, 2);
      assert.equal(stay.reviewId, reviews[0].id);
      const respond = await prisma.task.count({ where: { teamId: company.id, sourceRef: `stay:${stay.id}:respond` } });
      assert.equal(respond, 0, "answered in Hospitable already: no respond task, not even a completed one");
    });

    await test("Hospitable: a second sync adds nothing", async () => {
      const before = await prisma.listingReview.count({ where: { propertyId: maple.id } });
      const s = await syncClientPms(hosp.id, new Date(now.getTime() + 60_000));
      assert.equal(s.reviews.added, 0);
      assert.equal(s.reservations.created, 0);
      assert.equal(s.listings.created, 0);
      assert.equal(await prisma.listingReview.count({ where: { propertyId: maple.id } }), before);
      assert.equal(await prisma.propertyKnowledgeItem.count({ where: { clientId: hospClient.id } }), 1);
    });

    const away = await connect(awayClient.id, "HOSTAWAY", { accountId: "1234", apiKey: "good" });

    await test("Hostaway: new home created on this client only, never the rival company's", async () => {
      const s = await syncClientPms(away.id, now);
      assert.equal(s.listings.created, 1);
      const items = await prisma.propertyKnowledgeItem.findMany({ where: { clientId: awayClient.id } });
      assert.equal(items.length, 1);
      assert.equal(items[0].status, "NEEDS_REVIEW");
      assert.equal(items[0].doorCode, "4821");
      assert.equal(items[0].airbnbUrl, "https://www.airbnb.com/rooms/800000000000000002");
      const untouched = await prisma.propertyKnowledgeItem.findUniqueOrThrow({ where: { id: rivalItem.id } });
      assert.equal(untouched.pmsProvider, null);
      assert.equal(untouched.doorCode, null);
      assert.equal(await prisma.guestStay.count({ where: { teamId: rival.id } }), 0);
      assert.equal(await prisma.listingReview.count({ where: { propertyId: rivalItem.id } }), 0);
    });

    await test("Hostaway: ratings out of 10 become stars; an odd score waits for a person", async () => {
      const item = await prisma.propertyKnowledgeItem.findFirstOrThrow({ where: { clientId: awayClient.id } });
      const reviews = await prisma.listingReview.findMany({ where: { propertyId: item.id }, orderBy: { rating: "asc" } });
      assert.deepEqual(reviews.map((r) => r.rating), [3, 5]);
      const inbox = await prisma.reviewInboxItem.findMany({ where: { teamId: company.id, fromAddress: "hostaway" } });
      assert.equal(inbox.length, 1);
      assert.equal(inbox[0].status, "NEEDS_REVIEW");
      assert.equal(inbox[0].body, "Odd score.");
      assert.equal(inbox[0].propertyId, item.id);
      const s = (await prisma.clientIntegration.findUniqueOrThrow({ where: { id: away.id } })).lastSyncSummary as any;
      assert.equal(s.reviews.needsPerson, 1);
      assert.equal(s.reviews.otherChannels, 1);
      assert.equal(s.reservations.otherChannels.booking, 1);
      const codes = (await prisma.guestStay.findMany({ where: { teamId: company.id, pmsProvider: "hostaway" } })).map((x) => x.confirmationCode);
      assert.deepEqual(codes, ["HMDDDD4444"]);
    });

    await test("Hostaway: the inbox item is not repeated on the next sync", async () => {
      const s = await syncClientPms(away.id, new Date(now.getTime() + 60_000));
      assert.equal(s.reviews.needsPerson, 0);
      assert.equal(await prisma.reviewInboxItem.count({ where: { teamId: company.id, fromAddress: "hostaway" } }), 1);
      assert.equal(hits.filter((h) => h.path === "/hostaway/v1/accessTokens").length, 0, "the saved token is reused");
    });

    await test("Hostaway: a person saves the odd score from the inbox; the next sync keeps one copy", async () => {
      const { resolveInboxItem } = await import("../lib/listing-health/inbox");
      const item = await prisma.propertyKnowledgeItem.findFirstOrThrow({ where: { clientId: awayClient.id } });
      const waiting = await prisma.reviewInboxItem.findFirstOrThrow({ where: { teamId: company.id, fromAddress: "hostaway" } });
      await resolveInboxItem(company.id, admin.id, waiting.id, { action: "SAVE", propertyId: item.id, rating: 4, comment: "Odd score.", guestName: "Odd Score" });
      const saved = await prisma.listingReview.findFirstOrThrow({ where: { propertyId: item.id, rating: 4 } });
      assert.equal(saved.source, "HOSTAWAY");
      assert.equal(saved.externalId, "hostaway:28164901");
      await syncClientPms(away.id, new Date(now.getTime() + 120_000));
      assert.equal(await prisma.listingReview.count({ where: { propertyId: item.id } }), 3);
      assert.equal(await prisma.reviewInboxItem.count({ where: { teamId: company.id, fromAddress: "hostaway", status: "NEEDS_REVIEW" } }), 0);
    });

    const gst = await connect(guestyClient.id, "GUESTY", { clientId: "cid", clientSecret: "good" });

    await test("Guesty: one login for two syncs, host reviews skipped, unknown layout not guessed", async () => {
      await syncClientPms(gst.id, now);
      await syncClientPms(gst.id, new Date(now.getTime() + 60_000));
      const row = await prisma.clientIntegration.findUniqueOrThrow({ where: { id: gst.id } });
      assert.equal(row.tokenRequestedAt.length, 1, "Guesty allows 5 logins a day: the token is kept");
      assert.equal(hits.filter((h) => h.path === "/guesty/oauth2/token").length, 1);
      const item = await prisma.propertyKnowledgeItem.findFirstOrThrow({ where: { clientId: guestyClient.id } });
      assert.equal(item.airbnbListingId, "900000000000000003");
      assert.equal(item.doorCode, null, "a code in free text is never read");
      const reviews = await prisma.listingReview.findMany({ where: { propertyId: item.id } });
      assert.deepEqual(reviews.map((r) => r.rating), [4]);
      assert.equal(await prisma.reviewInboxItem.count({ where: { teamId: company.id, fromAddress: "guesty" } }), 1);
      const codes = (await prisma.guestStay.findMany({ where: { teamId: company.id, pmsProvider: "guesty" } })).map((x) => x.confirmationCode);
      assert.deepEqual(codes, ["HMGGGG7777"], "direct bookings and inquiries are not tracked");
    });

    await test("A refused key marks the connection as needing attention, in plain words", async () => {
      const bad = await connect(rivalClient.id, "HOSPITABLE", { token: "hosp-expired" });
      await assert.rejects(syncClientPms(bad.id, now), /Hospitable refused the key/);
      const row = await prisma.clientIntegration.findUniqueOrThrow({ where: { id: bad.id } });
      assert.equal(row.status, "ERROR");
      assert.match(row.lastError ?? "", /refused the key/);
      assert.equal(await prisma.propertyKnowledgeItem.count({ where: { clientId: rivalClient.id } }), 1);
    });

    await test("Keys stay encrypted at rest", async () => {
      const rows = await prisma.clientIntegration.findMany({ where: { clientId: { in: [hospClient.id, awayClient.id, guestyClient.id] } } });
      for (const r of rows) {
        assert.doesNotMatch(r.credentialsEnc ?? "", /good|hosp-/);
        assert.doesNotMatch(r.accessTokenEnc ?? "", /token/);
      }
    });
  } finally {
    for (const t of [company.id, rival.id]) {
      const clientIds = (await prisma.client.findMany({ where: { teamId: t }, select: { id: true } })).map((c) => c.id);
      await prisma.reviewInboxItem.deleteMany({ where: { teamId: t } });
      await prisma.stayEvent.deleteMany({ where: { stay: { teamId: t } } });
      await prisma.task.deleteMany({ where: { teamId: t } });
      await prisma.guestStay.deleteMany({ where: { teamId: t } });
      await prisma.listingReview.deleteMany({ where: { property: { clientId: { in: clientIds } } } });
      await prisma.propertyKnowledgeItem.deleteMany({ where: { clientId: { in: clientIds } } });
      await prisma.client.deleteMany({ where: { teamId: t } });
    }
    await prisma.user.deleteMany({ where: { teamId: { in: [company.id, rival.id] } } });
    await prisma.team.deleteMany({ where: { id: { in: [company.id, rival.id] } } });
    await prisma.$disconnect();
    server.close();
  }
  console.log(`\n${passed} passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
