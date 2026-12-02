// Clearing old Airbnb email text, against a local database:
//   DATABASE_URL=... DIRECT_URL=... npx tsx scripts/test-retention-e2e.ts
// Refuses anything that isn't localhost, like the other DB tests.

import assert from "node:assert/strict";
import { prisma } from "../lib/prisma";
import { clearOldEmailText } from "../lib/reviews/retention";
import { CONFIRMED_WITH_PAYOUT } from "./fixtures/airbnb-emails";

const url = process.env.DATABASE_URL ?? "";
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
  console.error("Refusing to run: DATABASE_URL must point at a local database.");
  process.exit(1);
}

const NOW = new Date("2026-12-02T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

async function main() {
  const team = await prisma.team.create({ data: { name: `Retention ${Date.now()}`, slug: `retention-${Date.now()}` } });
  const client = await prisma.client.create({ data: { name: "Client", teamId: team.id } });
  const listing = await prisma.propertyKnowledgeItem.create({ data: { clientId: client.id, internalName: "Listing", airbnbUrl: "https://www.airbnb.com/rooms/1" } });
  const stay = await prisma.guestStay.create({
    data: { teamId: team.id, guestName: "Ana", propertyId: listing.id, checkIn: new Date("2026-08-08T00:00:00Z"), checkOut: new Date("2026-08-12T00:00:00Z") },
  });

  let n = 0;
  const item = (over: Record<string, unknown>) =>
    prisma.reviewInboxItem.create({
      data: { teamId: team.id, externalId: `m${n++}`, subject: "s", fromAddress: "automated@airbnb.com", body: "Guest details here", status: "SAVED", kind: "OTHER", ...over } as never,
    });
  const old = await item({ receivedAt: daysAgo(91) });
  const waiting = await item({ receivedAt: daysAgo(200), status: "NEEDS_REVIEW", kind: "GUEST_REVIEW" });
  const recent = await item({ receivedAt: daysAgo(89) });
  const booking = await item({ receivedAt: daysAgo(120), kind: "CONFIRMED", stayId: stay.id, body: CONFIRMED_WITH_PAYOUT.body });

  const first = await clearOldEmailText(NOW);
  const body = async (id: string) => (await prisma.reviewInboxItem.findUniqueOrThrow({ where: { id } })).body;

  assert.equal(await body(old.id), "", "older than 90 days: cleared");
  assert.equal(await body(recent.id), "Guest details here", "younger than 90 days: kept");
  assert.equal(await body(waiting.id), "Guest details here", "still waiting for a person: kept");
  assert.equal(await body(booking.id), "", "booking email: cleared");
  const saved = await prisma.guestStay.findUniqueOrThrow({ where: { id: stay.id } });
  assert.equal(saved.payoutCents, 40670, "the amount was read before the text went");
  assert.equal(first.cleared, 2);

  const second = await clearOldEmailText(NOW);
  assert.equal(second.cleared, 0, "a second run changes nothing");

  await prisma.reviewInboxItem.deleteMany({ where: { teamId: team.id } });
  await prisma.guestStay.deleteMany({ where: { teamId: team.id } });
  await prisma.propertyKnowledgeItem.deleteMany({ where: { clientId: client.id } });
  await prisma.client.delete({ where: { id: client.id } });
  await prisma.team.delete({ where: { id: team.id } });
  console.log("Retention e2e: 7 checks passed");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
