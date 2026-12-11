"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertCircle, CheckCircle2, Link2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { Field, inputClass } from "@/components/shared/form-field";

type Provider = "GUESTY" | "HOSTAWAY" | "HOSPITABLE";

export type PmsRow = {
  provider: Provider;
  label: string;
  connected: boolean;
  status: string | null;
  lastError: string | null;
  lastSyncedAt: string | null;
  summary: Summary | null;
};

type Summary = {
  listings?: { linked: number; created: number; filled: number; noAirbnb: number };
  reservations?: { created: number; updated: number; otherChannels: Record<string, number>; skipped: number };
  reviews?: { added: number; alreadyHad: number; needsPerson: number; otherChannels: number };
};

const FIELDS: Record<Provider, { name: string; label: string; secret?: boolean; placeholder?: string }[]> = {
  GUESTY: [
    { name: "clientId", label: "Client ID" },
    { name: "clientSecret", label: "Client secret", secret: true },
  ],
  HOSTAWAY: [
    { name: "accountId", label: "Account ID", placeholder: "e.g. 61890" },
    { name: "apiKey", label: "API key", secret: true },
  ],
  HOSPITABLE: [{ name: "token", label: "Personal access token", secret: true }],
};

const WHERE: Record<Provider, string> = {
  GUESTY: "In Guesty: Integrations, then API and webhooks, then create a new secret token for the Open API. Copy the client ID and secret. Guesty allows 5 logins a day per key, so Charlie HQ keeps the login and reuses it.",
  HOSTAWAY: "In Hostaway: Settings, Hostaway API, Create. Copy the account ID and the API key (shown once).",
  HOSPITABLE: "In Hospitable: Apps, API access, Access tokens, New token. Give it Read access only. Needs a paid Hospitable plan; the token lasts one year.",
};

function when(iso: string | null) {
  return iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "never";
}

const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** "8 listings linked · 3 stays added · 2 reviews added", only the parts with numbers. */
export function summaryLine(s: Summary | null): string | null {
  if (!s) return null;
  const parts = [
    s.listings && s.listings.linked + s.listings.created ? `${n(s.listings.linked + s.listings.created, "listing")} linked` : null,
    s.listings?.filled ? `${s.listings.filled} filled in` : null,
    s.reservations?.created ? `${n(s.reservations.created, "stay")} added` : null,
    s.reservations?.updated ? `${s.reservations.updated} updated` : null,
    s.reviews?.added ? `${n(s.reviews.added, "review")} added` : null,
    s.reviews?.needsPerson ? `${s.reviews.needsPerson} in the Review inbox` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Nothing new";
}

function notes(s: Summary | null): string[] {
  if (!s) return [];
  const out: string[] = [];
  const other = Object.values(s.reservations?.otherChannels ?? {}).reduce((a, b) => a + b, 0) + (s.reviews?.otherChannels ?? 0);
  if (other) out.push(`${n(other, "Booking.com, Vrbo or direct item")} skipped: only Airbnb is used for now.`);
  if (s.listings?.noAirbnb) out.push(`${s.listings.noAirbnb === 1 ? "1 listing has" : `${s.listings.noAirbnb} listings have`} no Airbnb listing, so ${s.listings.noAirbnb === 1 ? "it wasn't" : "they weren't"} added.`);
  return out;
}

function ConnectDialog({ clientId, rows, reconnect }: { clientId: string; rows: PmsRow[]; reconnect?: Provider }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState<Provider>(reconnect ?? rows.find((r) => !r.connected)?.provider ?? "HOSTAWAY");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const body = Object.fromEntries(FIELDS[provider].map((f) => [f.name, String(form.get(f.name) ?? "").trim()]));
    setBusy(true);
    const res = await fetch(`/api/clients/${clientId}/pms/${provider}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy(false);
      return toast.error(data.error ?? "Couldn't connect");
    }
    toast.success(`Connected. ${n(data.listings, "listing")} found, ${data.onAirbnb} on Airbnb. Syncing now.`);
    setOpen(false);
    // First sync right away; it can take up to a minute.
    const sync = await fetch(`/api/clients/${clientId}/pms/${provider}/sync`, { method: "POST" });
    const result = await sync.json().catch(() => ({}));
    setBusy(false);
    if (sync.ok) toast.success(summaryLine(result) ?? "Synced");
    else toast.error(result.error ?? "The first sync failed. Press Sync now to try again.");
    router.refresh();
  }

  const label = rows.find((r) => r.provider === provider)?.label ?? provider;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {reconnect ? (
          <Button variant="ghost" size="sm">
            Replace key
          </Button>
        ) : (
          <Button variant="outline" size="sm">
            <Link2 className="h-3.5 w-3.5" /> Connect PMS
          </Button>
        )}
      </DialogTrigger>
      <DialogContent title={reconnect ? `Replace the ${label} key` : "Connect the client's PMS"} className="max-w-md">
        <form onSubmit={submit} className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Read only. Charlie HQ reads listings, Airbnb reservations and Airbnb reviews once a day, and never changes anything
            in the PMS or messages guests. The key is stored encrypted and never shown again.
          </p>
          {!reconnect && (
            <Field label="PMS">
              <Select value={provider} onValueChange={(v) => setProvider(v as Provider)} options={rows.map((r) => ({ value: r.provider, label: r.label }))} />
            </Field>
          )}
          {FIELDS[provider].map((f) => (
            <Field key={`${provider}-${f.name}`} label={f.label}>
              <input name={f.name} type={f.secret ? "password" : "text"} autoComplete="off" required placeholder={f.placeholder} className={inputClass} />
            </Field>
          ))}
          <p className="rounded-lg bg-muted/20 p-3 text-xs text-muted-foreground">{WHERE[provider]}</p>
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Checking the key..." : "Check and connect"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ConnectedRow({ clientId, row, rows, canManage }: { clientId: string; row: PmsRow; rows: PmsRow[]; canManage: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const failed = row.status === "ERROR" && !!row.lastError;

  async function sync() {
    setBusy(true);
    const res = await fetch(`/api/clients/${clientId}/pms/${row.provider}/sync`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) toast.success(summaryLine(data) ?? "Synced");
    else toast.error(data.error ?? "Sync failed");
    router.refresh();
  }

  async function disconnect() {
    if (!confirm(`Disconnect ${row.label}? Charlie HQ stops reading it and forgets the key. Listings, stays and reviews already synced stay.`)) return;
    setBusy(true);
    const res = await fetch(`/api/clients/${clientId}/pms/${row.provider}`, { method: "DELETE" });
    setBusy(false);
    if (res.ok) toast.success(`${row.label} disconnected`);
    else toast.error("Couldn't disconnect");
    router.refresh();
  }

  return (
    <div className="space-y-2 border-t border-border/60 px-5 py-3 text-sm first:border-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2">
          {failed ? <AlertCircle className="h-4 w-4 text-danger" /> : <CheckCircle2 className="h-4 w-4 text-success" />}
          <span className="font-medium">{row.label}</span>
          <span className="text-xs text-muted-foreground">Synced {when(row.lastSyncedAt)}</span>
        </span>
        {canManage && (
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" disabled={busy} onClick={sync}>
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} /> Sync now
            </Button>
            <ConnectDialog clientId={clientId} rows={rows} reconnect={row.provider} />
            <Button variant="ghost" size="sm" disabled={busy} onClick={disconnect} className="text-danger">
              Disconnect
            </Button>
          </div>
        )}
      </div>
      {failed ? (
        <p className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">{row.lastError}</p>
      ) : (
        <p className="text-xs text-muted-foreground">{summaryLine(row.summary) ?? "Not synced yet"}</p>
      )}
      {notes(row.summary).map((n) => (
        <p key={n} className="text-xs text-muted-foreground">
          {n}
        </p>
      ))}
    </div>
  );
}

// The client's own PMS (Guesty, Hostaway or Hospitable), read once a day.
export function ClientPmsPanel({ clientId, rows, canManage }: { clientId: string; rows: PmsRow[]; canManage: boolean }) {
  const connected = rows.filter((r) => r.connected);
  return (
    <div className="border-b border-border/60">
      {connected.map((row) => (
        <ConnectedRow key={row.provider} clientId={clientId} row={row} rows={rows} canManage={canManage} />
      ))}
      {connected.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <p className="text-xs text-muted-foreground">Connect the client&apos;s Guesty, Hostaway or Hospitable to bring in listings, Airbnb stays and reviews.</p>
          {canManage && <ConnectDialog clientId={clientId} rows={rows} />}
        </div>
      )}
    </div>
  );
}
