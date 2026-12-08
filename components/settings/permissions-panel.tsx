"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/tooltip";
import { useTeamTimezone } from "@/components/providers/team-timezone";
import { formatClientDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { ACTIONS, ACTION_KEYS, GRANTEES, ROLE_LABEL, type Action, type Grantee, type PermissionGroup } from "@/lib/permissions/catalog";

type Grid = Record<Action, Grantee[]>;
export type PermissionLogEntry = { id: string; action: string; role: string; allowed: boolean; by: string | null; at: string };

const GROUPS: PermissionGroup[] = ["People", "Clients", "Tasks and shifts", "Attendance and pay", "Company"];

const SHORT = { ADMIN: "Admin", HR: "HR", TEAM_LEAD: "Lead", EMPLOYEE: "Staff" } as const;

const same = (a: Grantee[], b: Grantee[]) => a.length === b.length && a.every((r) => b.includes(r));

// Admin-only grid of who may do what. Changes are saved together with a
// button, never applied on click: a permission change is not something to
// undo after the fact (CLAUDE.md, Optimistic UI).
export function PermissionsPanel({ saved, defaults, log }: { saved: Grid; defaults: Grid; log: PermissionLogEntry[] }) {
  const router = useRouter();
  const tz = useTeamTimezone();
  const [grid, setGrid] = useState<Grid>(saved);
  const [busy, setBusy] = useState(false);

  const pending = useMemo(() => ACTION_KEYS.filter((a) => !same(grid[a], saved[a])), [grid, saved]);
  const pendingCells = pending.reduce((n, a) => n + GRANTEES.filter((g) => grid[a].includes(g) !== saved[a].includes(g)).length, 0);
  const atDefaults = ACTION_KEYS.every((a) => same(grid[a], defaults[a]));

  function toggle(a: Action, g: Grantee) {
    setGrid((prev) => ({ ...prev, [a]: prev[a].includes(g) ? prev[a].filter((x) => x !== g) : GRANTEES.filter((x) => x === g || prev[a].includes(x)) }));
  }

  async function save() {
    setBusy(true);
    const res = await fetch("/api/settings/permissions", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ grid }),
    });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error ?? "Couldn't save permissions");
      return;
    }
    toast.success("Permissions saved. They apply on everyone's next click.");
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        A team lead given a power uses it inside their own team only. Changes apply on each person&apos;s next click.
      </p>

      {GROUPS.map((group) => {
        const actions = ACTION_KEYS.filter((a) => ACTIONS[a].group === group);
        return (
          <section key={group} className="overflow-hidden rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/60 bg-muted/30 text-xs text-muted-foreground">
                  <th className="px-3 py-2 text-left font-medium">{group}</th>
                  {(["ADMIN", ...GRANTEES] as const).map((r) => (
                    <th key={r} className={cn("w-12 px-1 py-2 text-center font-medium sm:w-20", r === "ADMIN" && "hidden sm:table-cell")}>
                      <span className="hidden sm:inline">{ROLE_LABEL[r]}</span>
                      <span className="sm:hidden">{SHORT[r]}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {actions.map((a) => {
                  const d = ACTIONS[a] as (typeof ACTIONS)[Action] & { lockedReason?: string };
                  return (
                    <tr key={a} className={cn(pending.includes(a) && "bg-primary/5")}>
                      <td className="px-3 py-3 align-top">
                        <p className="flex items-center gap-1.5 font-medium">
                          {d.lockedReason && <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />}
                          {d.label}
                        </p>
                        <p className="mt-0.5 hidden text-xs text-muted-foreground sm:block">{d.lockedReason ?? d.description}</p>
                      </td>
                      <td className="hidden px-1 py-3 text-center align-top sm:table-cell">
                        <IconTooltip label="Admins can always do this">
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-primary/15 text-primary" aria-label="Admin: always">
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        </IconTooltip>
                      </td>
                      {GRANTEES.map((g) => {
                        const grantable = (d.grantable as readonly Grantee[]).includes(g);
                        const on = grid[a].includes(g);
                        const changed = on !== saved[a].includes(g);
                        if (!grantable) {
                          return (
                            <td key={g} className="px-1 py-3 text-center align-top">
                              <IconTooltip label={d.lockedReason ?? `Can't be given to ${ROLE_LABEL[g]}`}>
                                <span className="inline-flex h-5 w-5 items-center justify-center text-muted-foreground/60" aria-label={`${ROLE_LABEL[g]}: not available`}>
                                  ·
                                </span>
                              </IconTooltip>
                            </td>
                          );
                        }
                        return (
                          <td key={g} className="px-1 py-3 text-center align-top">
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() => toggle(a, g)}
                              aria-label={`${ROLE_LABEL[g]}: ${d.label}`}
                              className={cn("h-5 w-5 cursor-pointer rounded accent-[hsl(var(--primary))]", changed && "ring-2 ring-primary ring-offset-2 ring-offset-background")}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        );
      })}

      <div className="glass sticky bottom-[calc(84px+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center gap-3 rounded-xl px-5 py-3 md:bottom-3">
        <p className="text-sm text-muted-foreground">
          {pendingCells ? `${pendingCells} unsaved change${pendingCells === 1 ? "" : "s"}` : "No unsaved changes"}
        </p>
        <div className="ml-auto flex flex-wrap gap-2">
          {!atDefaults && (
            <Button variant="outline" onClick={() => setGrid(defaults)} disabled={busy}>
              Use defaults
            </Button>
          )}
          {pendingCells > 0 && (
            <Button variant="outline" onClick={() => setGrid(saved)} disabled={busy}>
              Discard
            </Button>
          )}
          <Button onClick={save} disabled={busy || pendingCells === 0}>
            {busy ? "Saving..." : "Save changes"}
          </Button>
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-muted-foreground">Recent changes</p>
        {log.length === 0 ? (
          <p className="text-sm text-muted-foreground">None yet. Everyone has the default permissions.</p>
        ) : (
          <ul className="divide-y divide-border/60 rounded-xl border border-border">
            {log.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm">
                <span>
                  <span className="font-medium">{e.by ?? "Someone"}</span> {e.allowed ? "gave" : "took away"} {ROLE_LABEL[e.role as Grantee] ?? e.role}:{" "}
                  {ACTIONS[e.action as Action]?.label ?? e.action}
                </span>
                <span className="text-xs text-muted-foreground">{formatClientDateTime(new Date(e.at), tz)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
