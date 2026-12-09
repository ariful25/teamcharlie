import { NextRequest, NextResponse } from "next/server";
import { google } from "googleapis";
import { getCurrentUserOrNull, can } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { encryptSecret } from "@/lib/crypto";
import { oauthClient } from "@/lib/google-sheets/client";
import { STATE_COOKIE, googleRedirectUri, stateMatches } from "@/lib/google-sheets/connect";

// Google sends the admin back here after "Connect Google account".
export async function GET(req: NextRequest) {
  const back = (result: string) => {
    const base = process.env.NEXTAUTH_URL?.replace(/\/+$/, "") ?? req.nextUrl.origin;
    const res = NextResponse.redirect(`${base}/settings?section=google&google=${encodeURIComponent(result)}`);
    res.cookies.set(STATE_COOKIE, "", { path: "/api/integrations/google", maxAge: 0 });
    return res;
  };

  const user = await getCurrentUserOrNull();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));
  if (!can(user, "manageGoogleSheets")) return back("forbidden");

  const params = req.nextUrl.searchParams;
  if (!stateMatches(req.cookies.get(STATE_COOKIE)?.value, params.get("state"), user.id)) return back("state");
  const error = params.get("error");
  if (error) return back(error === "access_denied" ? "access_denied" : "failed");
  const code = params.get("code");
  const redirectUri = googleRedirectUri();
  if (!code || !redirectUri) return back("failed");

  try {
    const auth = oauthClient(redirectUri);
    const { tokens } = await auth.getToken(code);
    if (!tokens.refresh_token) return back("no_refresh_token");
    auth.setCredentials(tokens);
    const about = await google.drive({ version: "v3", auth }).about.get({ fields: "user(emailAddress)" });
    const email = about.data.user?.emailAddress ?? null;
    const now = new Date();
    const data = {
      googleRefreshTokenEnc: encryptSecret(tokens.refresh_token),
      googleAccountEmail: email,
      googleConnectedAt: now,
      googleCheckedAt: now,
      googleError: null,
    };
    await prisma.teamSettings.upsert({ where: { teamId: user.teamId }, update: data, create: { teamId: user.teamId, ...data } });
    return back("connected");
  } catch (err: any) {
    const text = String(err?.message ?? "");
    return back(/redirect_uri_mismatch/i.test(text) ? "redirect_uri_mismatch" : "failed");
  }
}
