import { AsyncLocalStorage } from "node:async_hooks";
import { google } from "googleapis";
import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";
import { GOOGLE_EXPIRED_MESSAGE, isExpiredGoogleLogin } from "./connect";

export { GOOGLE_EXPIRED_MESSAGE, isExpiredGoogleLogin, googleErrorMessage } from "./connect";

// Server-only. Every function here (and everything in the rest of
// lib/google-sheets/) must only ever be called from API routes/server
// components — never imported into a "use client" file. Credentials never
// leave the server; nothing in components/ ever sees them.
//
// Whose Google account is used, in order:
//
// 1. The company's own account, connected by an admin in Settings,
//    Integrations, Google (TeamSettings.googleRefreshTokenEnc, encrypted).
//    Uses GOOGLE_OAUTH_CLIENT_ID/SECRET, which must be a "Web application"
//    OAuth client with <site>/api/integrations/google/callback as a
//    redirect URI.
// 2. The server's GOOGLE_OAUTH_REFRESH_TOKEN (scripts/google-oauth-setup.ts).
//    A real Google account has normal Drive storage quota, so files it
//    creates just count against it — no Shared Drive needed.
// 3. A service account (GOOGLE_SERVICE_ACCOUNT_EMAIL/PRIVATE_KEY). Only works
//    if GOOGLE_DRIVE_CLIENTS_FOLDER_ID is a folder inside a real Shared Drive
//    with the service account added as a member — a bare service account has
//    0 bytes of storage quota, so creating a file anywhere else fails with
//    "storageQuotaExceeded" (confirmed by testing).
//
// Every exported entry point in lib/google-sheets runs inside
// withGoogleForTeam(), so the right company's account is used even when two
// companies sync at the same moment on one server.

export const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/spreadsheets", "https://www.googleapis.com/auth/drive"];

type Auth = InstanceType<typeof google.auth.JWT> | InstanceType<typeof google.auth.OAuth2>;
type Store = { teamId: string; auth: Auth | null; serviceAccount: boolean };
const current = new AsyncLocalStorage<Store>();

export function hasOAuthClient(): boolean {
  return Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET);
}

export function hasOAuthCredentials(): boolean {
  return hasOAuthClient() && Boolean(process.env.GOOGLE_OAUTH_REFRESH_TOKEN);
}

export function hasServiceAccountCredentials(): boolean {
  return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY);
}

export class GoogleSheetsNotConfiguredError extends Error {
  constructor() {
    super("Google Sheets integration is not configured (no OAuth2 or service account credentials found).");
    this.name = "GoogleSheetsNotConfiguredError";
  }
}

export function oauthClient(redirectUri?: string) {
  return new google.auth.OAuth2(process.env.GOOGLE_OAUTH_CLIENT_ID, process.env.GOOGLE_OAUTH_CLIENT_SECRET, redirectUri);
}

export type GoogleSource = "company" | "server" | "service-account" | "none";

/** Which login a company's sheets use, without touching Google. */
export async function googleSourceFor(teamId: string): Promise<{ source: GoogleSource; refreshToken: string | null }> {
  const settings = await prisma.teamSettings.findUnique({ where: { teamId }, select: { googleRefreshTokenEnc: true } });
  const saved = settings?.googleRefreshTokenEnc ? decryptSecret(settings.googleRefreshTokenEnc) : null;
  if (saved && hasOAuthClient()) return { source: "company", refreshToken: saved };
  if (hasOAuthCredentials()) return { source: "server", refreshToken: process.env.GOOGLE_OAUTH_REFRESH_TOKEN! };
  if (hasServiceAccountCredentials()) return { source: "service-account", refreshToken: null };
  return { source: "none", refreshToken: null };
}

async function authForTeam(teamId: string): Promise<Store> {
  const { source, refreshToken } = await googleSourceFor(teamId);
  if (refreshToken) {
    const auth = oauthClient();
    auth.setCredentials({ refresh_token: refreshToken });
    return { teamId, auth, serviceAccount: false };
  }
  if (source === "service-account") {
    const auth = new google.auth.JWT({
      email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      // .env values commonly store the PEM key with literal "\n" sequences
      // instead of real newlines — this restores them.
      key: process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, "\n"),
      scopes: GOOGLE_SCOPES,
    });
    return { teamId, auth, serviceAccount: true };
  }
  return { teamId, auth: null, serviceAccount: false };
}

/** Records what Google said, so Settings can show Connected or Expired. */
export async function recordGoogleCheck(teamId: string, error: string | null) {
  await prisma.teamSettings.upsert({
    where: { teamId },
    update: { googleCheckedAt: new Date(), googleError: error },
    create: { teamId, googleCheckedAt: new Date(), googleError: error },
  });
}

/**
 * Runs fn with this company's Google account. Nested calls reuse the outer
 * one. An expired login is recorded for Settings and rethrown with a message
 * people can act on (instead of Google's bare "invalid_grant").
 */
export async function withGoogleForTeam<T>(teamId: string, fn: () => Promise<T>): Promise<T> {
  const outer = current.getStore();
  if (outer && outer.teamId === teamId) return fn();
  const store = await authForTeam(teamId);
  try {
    return await current.run(store, fn);
  } catch (err) {
    if (isExpiredGoogleLogin(err)) {
      await recordGoogleCheck(teamId, GOOGLE_EXPIRED_MESSAGE).catch(() => {});
      throw new Error(GOOGLE_EXPIRED_MESSAGE);
    }
    throw err;
  }
}

export async function withGoogleForClient<T>(clientId: string, fn: () => Promise<T>): Promise<T> {
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { teamId: true } });
  if (!client) throw new Error("Client not found.");
  return withGoogleForTeam(client.teamId, fn);
}

function getAuth(): Auth {
  const store = current.getStore();
  if (!store) throw new Error("Google Sheets was called outside withGoogleForTeam().");
  if (!store.auth) throw new GoogleSheetsNotConfiguredError();
  return store.auth;
}

export function isGoogleSheetsConfigured(): boolean {
  return Boolean(current.getStore()?.auth);
}

// True when running as a bare service account — used by spreadsheet.ts to
// decide whether the Shared Drive requirement/error message applies.
export function isUsingServiceAccount(): boolean {
  return Boolean(current.getStore()?.serviceAccount);
}

export function getSheetsClient() {
  return google.sheets({ version: "v4", auth: getAuth() });
}

export function getDriveClient() {
  return google.drive({ version: "v3", auth: getAuth() });
}

/** Asks Google whether a company's login works. Never throws. */
export async function checkGoogleLogin(teamId: string): Promise<{ ok: true; email: string | null; source: GoogleSource } | { ok: false; error: string; source: GoogleSource }> {
  const { source } = await googleSourceFor(teamId);
  if (source === "none") return { ok: false, error: "No Google account is connected.", source };
  try {
    const email = await withGoogleForTeam(teamId, async () => {
      const about = await getDriveClient().about.get({ fields: "user(emailAddress)" });
      return about.data.user?.emailAddress ?? null;
    });
    await recordGoogleCheck(teamId, null);
    return { ok: true, email, source };
  } catch (err: any) {
    const error = err?.message ?? "Google did not answer.";
    await recordGoogleCheck(teamId, error).catch(() => {});
    return { ok: false, error, source };
  }
}
