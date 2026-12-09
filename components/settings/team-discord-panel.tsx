"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Circle, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/tooltip";
import { inputClass } from "@/components/shared/form-field";

export type TeamDiscordRow = { id: string; name: string; channelId: string | null; hasWebhook: boolean };

// One Discord channel per team. Every notification about a team's people,
// tasks and clients goes to that team's channel only; there is no shared
// channel. A saved webhook URL is never sent back to the browser.
export function TeamDiscordPanel({ teams, botAvailable }: { teams: TeamDiscordRow[]; botAvailable: boolean }) {
  const connected = teams.filter((t) => t.channelId || t.hasWebhook).length;
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Each team posts to its own channel: task updates, overdue alerts, check-ins and check-outs, daily digests and
        Listing Health alerts. A team without a channel gets no Discord messages. {connected} of {teams.length} connected.
      </p>
      <ul className="divide-y divide-border/60 rounded-xl border border-border">
        {teams.map((t) => (
          <TeamRow key={t.id} team={t} botAvailable={botAvailable} />
        ))}
      </ul>
      <div className="space-y-1 rounded-xl bg-muted/20 p-3 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">How to get the link</p>
        {botAvailable ? (
          <p>
            In Discord, right-click the team&apos;s channel and pick Copy Link, then paste it here. Posting through the
            bot keeps the Complete buttons. If the channel is private, add the bot to it (channel settings,
            Permissions) or the test will fail.
          </p>
        ) : (
          <p>In Discord: the team&apos;s channel settings, Integrations, Webhooks, New Webhook, Copy Webhook URL.</p>
        )}
        <p>To keep teams from reading each other&apos;s channels, make each channel visible only to that team&apos;s Discord role.</p>
      </div>
    </div>
  );
}

function TeamRow({ team, botAvailable }: { team: TeamDiscordRow; botAvailable: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const connected = !!(team.channelId || team.hasWebhook);

  async function save(discord: string) {
    setBusy(true);
    const res = await fetch(`/api/squads/${team.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ discord }),
    });
    setBusy(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(data.error ?? "Couldn't save");
    toast.success(discord ? `Team ${team.name}'s channel saved. Send a test to check it.` : `Team ${team.name}'s channel removed`);
    setValue("");
    router.refresh();
  }

  async function test() {
    setBusy(true);
    const res = await fetch("/api/settings/discord-test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ squadId: team.id }),
    });
    setBusy(false);
    const data = await res.json().catch(() => ({}));
    if (res.ok) toast.success(`Test sent to Team ${team.name}'s channel`);
    else toast.error(data.error ?? "Test failed");
  }

  return (
    <li className="space-y-3 p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sm">
          {connected ? <CheckCircle2 className="h-4 w-4 text-success" /> : <Circle className="h-4 w-4 text-muted-foreground" />}
          <span className="font-semibold">Team {team.name}</span>
          <span className="text-xs text-muted-foreground">
            {team.channelId ? `Channel ${team.channelId}` : team.hasWebhook ? "Webhook" : "No channel yet"}
          </span>
        </span>
        {connected && (
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={test}>
              <Send className="h-3.5 w-3.5" /> Send test
            </Button>
            <IconTooltip label="Remove channel">
              <button
                type="button"
                disabled={busy}
                aria-label={`Remove Team ${team.name}'s channel`}
                onClick={() => save("")}
                className="rounded-lg p-2 text-muted-foreground hover:bg-danger/10 hover:text-danger disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </IconTooltip>
          </div>
        )}
      </div>
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          save(value.trim());
        }}
      >
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label={`Discord channel for Team ${team.name}`}
          placeholder={botAvailable ? "https://discord.com/channels/…" : "https://discord.com/api/webhooks/…"}
          autoComplete="off"
          className={`${inputClass} flex-1`}
        />
        <Button type="submit" variant="secondary" disabled={busy || !value.trim()} className="h-10">
          {connected ? "Replace" : "Save"}
        </Button>
      </form>
    </li>
  );
}
