import { NextResponse } from "next/server";
import { getCurrentUserOrNull, can } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { checkGoogleLogin } from "@/lib/google-sheets/client";

async function admin() {
  const user = await getCurrentUserOrNull();
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!can(user, "manageGoogleSheets")) return { error: NextResponse.json({ error: "Only an admin manages Google." }, { status: 403 }) };
  return { user };
}

// Check now: asks Google whether the company's login still works.
export async function POST() {
  const { user, error } = await admin();
  if (error) return error;
  const result = await checkGoogleLogin(user.teamId);
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}

// Disconnect: forgets the company's own Google login (the token is deleted).
export async function DELETE() {
  const { user, error } = await admin();
  if (error) return error;
  await prisma.teamSettings.updateMany({
    where: { teamId: user.teamId },
    data: { googleRefreshTokenEnc: null, googleAccountEmail: null, googleConnectedAt: null, googleCheckedAt: null, googleError: null },
  });
  return NextResponse.json({ ok: true });
}
