// Tests for lib/pms/read.ts: run with `npm run test:pms`.

import assert from "node:assert/strict";
import {
  airbnbCode,
  airbnbIdFromUrl,
  calendarDay,
  hostawayStars,
  readGuestyListing,
  readGuestyReservation,
  readGuestyReview,
  readHospitableListing,
  readHospitableReservation,
  readHospitableReview,
  readHostawayListing,
  readHostawayReservation,
  readHostawayReview,
  readTime,
} from "../lib/pms/read";
import * as F from "./fixtures/pms";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

test("helpers read Airbnb ids, codes, days and times", () => {
  assert.equal(airbnbIdFromUrl("https://www.airbnb.com/rooms/800000000000000002?adults=2"), "800000000000000002");
  assert.equal(airbnbIdFromUrl("https://www.airbnb.co.uk/rooms/plus/12345678"), "12345678");
  assert.equal(airbnbIdFromUrl("https://example.com/rooms/x"), null);
  assert.equal(airbnbCode("420830-guest-1-confirmation-HMEEEE5555"), "HMEEEE5555");
  assert.equal(airbnbCode(null, "hmdddd4444"), "HMDDDD4444");
  assert.equal(airbnbCode("5566778899"), null);
  assert.equal(calendarDay("2026-09-19T00:00:00-05:00"), "2026-09-19");
  assert.equal(readTime("2026-11-16 21:40:26")?.toISOString(), "2026-11-16T21:40:26.000Z");
  assert.equal(readTime("nonsense"), null);
});

test("Hospitable listing: Airbnb id, Wi-Fi, capacity, rules", () => {
  const l = readHospitableListing(F.hospitableProperty);
  assert.equal(l.airbnbListingId, "700000000000000001");
  assert.equal(l.name, "Maple");
  assert.equal(l.listingName, "Bright Maple House");
  assert.equal(l.wifiName, "MapleNet");
  assert.equal(l.wifiPassword, "maple-pass-1");
  assert.deepEqual([l.guestCapacity, l.bedrooms, l.bathrooms, l.beds], [6, 3, 1.5, 4]);
  assert.deepEqual(l.amenities, ["Ac", "Free on premise parking", "Wifi"]);
  assert.match(l.rules!, /No smoking/);
  assert.match(l.rules!, /No parties\. Quiet hours/);
  assert.equal(l.checkInInfo, "Check-in from 16:00");
  assert.equal(l.location, "Springfield, IL, United States");
  assert.equal(l.doorCode, null);
});

test("Hospitable reservations: local calendar days, status, channel, guest name", () => {
  const [a, b, c] = F.hospitableReservations.map((r) => readHospitableReservation(r, "prop"));
  assert.deepEqual(a, { id: a.id, channel: "airbnb", confirmationCode: "HMAAAA1111", listingId: "prop", guestName: "Paula Example", guests: 2, checkIn: "2026-09-19", checkOut: "2026-09-26", status: "booked" });
  assert.equal(b.status, "cancelled");
  assert.equal(c.channel, "booking");
});

test("Hospitable reviews: stars, private feedback, reply", () => {
  const [a, b] = F.hospitableReviews.map((r) => readHospitableReview(r, "prop"));
  assert.equal(a.rating, 2);
  assert.equal(a.confirmationCode, "HMAAAA1111");
  assert.equal(a.privateNote, "Please add a grab bar in the tub.");
  assert.equal(a.replied, true);
  assert.equal(a.guestName, "Paula Example");
  assert.equal(b.rating, 5);
  assert.equal(b.replied, false);
  assert.equal(b.guestName, null);
});

test("Hostaway listing: Airbnb id from the URL, door code, check-in hour", () => {
  const l = readHostawayListing(F.hostawayListing);
  assert.equal(l.airbnbListingId, "800000000000000002");
  assert.equal(l.name, "GOLF");
  assert.equal(l.listingName, "Pearl of the Mountains");
  assert.equal(l.doorCode, "4821");
  assert.equal(l.checkInInfo, "Check-in from 17:00");
  assert.equal(l.guestCapacity, 10);
});

test("Hostaway reservations: channel 2018 is Airbnb, codes found inside long ids", () => {
  const [a, b, c, d] = F.hostawayReservations.map(readHostawayReservation);
  assert.equal(a.channel, "airbnb");
  assert.equal(a.confirmationCode, "HMDDDD4444");
  assert.equal(a.status, "booked");
  assert.equal(b.confirmationCode, "HMEEEE5555");
  assert.equal(b.status, "cancelled");
  assert.equal(b.guestName, "Mia Test");
  assert.equal(c.channel, "booking");
  assert.equal(d.status, "other");
});

test("Hostaway reviews: out of 10 becomes stars, never guessed", () => {
  assert.equal(hostawayStars(10), 5);
  assert.equal(hostawayStars(6), 3);
  assert.equal(hostawayStars(7), null);
  assert.equal(hostawayStars(0), null);
  assert.equal(hostawayStars("8"), 4);
  const [a, b, host, odd, booking] = F.hostawayReviews.map(readHostawayReview);
  assert.equal(a!.rating, 5);
  assert.equal(a!.confirmationCode, "HMDDDD4444");
  assert.equal(a!.reviewDate?.toISOString(), "2026-11-16T21:40:26.000Z");
  assert.equal(b!.rating, 3);
  assert.equal(b!.replied, true);
  assert.equal(host, null, "host-to-guest reviews are skipped");
  assert.equal(odd!.rating, null, "an odd score waits for a person");
  assert.equal(booking!.channel, "booking");
  assert.equal(booking!.rating, null);
});

test("Guesty listing: Airbnb id from the integration, never a code from free text or channel secrets", () => {
  const l = readGuestyListing(F.guestyListing);
  assert.equal(l.airbnbListingId, "900000000000000003");
  assert.equal(l.name, "Lake 2B");
  assert.equal(l.doorCode, null);
  assert.equal(l.rules, "No smoking.");
  assert.ok(!JSON.stringify(l).includes("never-read"));
  assert.ok(!JSON.stringify(l).includes("9911"));
});

test("Guesty reservations: confirmed is booked, inquiries are not", () => {
  const [a, b, c] = F.guestyReservations.map(readGuestyReservation);
  assert.equal(a.channel, "airbnb");
  assert.equal(a.confirmationCode, "HMGGGG7777");
  assert.equal(a.guestName, "Gina Guest");
  assert.equal(a.status, "booked");
  assert.equal(b.channel, "direct");
  assert.equal(c.status, "other");
});

test("Guesty reviews: Airbnb layout read, host reviews skipped, unknown layout not guessed", () => {
  const [a, host, unknown] = F.guestyReviews.map(readGuestyReview);
  assert.equal(a!.rating, 4);
  assert.equal(a!.privateNote, "Fix the window.");
  assert.equal(host, null);
  assert.equal(unknown!.rating, null);
});

console.log(`\n${passed} passed`);
