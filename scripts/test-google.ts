// Tests for lib/google-sheets/connect.ts: run with `npm run test:google`.

import assert from "node:assert/strict";
import { GOOGLE_EXPIRED_MESSAGE, googleErrorMessage, isExpiredGoogleLogin, newState, stateMatches } from "../lib/google-sheets/connect";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

test("the sign-in comes back to the admin who started it", () => {
  const { state, cookie } = newState("admin-1");
  assert.equal(stateMatches(cookie, state, "admin-1"), true);
});

test("another person, a changed state or no cookie is refused", () => {
  const { state, cookie } = newState("admin-1");
  assert.equal(stateMatches(cookie, state, "admin-2"), false);
  assert.equal(stateMatches(cookie, state + "x", "admin-1"), false);
  assert.equal(stateMatches(cookie, state.slice(0, -1) + (state.endsWith("A") ? "B" : "A"), "admin-1"), false);
  assert.equal(stateMatches(undefined, state, "admin-1"), false);
  assert.equal(stateMatches(cookie, null, "admin-1"), false);
  assert.equal(stateMatches("garbage", state, "admin-1"), false);
  const other = newState("admin-1");
  assert.equal(stateMatches(other.cookie, state, "admin-1"), false);
});

test("Google's invalid_grant is read as an expired login, in every shape it arrives", () => {
  assert.equal(isExpiredGoogleLogin(new Error("invalid_grant")), true);
  assert.equal(isExpiredGoogleLogin({ message: "Request failed", response: { data: { error: "invalid_grant" } } }), true);
  assert.equal(isExpiredGoogleLogin(new Error("The caller does not have permission")), false);
  assert.equal(isExpiredGoogleLogin(null), false);
});

test("people see what to do, not Google's code", () => {
  assert.equal(googleErrorMessage(new Error("invalid_grant"), "x"), GOOGLE_EXPIRED_MESSAGE);
  assert.match(GOOGLE_EXPIRED_MESSAGE, /Settings, Integrations, Google/);
  assert.equal(googleErrorMessage(new Error("Quota exceeded"), "x"), "Quota exceeded");
  assert.equal(googleErrorMessage({}, "Sync failed"), "Sync failed");
  assert.doesNotMatch(GOOGLE_EXPIRED_MESSAGE, /[\u2013\u2014]/);
});

console.log(`\n${passed} passed`);
