"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, statusTone, priorityTone } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { ArrowRight, CheckCircle2, ChevronDown, Clock3 } from "lucide-react";
import { toast } from "sonner";

export type OperationRow = {
  id: string;
  time: string | null;
  title: string;
  clientName: string | null;
  category: string | null;
  assignedTo: string | null;
  priority: string;
  status: string;
  dueTime: string | null;
  overdueBy?: string | null;
};

// How many rows a group shows before "Show more": enough to act on, short
// enough that the page doesn't become a wall of rows.
const PREVIEW = 6;

const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace("_", " ");

export function TodaysOperations({ rows }: { rows: OperationRow[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // Optimistic per-row status overrides, keyed by task id. `rows` only
  // changes when the server re-renders (router.refresh()).
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  function markComplete(id: string) {
    setOverrides((prev) => ({ ...prev, [id]: "COMPLETED" }));
    startTransition(async () => {
      const res = await fetch(`/api/tasks/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED" }),
      });
      if (res.ok) {
        toast.success("Task marked complete");
        router.refresh();
      } else {
        setOverrides((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        toast.error("Could not update the task. Change reverted.");
      }
    });
  }

  const withStatus = rows.map((r) => ({ ...r, status: overrides[r.id] ?? r.status }));
  const groups = [
    { key: "overdue", title: "Overdue", tone: "text-danger", rows: withStatus.filter((r) => r.status === "OVERDUE") },
    { key: "next", title: "To do", tone: "text-foreground", rows: withStatus.filter((r) => r.status !== "OVERDUE" && r.status !== "COMPLETED") },
    { key: "done", title: "Done", tone: "text-success", rows: withStatus.filter((r) => r.status === "COMPLETED") },
  ].filter((g) => g.rows.length > 0);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle>Today&apos;s Operations</CardTitle>
        <Link href="/tasks" className="flex items-center gap-1 text-xs font-medium text-primary hover:brightness-110">
          Open task board <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </CardHeader>
      <CardContent className="p-0">
        {rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">No tasks scheduled today.</div>
        ) : (
          groups.map((g) => {
            const open = expanded[g.key] ?? false;
            const shown = open ? g.rows : g.rows.slice(0, PREVIEW);
            return (
              <section key={g.key} className="border-t border-border first:border-t-0">
                <h3 className="flex items-center gap-2 bg-muted/20 px-5 py-2 text-xs font-semibold">
                  <span className={g.tone}>{g.title}</span>
                  <span className="rounded-full bg-muted/60 px-2 text-[11px] font-medium text-muted-foreground">{g.rows.length}</span>
                </h3>
                <ul>
                  {shown.map((row) => (
                    <li
                      key={row.id}
                      className="grid grid-cols-[3rem_1fr] items-start gap-x-3 gap-y-2 border-b border-border/60 px-5 py-3 last:border-0 hover:bg-muted/10 md:grid-cols-[3.5rem_1fr_auto] md:items-center"
                    >
                      <span className="pt-0.5 text-sm tabular-nums text-muted-foreground md:pt-0">{row.time ?? "·"}</span>
                      <div className="min-w-0">
                        <p className={`text-sm font-medium leading-snug ${row.status === "COMPLETED" ? "text-muted-foreground line-through" : ""}`}>
                          {row.title}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {[row.clientName, row.category, row.assignedTo ?? "Unassigned"].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <div className="col-start-2 flex flex-wrap items-center gap-2 md:col-start-3 md:justify-end">
                        {row.priority !== "NORMAL" && <Badge tone={priorityTone(row.priority)}>{label(row.priority)}</Badge>}
                        {row.status === "OVERDUE" && row.overdueBy ? (
                          <Badge tone="danger">
                            <span className="flex items-center gap-1 whitespace-nowrap">
                              <Clock3 className="h-3 w-3" /> {row.overdueBy} late
                            </span>
                          </Badge>
                        ) : row.status !== "UPCOMING" && row.status !== "COMPLETED" ? (
                          <Badge tone={statusTone(row.status)}>{label(row.status)}</Badge>
                        ) : null}
                        {row.status !== "COMPLETED" && (
                          <button
                            disabled={isPending}
                            onClick={() => markComplete(row.id)}
                            className="flex items-center gap-1 rounded-lg border border-success/30 px-2 py-1 text-xs font-medium text-success transition-colors hover:bg-success/10 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Complete
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
                {g.rows.length > PREVIEW && (
                  <button
                    onClick={() => setExpanded((p) => ({ ...p, [g.key]: !open }))}
                    className="flex w-full items-center justify-center gap-1 border-t border-border/60 py-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    {open ? "Show less" : `Show ${g.rows.length - PREVIEW} more`}
                    <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
                  </button>
                )}
              </section>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
