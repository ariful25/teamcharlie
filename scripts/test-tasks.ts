// Tests for lib/tasks/visibility.ts — run with `npm run test:tasks`.

import assert from "node:assert/strict";
import { boardPhase, COMPLETED_GRACE_MS, dueAt, releaseAt } from "../lib/tasks/visibility";
import { describeRepeat, isDueOn, nextDueOn, seriesProblem } from "../lib/tasks/recurrence";
import { taskSchema } from "../lib/validations";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}
const TZ = "Asia/Dhaka"; // UTC+6, no DST
const day = new Date("2026-10-24T00:00:00Z");

test("a shift's recurring task is released when the shift starts", () => {
  const evening = releaseAt({ recurringTemplateId: "tpl", date: day, shiftType: { startTime: "17:00" } }, TZ);
  assert.equal(evening?.toISOString(), "2026-10-24T11:00:00.000Z"); // 17:00 Dhaka
  const night = releaseAt({ recurringTemplateId: "tpl", date: day, shiftType: { startTime: "00:00" } }, TZ);
  assert.equal(night?.toISOString(), "2026-10-23T18:00:00.000Z"); // midnight Dhaka = day start
});

test("one-off tasks and recurring tasks without a shift are there from the start of the day", () => {
  assert.equal(releaseAt({ recurringTemplateId: null, date: day, shiftType: { startTime: "17:00" } }, TZ), null);
  assert.equal(releaseAt({ recurringTemplateId: "tpl", date: day, shiftType: null }, TZ), null);
});

test("unreleased tasks wait in 'later', then join the board", () => {
  const releaseAtIso = "2026-10-24T11:00:00.000Z";
  assert.equal(boardPhase({ status: "UPCOMING", releaseAt: releaseAtIso }, Date.parse("2026-10-24T10:59:00Z")), "later");
  assert.equal(boardPhase({ status: "UPCOMING", releaseAt: releaseAtIso }, Date.parse("2026-10-24T11:00:00Z")), "board");
  assert.equal(boardPhase({ status: "OVERDUE", releaseAt: null }, 0), "board");
});

test("completed tasks stay for 5 minutes, then leave the board", () => {
  const done = Date.parse("2026-10-24T12:00:00Z");
  assert.equal(boardPhase({ status: "COMPLETED", completedAt: new Date(done) }, done + 60_000), "board");
  assert.equal(boardPhase({ status: "COMPLETED", completedAt: new Date(done) }, done + COMPLETED_GRACE_MS - 1), "board");
  assert.equal(boardPhase({ status: "COMPLETED", completedAt: new Date(done) }, done + COMPLETED_GRACE_MS), "done");
  assert.equal(boardPhase({ status: "COMPLETED", completedAt: null }, done), "done", "no timestamp = completed long ago");
});

test("a completed task is done even if its shift hasn't started yet", () => {
  const done = Date.parse("2026-10-24T05:00:00Z");
  assert.equal(boardPhase({ status: "COMPLETED", completedAt: new Date(done), releaseAt: "2026-10-24T11:00:00Z" }, done + COMPLETED_GRACE_MS), "done");
});

test("due times follow the shift: an overnight shift's 00:30 is the next morning", () => {
  const evening = { startTime: "17:00" };
  assert.equal(dueAt({ date: day, dueTime: "22:00", shiftType: evening }, TZ)?.toISOString(), "2026-10-24T16:00:00.000Z", "22:00 same evening");
  assert.equal(dueAt({ date: day, dueTime: "00:30", shiftType: evening }, TZ)?.toISOString(), "2026-10-24T18:30:00.000Z", "00:30 next morning");
  assert.equal(dueAt({ date: day, dueTime: "00:30", shiftType: null }, TZ)?.toISOString(), "2026-10-23T18:30:00.000Z", "no shift: its own day");
  assert.equal(dueAt({ date: day, dueTime: null, shiftType: evening }, TZ), null);
});

test("recurring: a series is due on its days, never before its start", () => {
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  const weekly = { date: d("2026-12-07"), repeatMode: "WEEKLY", repeatDays: [2, 4], repeatDayOfMonth: null }; // Tue, Thu
  assert.equal(isDueOn(weekly, d("2026-12-07")), false, "Monday is not a Tue/Thu");
  assert.equal(isDueOn(weekly, d("2026-12-08")), true);
  assert.equal(nextDueOn(weekly, d("2026-12-07"))?.toISOString().slice(0, 10), "2026-12-08");
  const later = { date: d("2026-12-20"), repeatMode: "DAILY", repeatDays: [], repeatDayOfMonth: null };
  assert.equal(isDueOn(later, d("2026-12-07")), false, "not before its start date");
  assert.equal(nextDueOn(later, d("2026-12-07"))?.toISOString().slice(0, 10), "2026-12-20");
  const monthly = { date: d("2026-01-31"), repeatMode: "MONTHLY", repeatDays: [], repeatDayOfMonth: 31 };
  assert.equal(nextDueOn(monthly, d("2027-02-01"))?.toISOString().slice(0, 10), "2027-02-28", "the 31st clamps to a short month");
  assert.equal(nextDueOn({ ...weekly, repeatDays: [] }, d("2026-12-07")), null, "weekly with no days never fires");
});

test("a recurring task belongs to a shift, never one person", () => {
  assert.equal(seriesProblem({ repeatMode: "NONE", repeatDays: [] }), null, "one-off tasks need no shift");
  assert.match(seriesProblem({ repeatMode: "DAILY", repeatDays: [] }) ?? "", /Pick the shift/);
  assert.equal(seriesProblem({ repeatMode: "DAILY", repeatDays: [], shiftTypeId: "s" }), null);
  assert.match(seriesProblem({ repeatMode: "WEEKLY", repeatDays: [], shiftTypeId: "s" }) ?? "", /at least one day/);
  const base = { title: "Check messages", date: "2026-12-08", priority: "NORMAL", status: "UPCOMING" };
  assert.equal(taskSchema.safeParse({ ...base, repeatMode: "DAILY", assignedUserId: "u1" }).success, false, "the server refuses a person-based recurring task");
  assert.equal(taskSchema.safeParse({ ...base, repeatMode: "DAILY", shiftTypeId: "s" }).success, true);
  assert.equal(taskSchema.safeParse({ ...base, repeatMode: "NONE", assignedUserId: "u1" }).success, true, "one-off tasks still go to a person");
});

test("schedules read as plain words", () => {
  const d = new Date("2026-03-05T00:00:00Z");
  const rule = (repeatMode: string, repeatDays: number[] = [], repeatDayOfMonth: number | null = null) => ({ date: d, repeatMode, repeatDays, repeatDayOfMonth });
  assert.equal(describeRepeat(rule("DAILY")), "Every day");
  assert.equal(describeRepeat(rule("WEEKLY", [5, 1, 3])), "Mon, Wed and Fri", "Monday first, no Oxford comma");
  assert.equal(describeRepeat(rule("WEEKLY", [1, 2, 3, 4, 5])), "Weekdays");
  assert.equal(describeRepeat(rule("CUSTOM", [0, 6])), "Weekends");
  assert.equal(describeRepeat(rule("WEEKLY", [0])), "Sun");
  assert.equal(describeRepeat(rule("MONTHLY", [], 22)), "Monthly on the 22nd");
  assert.equal(describeRepeat(rule("MONTHLY", [], 11)), "Monthly on the 11th");
  assert.equal(describeRepeat(rule("MONTHLY")), "Monthly on the 5th", "falls back to the start date");
  assert.equal(describeRepeat(rule("YEARLY")), "Every 5 Mar");
});

console.log(`\n${passed} passed`);
