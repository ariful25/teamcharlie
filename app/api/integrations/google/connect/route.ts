import { NextResponse } from "next/server";
import { getCurrentUserOrNull, can } from "@/lib/session";
import { GOOGLE_SCOPES, hasOAuthClient, oauthClient } from "@/lib/google-sheets/client";
import { STATE_COOKIE, googleRedirectUri, newState } from "@/lib/google-sheets/connect";

// Starts "Connect Google account" (Settings, Integrations, Google). Admin only.
export async function GET() {
  const user = await getCurrentUserOrNull();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(user, "manageGoogleSheets")) return NextResponse.json({ error: "Only an admin connects Google." }, { status: 403 });

  const redirectUri = googleRedirectUri();
  if (!hasOAuthClient() || !redirectUri) {
    return NextResponse.json({ error: "GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET and NEXTAUTH_URL must be set on the server." }, { status: 500 });
  }

  const { state, cookie } = newState(user.id);
  const url = oauthClient(redirectUri).generateAuthUrl({
    access_type: "offline",
    prompt: "consent", // always returns a refresh token, even on a reconnect
    scope: GOOGLE_SCOPES,
    state,
    include_granted_scopes: true,
  });

  const res = NextResponse.redirect(url);
  res.cookies.set(STATE_COOKIE, cookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/integrations/google",
    maxAge: 600,
  });
  return res;
}
