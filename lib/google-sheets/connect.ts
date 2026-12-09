import { createHash, randomBytes, timingSafeEqual } from "crypto";

// Settings, Integrations, Google: an admin signs in with Google and the
// company's refresh token is saved encrypted (see client.ts). The redirect
// URI must be listed on the "Web application" OAuth client in Google Cloud.

export const STATE_COOKIE = "google_oauth_state";

export function googleRedirectUri(): string | null {
  const base = process.env.NEXTAUTH_URL?.replace(/\/+$/, "");
  return base ? `${base}/api/integrations/google/callback` : null;
}

/** A one-time value tied to the admin who started, checked on the way back. */
export function newState(userId: string) {
  const nonce = randomBytes(24).toString("base64url");
  return { state: nonce, cookie: `${nonce}.${hashUser(userId)}` };
}

function hashUser(userId: string) {
  return createHash("sha256").update(userId).digest("base64url").slice(0, 22);
}

/** Pure: does the state Google sent back match the cookie for this user? */
export function stateMatches(cookie: string | undefined, returned: string | null, userId: string): boolean {
  if (!cookie || !returned) return false;
  const [nonce, user] = cookie.split(".");
  if (!nonce || !user || user !== hashUser(userId)) return false;
  const a = Buffer.from(nonce);
  const b = Buffer.from(returned);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const GOOGLE_EXPIRED_MESSAGE =
  "The Google account login has expired or was removed. An admin can reconnect it in Settings, Integrations, Google.";

/** Google answers "invalid_grant" when a saved login was revoked or expired. */
export function isExpiredGoogleLogin(err: unknown): boolean {
  const e = err as any;
  const text = [e?.message, e?.response?.data?.error, e?.code].filter(Boolean).join(" ");
  return /invalid_grant/i.test(text);
}

/** A message people can act on, for any Google failure. */
export function googleErrorMessage(err: unknown, fallback: string): string {
  if (isExpiredGoogleLogin(err)) return GOOGLE_EXPIRED_MESSAGE;
  return (err as any)?.message ?? fallback;
}
