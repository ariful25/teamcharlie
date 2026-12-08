// Who may do what (lib/permissions/catalog.ts): npm run test:permissions
import assert from "node:assert/strict";
import { ACTION_KEYS, allowed, applyGrid, effective, parseGrants, resolveAll, type Action, type Role } from "../lib/permissions/catalog";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

// The rules as they were hard-coded before Settings, Permissions existed.
// A company that never touches the page must get exactly these.
const BEFORE: Record<Action, Role[]> = {
  manageShiftSchedule: ["ADMIN", "TEAM_LEAD"],
  manageChecklists: ["ADMIN", "TEAM_LEAD"],
  manageClients: ["ADMIN"],
  editAttendance: ["ADMIN", "HR", "TEAM_LEAD"],
  manageProperties: ["ADMIN", "TEAM_LEAD"],
  manageKnowledgeBase: ["ADMIN", "TEAM_LEAD"],
  manageNotificationSettings: ["ADMIN"],
  viewAllAttendance: ["ADMIN", "HR", "TEAM_LEAD"],
  assignTasks: ["ADMIN", "TEAM_LEAD"],
  manageUsers: ["ADMIN", "HR"],
  addPeople: ["ADMIN", "HR", "TEAM_LEAD"],
  manageSquads: ["ADMIN"],
  manageIntegrations: ["ADMIN"],
  manageClientFiles: ["ADMIN", "TEAM_LEAD"],
  manageGoogleSheets: ["ADMIN"],
  pinNotices: ["ADMIN", "HR", "TEAM_LEAD"],
  managePayroll: ["ADMIN", "HR"],
  // Anyone could set up a repeating task before it became a box.
  manageRecurringTasks: ["ADMIN", "HR", "TEAM_LEAD", "EMPLOYEE"],
};
const ROLES: Role[] = ["ADMIN", "HR", "TEAM_LEAD", "EMPLOYEE"];

test("with nothing saved, every role has exactly what it had before", () => {
  assert.deepEqual([...ACTION_KEYS].sort(), Object.keys(BEFORE).sort(), "every old permission is in the catalog");
  for (const a of ACTION_KEYS) for (const r of ROLES) assert.equal(allowed(r, a, {}), BEFORE[a].includes(r), `${r} ${a}`);
});

test("admins can always do everything, whatever is stored", () => {
  for (const a of ACTION_KEYS) assert.equal(allowed("ADMIN", a, { [a]: [] }), true);
});

test("a stored grant never goes beyond what the action may be given", () => {
  // Someone edits the JSON by hand: employees on payroll, leads on secrets.
  const tampered = { managePayroll: ["EMPLOYEE", "TEAM_LEAD", "HR"], manageNotificationSettings: ["HR"] } as never;
  assert.equal(allowed("EMPLOYEE", "managePayroll", tampered), false);
  assert.equal(allowed("TEAM_LEAD", "managePayroll", tampered), false);
  assert.equal(allowed("HR", "managePayroll", tampered), true);
  assert.equal(allowed("HR", "manageNotificationSettings", tampered), false);
  const parsed = parseGrants({ managePayroll: ["EMPLOYEE", "HR"], nonsense: ["HR"], manageClients: "TEAM_LEAD" });
  assert.deepEqual(parsed, { managePayroll: ["HR"] }, "unknown actions, roles and shapes are dropped");
});

test("ticking a box: team leads add clients, stored as a change from the default", () => {
  const r = applyGrid({}, { manageClients: ["TEAM_LEAD"] });
  assert.ok(!("error" in r));
  assert.deepEqual(r.grants, { manageClients: ["TEAM_LEAD"] });
  assert.deepEqual(r.changes, [{ action: "manageClients", role: "TEAM_LEAD", allowed: true }]);
  assert.equal(resolveAll("TEAM_LEAD", r.grants).manageClients, true);
  assert.equal(resolveAll("EMPLOYEE", r.grants).manageClients, false);
});

test("unticking HR's attendance approval is stored and logged", () => {
  const r = applyGrid({}, { editAttendance: ["TEAM_LEAD"] });
  assert.ok(!("error" in r));
  assert.deepEqual(r.changes, [{ action: "editAttendance", role: "HR", allowed: false }]);
  assert.equal(allowed("HR", "editAttendance", r.grants), false);
});

test("going back to the defaults stores nothing", () => {
  const r = applyGrid({ manageClients: ["TEAM_LEAD"] }, effective({}));
  assert.ok(!("error" in r));
  assert.deepEqual(r.grants, {});
  assert.deepEqual(r.changes, [{ action: "manageClients", role: "TEAM_LEAD", allowed: false }]);
});

test("refuses boxes that can't be ticked, unknown actions and unknown roles", () => {
  assert.match((applyGrid({}, { managePayroll: ["EMPLOYEE"] }) as { error: string }).error, /can't be given to Employee/);
  assert.match((applyGrid({}, { manageSquads: ["HR"] }) as { error: string }).error, /can't be given to HR/);
  assert.ok("error" in applyGrid({}, { deleteCompany: ["HR"] }));
  assert.ok("error" in applyGrid({}, { manageClients: ["ADMIN"] }), "admin isn't a box");
  assert.ok("error" in applyGrid({}, { manageClients: ["OWNER"] }));
});

test("actions not sent keep what was saved", () => {
  const r = applyGrid({ manageClients: ["TEAM_LEAD"] }, { pinNotices: ["HR", "TEAM_LEAD", "EMPLOYEE"] });
  assert.ok(!("error" in r));
  assert.deepEqual(r.grants, { manageClients: ["TEAM_LEAD"], pinNotices: ["HR", "TEAM_LEAD", "EMPLOYEE"] });
  assert.equal(r.changes.length, 1);
});

console.log(`\n${passed} passed`);
