// Tests for lib/performance — run with `npm run test:performance`.

import assert from "node:assert/strict";
import { readStayMoney, toCents } from "../lib/performance/payout";
import { isAirbnbCalendarUrl, parseCalendar } from "../lib/performance/ical";
import { dailyOccupancy, flagsFor, listingPerformance, periodRange, previousRange, totalPerformance } from "../lib/performance/calc";
import { CONFIRMED, CONFIRMED_WITH_PAYOUT, UPDATED } from "./fixtures/airbnb-emails";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log("Performance");

test("amounts in Airbnb's formats", () => {
  assert.equal(toCents("$353.00"), 35300);
  assert.equal(toCents("-$9.70"), -970);
  assert.equal(toCents("$1,175.00"), 117500);
  assert.equal(toCents("€ 85,50"), 8550);
  assert.equal(toCents("no money here"), null);
});

test("real booking email: room fee after adjustments, payout and currency", () => {
  const m = readStayMoney(CONFIRMED_WITH_PAYOUT.body);
  assert.deepEqual(m, { currency: "USD", nights: 4, roomCents: 35300 - 970, payoutCents: 40670 });
});

test("the guest's discount is not the host's: only HOST PAYOUT lines count", () => {
  // "Discount from Airbnb -$12.03" sits under GUEST PAID and must not lower our rate.
  assert.equal(readStayMoney(CONFIRMED_WITH_PAYOUT.body)?.roomCents, 34330);
});

test("emails without a payout section give nothing, never a guess", () => {
  assert.equal(readStayMoney(CONFIRMED.body), null); // fixture cut before HOST PAYOUT
  assert.equal(readStayMoney(UPDATED.body), null); // "Reservation updated" has no amounts
});

test("a percentage in a discount label isn't read as the amount", () => {
  const body = "HOST PAYOUT\n7 nights room fee $700.00\n7% weekly discount -$49.00\nHost service fee (15.5%) -$100.95\nYOU EARN $550.05";
  assert.equal(readStayMoney(body)?.roomCents, 65100);
});

const ICS = [
  "BEGIN:VCALENDAR",
  "PRODID:-//Airbnb Inc//Hosting Calendar 1.0//EN",
  "BEGIN:VEVENT",
  "DTEND;VALUE=DATE:20261112",
  "DTSTART;VALUE=DATE:20261108",
  "UID:1418fb94e984-aaaa@airbnb.com",
  "DESCRIPTION:Reservation URL: https://www.airbnb.com/hosting/reservations/details/HMZZ11YY22\\nPhone Number (Last 4 Digits): 1234",
  "SUMMARY:Reserved",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTEND;VALUE=DATE:20261120",
  "DTSTART;VALUE=DATE:20261115",
  "UID:7f3e-bbbb@airbnb.com",
  "SUMMARY:Airbnb (Not available)",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTSTART;VALUE=DATE:20261201",
  "DTEND;VALUE=DATE:20261203",
  "UID:folded-",
  " cccc@airbnb.com",
  "SUMMARY:Reserved",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

test("calendar export: reserved vs blocked, code kept, phone digits dropped", () => {
  const events = parseCalendar(ICS);
  assert.deepEqual(events[0], { uid: "1418fb94e984-aaaa@airbnb.com", start: "2026-11-08", end: "2026-11-12", kind: "RESERVED", code: "HMZZ11YY22" });
  assert.equal(events[1].kind, "BLOCKED");
  assert.equal(events[2].uid, "folded-cccc@airbnb.com");
  assert.ok(!JSON.stringify(events).includes("1234"));
});

test("only Airbnb calendar links are fetched", () => {
  assert.ok(isAirbnbCalendarUrl("https://www.airbnb.com/calendar/ical/27432872.ics?s=abc123"));
  assert.ok(isAirbnbCalendarUrl("https://www.airbnb.co.uk/calendar/ical/27432872.ics?s=abc"));
  assert.ok(!isAirbnbCalendarUrl("http://www.airbnb.com/calendar/ical/1.ics?s=a"));
  assert.ok(!isAirbnbCalendarUrl("https://airbnb.com.evil.io/calendar/ical/1.ics"));
  assert.ok(!isAirbnbCalendarUrl("https://169.254.169.254/calendar/ical/1.ics"));
  assert.ok(!isAirbnbCalendarUrl("https://www.airbnb.com/rooms/1"));
});

const NOV = { from: "2026-11-01", to: "2026-12-01" };

test("occupancy is booked ÷ (nights − blocked)", () => {
  const p = listingPerformance(NOV, [], parseCalendar(ICS));
  assert.equal(p.nights, 30);
  assert.equal(p.bookedNights, 4);
  assert.equal(p.blockedNights, 5);
  assert.equal(p.availableNights, 25);
  assert.equal(p.occupancy, 4 / 25);
});

test("a stay in the emails and on the calendar counts once, priced from the email", () => {
  const stay = { checkIn: "2026-11-08", checkOut: "2026-11-12", roomCents: 34330, payoutCents: 40670, bookedNights: 4 };
  const p = listingPerformance(NOV, [stay], parseCalendar(ICS));
  assert.equal(p.bookedNights, 4);
  assert.equal(p.pricedNights, 4);
  assert.equal(p.roomCents, 34330);
  assert.equal(p.avgRateCents, Math.round(34330 / 4));
});

test("a stay crossing the range edge only counts its nights inside", () => {
  const stay = { checkIn: "2026-10-30", checkOut: "2026-11-03", roomCents: 40000, payoutCents: 36000, bookedNights: 4 };
  const p = listingPerformance(NOV, [stay], []);
  assert.equal(p.bookedNights, 2);
  assert.equal(p.roomCents, 20000);
  assert.equal(p.payoutCents, 18000);
});

test("dates changed after booking: value per night carried over and flagged", () => {
  const stay = { checkIn: "2026-11-10", checkOut: "2026-11-16", roomCents: 40000, payoutCents: 36000, bookedNights: 4 };
  const p = listingPerformance(NOV, [stay], []);
  assert.equal(p.bookedNights, 6);
  assert.equal(p.roomCents, 60000);
  assert.equal(p.estimatedStays, 1);
});

test("unpriced nights still count for occupancy, never for the rate", () => {
  const p = listingPerformance(NOV, [{ checkIn: "2026-11-01", checkOut: "2026-11-11", roomCents: null, payoutCents: null, bookedNights: null }], []);
  assert.equal(p.bookedNights, 10);
  assert.equal(p.pricedNights, 0);
  assert.equal(p.avgRateCents, null);
  assert.equal(p.revparCents, null);
});

test("a fully blocked month has no occupancy, not 0%", () => {
  const p = listingPerformance(NOV, [], [{ start: "2026-10-01", end: "2027-01-01", kind: "BLOCKED" }]);
  assert.equal(p.availableNights, 0);
  assert.equal(p.occupancy, null);
});

test("portfolio totals re-derive rates instead of averaging them", () => {
  const a = listingPerformance(NOV, [{ checkIn: "2026-11-01", checkOut: "2026-11-02", roomCents: 10000, payoutCents: 9000, bookedNights: 1 }], []);
  const b = listingPerformance(NOV, [{ checkIn: "2026-11-01", checkOut: "2026-11-10", roomCents: 90000, payoutCents: 80000, bookedNights: 9 }], []);
  const t = totalPerformance([a, b]);
  assert.equal(t.avgRateCents, 10000);
  assert.equal(t.occupancy, 10 / 60);
});

test("periods: months wrap the year, ranges end exclusive", () => {
  assert.deepEqual(periodRange("lastMonth", "2026-01-15"), { from: "2025-12-01", to: "2026-01-01" });
  assert.deepEqual(periodRange("thisMonth", "2026-12-31"), { from: "2026-12-01", to: "2027-01-01" });
  assert.deepEqual(periodRange("next30", "2026-11-08"), { from: "2026-11-08", to: "2026-12-08" });
});

test("night by night: blocked nights leave the count of sellable listings", () => {
  const range = { from: "2026-11-01", to: "2026-11-04" };
  const days = dailyOccupancy(range, [
    { stays: [{ checkIn: "2026-11-01", checkOut: "2026-11-03", roomCents: null, payoutCents: null, bookedNights: null }], blocks: [] },
    { stays: [], blocks: [{ start: "2026-11-02", end: "2026-11-03", kind: "BLOCKED" }, { start: "2026-11-03", end: "2026-11-04", kind: "RESERVED" }] },
  ]);
  assert.deepEqual(days, [
    { date: "2026-11-01", booked: 1, available: 2 },
    { date: "2026-11-02", booked: 1, available: 1 },
    { date: "2026-11-03", booked: 1, available: 2 },
  ]);
});

test("comparison only between finished periods of the same length", () => {
  assert.deepEqual(previousRange("last30", periodRange("last30", "2026-11-08")), { from: "2026-09-09", to: "2026-10-09" });
  assert.deepEqual(previousRange("lastMonth", periodRange("lastMonth", "2026-01-15")), { from: "2025-11-01", to: "2025-12-01" });
  assert.equal(previousRange("next30", periodRange("next30", "2026-11-08")), null);
  assert.equal(previousRange("thisMonth", periodRange("thisMonth", "2026-11-08")), null);
});

test("flags: calendar errors first, empty listings never also called low", () => {
  const empty = listingPerformance(NOV, [], []);
  assert.deepEqual(flagsFor(empty, "ERROR"), ["CALENDAR_ERROR", "NO_BOOKINGS"]);
  const low = listingPerformance(NOV, [{ checkIn: "2026-11-01", checkOut: "2026-11-04", roomCents: null, payoutCents: null, bookedNights: null }], []);
  assert.deepEqual(flagsFor(low, "NONE"), ["LOW_OCCUPANCY", "UNPRICED", "NO_CALENDAR"]);
  const blocked = listingPerformance(NOV, [], [{ start: "2026-10-01", end: "2027-01-01", kind: "BLOCKED" }]);
  assert.deepEqual(flagsFor(blocked, "CONNECTED"), []);
});

console.log(`\n${passed} passed`);
