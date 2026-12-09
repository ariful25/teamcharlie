"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AlertCircle, CheckCircle2, Circle, Copy, RefreshCw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/tooltip";

export type GoogleAccountState = {
  source: "company" | "server" | "service-account" | "none";
  email: string | null;
  connectedAt: string | null;
  checkedAt: string | null;
  error: string | null;
  oauthReady: boolean;
  redirectUri: string | null;
  failedSheets: { id: string; name: string }[];
};

const RESULT_TEXT: Record<string, string> = {
  access_denied: "Google sign-in was cancelled.",
  no_refresh_token: "Google didn't give a lasting login. Remove Charlie HQ at myaccount.google.com/permissions, then connect again.",
  state: "That sign-in link expired. Press Connect again.",
  redirect_uri_mismatch: "Google doesn't know this site's address yet. Add the redirect address below to the OAuth client in Google Cloud.",
  forbidden: "Only an admin can connect Google.",
  failed: "Google sign-in failed. Try again.",
};

function when(iso: string | null) {
  return iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "·";
}

// The company's Google account, used for every client's Knowledge Base
// sheet. The login itself never reaches the browser: only its status.
export function GoogleAccountPanel({ state }: { state: GoogleAccountState }) {
  const router = useRouter();
  const params = useSearchParams();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const result = params.get("google");
    if (!result) return;
    if (result === "connected") toast.success("Google account connected");
    else toast.error(RESULT_TEXT[result] ?? RESULT_TEXT.failed);
    router.replace("/settings?section=google", { scroll: false });
  }, [params, router]);

  const expired = !!state.error;
  const connected = state.source !== "none" && !expired;

  async function check() {
    setBusy(true);
    const res = await fetch("/api/integrations/google", { method: "POST" });
    setBusy(false);
    const data = await res.json().catch(() => ({}));
    if (res.ok) toast.success(data.email ? `Google is working (${data.email})` : "Google is working");
    else toast.error(data.error ?? "Google check failed");
    router.refresh();
  }

  async function disconnect() {
    if (!confirm("Disconnect this Google account? Client sheets stop syncing until an account is connected again. The sheets themselves stay in Google Drive.")) return;
    setBusy(true);
    const res = await fetch("/api/integrations/google", { method: "DELETE" });
    setBusy(false);
    if (res.ok) toast.success("Google account disconnected");
    else toast.error("Couldn't disconnect");
    router.refresh();
  }

  const statusLine = expired
    ? "Login expired"
    : state.source === "company"
      ? `Connected as ${state.email ?? "your Google account"}`
      : state.source === "server"
        ? "Using the server's Google login"
        : state.source === "service-account"
          ? "Using a Google service account"
          : "Not connected";

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        One Google account creates and updates every client&apos;s Knowledge Base sheet. Sheets are made in this
        account&apos;s Google Drive and shared with your team.
      </p>

      <div className="space-y-3 rounded-xl border border-border p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-sm">
            {expired ? (
              <AlertCircle className="h-4 w-4 text-danger" />
            ) : connected ? (
              <CheckCircle2 className="h-4 w-4 text-success" />
            ) : (
              <Circle className="h-4 w-4 text-muted-foreground" />
            )}
            <span className="font-semibold">{statusLine}</span>
          </span>
          <div className="flex items-center gap-2">
            {state.source !== "none" && (
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={check}>
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} /> Check now
              </Button>
            )}
            {state.oauthReady ? (
              <a href="/api/integrations/google/connect" className={buttonVariants({ size: "sm" })}>
                {state.source === "company" || expired ? "Reconnect" : "Connect Google account"}
              </a>
            ) : null}
          </div>
        </div>
        {expired && <p className="rounded-lg bg-danger/10 p-3 text-xs text-danger">{state.error}</p>}
        <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
          {state.source === "company" && (
            <div>
              <dt className="text-muted-foreground">Connected</dt>
              <dd>{when(state.connectedAt)}</dd>
            </div>
          )}
          <div>
            <dt className="text-muted-foreground">Last checked</dt>
            <dd>{when(state.checkedAt)}</dd>
          </div>
          {state.source === "company" && (
            <div>
              <dt className="text-muted-foreground">Account</dt>
              <dd className="flex items-center gap-2">
                <span className="truncate">{state.email ?? "·"}</span>
                <button type="button" onClick={disconnect} disabled={busy} className="text-danger hover:underline disabled:opacity-50">
                  Disconnect
                </button>
              </dd>
            </div>
          )}
        </dl>
      </div>

      {state.failedSheets.length > 0 && (
        <div className="space-y-2 rounded-xl border border-warning/40 bg-warning/5 p-3 text-xs">
          <p className="font-medium text-foreground">
            {state.failedSheets.length} client {state.failedSheets.length === 1 ? "sheet has" : "sheets have"} an error
          </p>
          <p className="text-muted-foreground">Once Google works again, open each client and press Retry on its Knowledge Base card.</p>
          <ul className="flex flex-wrap gap-2">
            {state.failedSheets.map((c) => (
              <li key={c.id}>
                <a href={`/clients/${c.id}`} className="rounded-lg border border-border px-2 py-1 hover:border-primary/50 hover:text-primary">
                  {c.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-2 rounded-xl bg-muted/20 p-3 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">One-time setup in Google Cloud</p>
        {!state.oauthReady && (
          <p className="text-warning">
            The server has no Google OAuth client yet. Set <code>GOOGLE_OAUTH_CLIENT_ID</code> and{" "}
            <code>GOOGLE_OAUTH_CLIENT_SECRET</code> in Vercel, then redeploy.
          </p>
        )}
        <p>1. APIs and Services, Credentials: the OAuth client must be the type &quot;Web application&quot;.</p>
        <p>2. Add this address under Authorized redirect URIs:</p>
        {state.redirectUri ? (
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-background/60 px-2 py-1">{state.redirectUri}</code>
            <IconTooltip label="Copy address">
              <button
                type="button"
                aria-label="Copy redirect address"
                onClick={() => navigator.clipboard.writeText(state.redirectUri!).then(() => toast.success("Copied"))}
                className="rounded-lg p-2 hover:bg-muted/40 hover:text-foreground"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </IconTooltip>
          </div>
        ) : (
          <p className="text-warning">NEXTAUTH_URL isn&apos;t set on the server, so the address is unknown.</p>
        )}
        <p>
          3. OAuth consent screen: set Publishing status to &quot;In production&quot;. While it says &quot;Testing&quot;,
          Google ends the login after 7 days and every sheet stops syncing.
        </p>
      </div>
    </div>
  );
}
