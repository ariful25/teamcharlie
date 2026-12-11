"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, AlertCircle, Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge, Tone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { Field, inputClass } from "@/components/shared/form-field";
import { PRODUCT_NAME } from "@/lib/brand";
import { ClientPmsPanel, type PmsRow } from "./client-pms-panel";

type Status = "NOT_CONNECTED" | "NEEDS_AUTHORIZATION" | "CONNECTED" | "ERROR";

type IntegrationRow = {
  provider: string;
  label: string;
  hasConnector: boolean;
  record: {
    id: string;
    status: Status;
    note: string | null;
    connectedAt: string | null;
    lastCheckedAt: string | null;
    lastError: string | null;
  } | null;
  pms?: { connected: boolean; lastSyncedAt: string | null; summary: unknown } | null;
};

const STATUS_META: Record<Status, { label: string; tone: Tone }> = {
  CONNECTED: { label: "Set up", tone: "success" },
  NEEDS_AUTHORIZATION: { label: "Needs sign-in", tone: "warning" },
  ERROR: { label: "Error", tone: "danger" },
  NOT_CONNECTED: { label: "Not used", tone: "neutral" },
};

const STATUS_OPTIONS = (["CONNECTED", "NEEDS_AUTHORIZATION", "ERROR", "NOT_CONNECTED"] as Status[]).map((value) => ({
  value,
  label: STATUS_META[value].label,
}));

function inUse(row: IntegrationRow) {
  return !!row.record && row.record.status !== "NOT_CONNECTED";
}

// Adds a tool (pick one) or edits one (fixed). "Not used" takes it off the card.
function ToolDialog({ clientId, rows, row }: { clientId: string; rows: IntegrationRow[]; row?: IntegrationRow }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState(row?.provider ?? rows[0]?.provider ?? "");
  const [status, setStatus] = useState<Status>(row?.record?.status ?? "CONNECTED");
  const [submitting, setSubmitting] = useState(false);
  const current = rows.find((r) => r.provider === provider) ?? row;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current) return;
    setSubmitting(true);
    const note = String(new FormData(event.currentTarget).get("note") ?? "").trim() || null;
    const res = await fetch(`/api/clients/${clientId}/integrations/${current.provider}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, note }),
    });
    setSubmitting(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(data.error ?? "Couldn't save");
    toast.success(status === "NOT_CONNECTED" ? `${current.label} removed` : `${current.label} saved`);
    setOpen(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {row ? (
          <Button variant="ghost" size="sm" aria-label={`Edit ${row.label}`}>
            Edit
          </Button>
        ) : (
          <Button variant="outline" size="sm">
            <Plus className="h-3.5 w-3.5" /> Add tool
          </Button>
        )}
      </DialogTrigger>
      <DialogContent title={row ? row.label : "Add a tool"} className="max-w-md">
        <form onSubmit={handleSubmit} className="space-y-3">
          <p className="text-xs text-muted-foreground">
            This records how the client is set up. It doesn&apos;t give {PRODUCT_NAME} access to the tool.
          </p>
          {!row && (
            <Field label="Tool">
              <Select value={provider} onValueChange={setProvider} options={rows.map((r) => ({ value: r.provider, label: r.label }))} />
            </Field>
          )}
          <Field label="Status">
            <Select value={status} onValueChange={(v) => setStatus(v as Status)} options={row ? STATUS_OPTIONS : STATUS_OPTIONS.filter((o) => o.value !== "NOT_CONNECTED")} />
          </Field>
          <Field label="Note (optional)">
            <input
              key={current?.provider}
              name="note"
              defaultValue={current?.record?.note ?? ""}
              className={inputClass}
              placeholder="Account email or workspace name"
            />
          </Field>
          <Button type="submit" disabled={submitting || !current} className="w-full">
            {submitting ? "Saving..." : "Save"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// The client's outside tools. Only the ones in use are listed; the
// company-wide view is Settings, Integrations, Client tools.
export function ClientIntegrationsPanel({
  clientId,
  integrations,
  canManage,
}: {
  clientId: string;
  integrations: IntegrationRow[];
  canManage: boolean;
}) {
  // A real PMS connection shows in its own panel, not as a manual record.
  const used = integrations.filter((r) => inUse(r) && !r.pms?.connected);
  const unused = integrations.filter((r) => !inUse(r) && !r.pms);
  const pmsRows: PmsRow[] = integrations
    .filter((r) => r.pms)
    .map((r) => ({
      provider: r.provider as PmsRow["provider"],
      label: r.label,
      connected: !!r.pms?.connected,
      status: r.record?.status ?? null,
      lastError: r.record?.lastError ?? null,
      lastSyncedAt: r.pms?.lastSyncedAt ?? null,
      summary: (r.pms?.summary as PmsRow["summary"]) ?? null,
    }));
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <CardTitle>Tools</CardTitle>
        {canManage && unused.length > 0 && <ToolDialog clientId={clientId} rows={unused} />}
      </CardHeader>
      <CardContent className="p-0">
        {pmsRows.length > 0 && <ClientPmsPanel clientId={clientId} rows={pmsRows} canManage={canManage} />}
        {used.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-muted-foreground">No tools recorded for this client.</p>
        ) : (
          used.map((row) => {
            const meta = STATUS_META[row.record!.status];
            const Icon = row.record!.status === "CONNECTED" ? CheckCircle2 : AlertCircle;
            return (
              <div key={row.provider} className="flex items-center justify-between gap-3 border-t border-border/60 px-5 py-3 text-sm first:border-0">
                <div className="min-w-0">
                  <p className="font-medium">{row.label}</p>
                  {row.record?.note && <p className="truncate text-xs text-muted-foreground">{row.record.note}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge tone={meta.tone}>
                    <Icon className="h-3 w-3" /> {meta.label}
                  </Badge>
                  {canManage && <ToolDialog clientId={clientId} rows={integrations} row={row} />}
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
