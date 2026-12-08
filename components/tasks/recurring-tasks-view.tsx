"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { TimePicker } from "@/components/ui/time-picker";
import { IconTooltip } from "@/components/ui/tooltip";
import { Field, inputClass } from "@/components/shared/form-field";
import { useTeamTimezone } from "@/components/providers/team-timezone";
import { clientDateKey } from "@/lib/time";
import { cn } from "@/lib/utils";
import { seriesProblem } from "@/lib/tasks/recurrence";
import { timeWindow } from "@/lib/tasks/visibility";
import type { RecurringTask } from "@/lib/queries/tasks";

type Option = { id: string; name: string };
type Shift = { id: string; name: string; startTime: string };

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const REPEAT_OPTIONS = [
  { value: "DAILY", label: "Every day" },
  { value: "WEEKLY", label: "On certain days of the week" },
  { value: "MONTHLY", label: "Once a month" },
  { value: "YEARLY", label: "Once a year" },
];
const PRIORITY_OPTIONS = [
  { value: "NORMAL", label: "Normal", dotColor: "#94a3b8" },
  { value: "IMPORTANT", label: "Important", dotColor: "#facc15" },
  { value: "URGENT", label: "Urgent", dotColor: "#f87171" },
];
const STATUS_LABEL: Record<string, string> = { UPCOMING: "Upcoming", IN_PROGRESS: "In progress", COMPLETED: "Done", OVERDUE: "Overdue", BLOCKED: "Blocked" };

const dayLabel = (key: string) => new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export function RecurringTasksView({
  series,
  shifts,
  clients,
  categories,
  canManage,
}: {
  series: RecurringTask[];
  shifts: Shift[];
  clients: Option[];
  categories: Option[];
  canManage: boolean;
}) {
  const [editing, setEditing] = useState<RecurringTask | "new" | null>(null);
  const [deleting, setDeleting] = useState<RecurringTask | null>(null);

  // Grouped by shift, in the order the shifts start; older person-based ones last.
  const groups = [
    ...shifts.map((s) => ({ key: s.id, title: `${s.name} shift`, hint: `From ${s.startTime}`, items: series.filter((t) => t.shiftType?.id === s.id) })),
    {
      key: "none",
      title: "Needs a shift",
      hint: "Set up before recurring tasks belonged to a shift. They keep running as they are until you pick one.",
      items: series.filter((t) => !t.shiftType || !shifts.some((s) => s.id === t.shiftType!.id)),
    },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {series.length ? `${series.length} recurring task${series.length === 1 ? "" : "s"}` : "No recurring tasks yet"}. Each day&apos;s copy goes to whoever works the shift.
        </p>
        {canManage && (
          <Button onClick={() => setEditing("new")} disabled={!shifts.length}>
            <Plus className="h-4 w-4" /> New recurring task
          </Button>
        )}
      </div>
      {canManage && !shifts.length && <p className="text-sm text-warning">Add a shift type in Settings first: recurring tasks belong to a shift.</p>}

      {groups.length === 0 ? (
        <div className="glass flex flex-col items-center gap-3 rounded-2xl p-12 text-center shadow-card">
          <Repeat className="h-8 w-8 text-muted-foreground" />
          <div>
            <p className="text-sm font-medium">Nothing repeats yet</p>
            <p className="mt-1 text-xs text-muted-foreground">Set up the checklist each shift works through, once, and it appears on the board every day it&apos;s due.</p>
          </div>
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.key} className="glass overflow-hidden rounded-2xl shadow-card">
            <header className={cn("flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border/60 px-5 py-3", g.key === "none" && "bg-warning/5")}>
              <h2 className="flex items-center gap-2 font-medium">
                {g.key === "none" && <AlertTriangle className="h-4 w-4 text-warning" aria-hidden />}
                {g.title}
              </h2>
              <span className="text-xs text-muted-foreground">
                {g.hint} · {g.items.length} task{g.items.length === 1 ? "" : "s"}
              </span>
            </header>
            <ul className="divide-y divide-border/60">
              {g.items.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3 text-sm">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="font-medium">{t.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {[t.client?.name, t.category?.name, t.propertyName, t.legacyAssignee && `For ${t.legacyAssignee}`].filter(Boolean).join(" · ") || "No client"}
                    </p>
                  </div>
                  <div className="basis-44 text-xs">
                    <p>{t.schedule}</p>
                    <p className="text-muted-foreground">{timeWindow(t.startTime, t.dueTime) ?? "Any time in the shift"}</p>
                  </div>
                  <div className="basis-44 text-xs text-muted-foreground">
                    {t.today ? (
                      <p>
                        Today: {STATUS_LABEL[t.today.status] ?? t.today.status}
                        {t.today.assignee ? `, ${t.today.assignee}` : ", nobody on shift yet"}
                      </p>
                    ) : (
                      <p>{t.next ? `Next ${dayLabel(t.next)}` : "Not due in the next year"}</p>
                    )}
                  </div>
                  {canManage && (
                    <div className="ml-auto flex items-center gap-1">
                      <IconTooltip label="Edit recurring task">
                        <button
                          onClick={() => setEditing(t)}
                          aria-label={`Edit ${t.title}`}
                          className="rounded-lg border border-border p-2 text-muted-foreground hover:border-primary/40 hover:text-primary"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      </IconTooltip>
                      <IconTooltip label="Delete recurring task">
                        <button
                          onClick={() => setDeleting(t)}
                          aria-label={`Delete ${t.title}`}
                          className="rounded-lg border border-border p-2 text-muted-foreground hover:border-danger/40 hover:text-danger"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </IconTooltip>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      {editing && <SeriesDialog key={editing === "new" ? "new" : editing.id} series={editing === "new" ? null : editing} shifts={shifts} clients={clients} categories={categories} onClose={() => setEditing(null)} />}
      {deleting && <DeleteSeriesDialog series={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}

function SeriesDialog({
  series,
  shifts,
  clients,
  categories,
  onClose,
}: {
  series: RecurringTask | null;
  shifts: Shift[];
  clients: Option[];
  categories: Option[];
  onClose: () => void;
}) {
  const router = useRouter();
  const tz = useTeamTimezone();
  const [title, setTitle] = useState(series?.title ?? "");
  const [shiftTypeId, setShiftTypeId] = useState(series?.shiftType?.id ?? (shifts.length === 1 ? shifts[0].id : ""));
  const [clientId, setClientId] = useState(series?.client?.id ?? "");
  const [propertyName, setPropertyName] = useState(series?.propertyName ?? "");
  const [categoryId, setCategoryId] = useState(series?.category?.id ?? "");
  const [repeatMode, setRepeatMode] = useState<string>(series ? (series.repeatMode === "CUSTOM" ? "WEEKLY" : series.repeatMode) : "DAILY");
  const [repeatDays, setRepeatDays] = useState<number[]>(series?.repeatDays ?? [1, 2, 3, 4, 5]);
  const [startDate, setStartDate] = useState(series?.startDate ?? clientDateKey(new Date(), tz));
  const [repeatDayOfMonth, setRepeatDayOfMonth] = useState<number>(series?.repeatDayOfMonth ?? Number(startDate.slice(8, 10)));
  const [startTime, setStartTime] = useState(series?.startTime ?? "");
  const [dueTime, setDueTime] = useState(series?.dueTime ?? "");
  const [priority, setPriority] = useState<string>(series?.priority ?? "NORMAL");
  const [notes, setNotes] = useState(series?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const problem = seriesProblem({ repeatMode, repeatDays, shiftTypeId });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (problem) return toast.error(problem);
    setBusy(true);
    const common = {
      title,
      clientId: clientId || null,
      propertyName: propertyName || null,
      categoryId: categoryId || null,
      shiftTypeId,
      startTime: startTime || null,
      dueTime: dueTime || null,
      priority,
      notes,
      repeatMode,
      repeatDays: repeatMode === "WEEKLY" ? repeatDays : [],
      repeatDayOfMonth: repeatMode === "MONTHLY" ? repeatDayOfMonth : null,
    };
    const res = series
      ? await fetch(`/api/tasks/series/${series.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...common, startDate }),
        })
      : await fetch("/api/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...common, date: startDate, status: "UPCOMING" }),
        });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return toast.error(data.error ?? "Couldn't save the recurring task");
    }
    toast.success(series ? "Recurring task updated. Today's copy has the new details if it isn't done." : "Recurring task created");
    onClose();
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={series ? "Edit recurring task" : "New recurring task"}>
        <form onSubmit={submit} className="grid grid-cols-2 gap-3">
          <Field label="Task name" className="col-span-2">
            <input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} className={inputClass} placeholder="e.g. Check overnight guest messages" />
          </Field>

          <Field label="Shift" className="col-span-2">
            <Select value={shiftTypeId} onValueChange={setShiftTypeId} placeholder="Pick a shift" options={shifts.map((s) => ({ value: s.id, label: `${s.name} (from ${s.startTime})` }))} />
            <p className="mt-1 text-xs text-muted-foreground">Each day&apos;s copy goes to whoever works this shift. With two or more on it, it stays unassigned for the team to pick up.</p>
          </Field>

          <Field label="Repeats" className="col-span-2">
            <Select
              value={repeatMode}
              onValueChange={(v) => {
                setRepeatMode(v);
                if (v === "MONTHLY") setRepeatDayOfMonth(Number(startDate.slice(8, 10)));
              }}
              options={REPEAT_OPTIONS}
            />
          </Field>

          {repeatMode === "WEEKLY" && (
            <div className="col-span-2 flex flex-wrap gap-2" role="group" aria-label="Days of the week">
              {WEEK.map((i) => (
                <button
                  type="button"
                  key={i}
                  aria-pressed={repeatDays.includes(i)}
                  onClick={() => setRepeatDays((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]))}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-xs transition-colors",
                    repeatDays.includes(i) ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:border-primary/30"
                  )}
                >
                  {DAYS[i]}
                </button>
              ))}
            </div>
          )}

          {repeatMode === "MONTHLY" && (
            <Field label="Day of the month" className="col-span-2">
              <input
                type="number"
                min={1}
                max={31}
                value={repeatDayOfMonth}
                onChange={(e) => setRepeatDayOfMonth(Math.min(31, Math.max(1, Number(e.target.value) || 1)))}
                className={inputClass}
              />
              <p className="mt-1 text-xs text-muted-foreground">On shorter months it falls on the last day instead.</p>
            </Field>
          )}

          <Field label={repeatMode === "YEARLY" ? "Date (repeats every year)" : "Starts on"}>
            <DatePicker value={startDate} onChange={(v) => setStartDate(v)} required />
          </Field>

          <Field label="Priority">
            <Select value={priority} onValueChange={setPriority} options={PRIORITY_OPTIONS} />
          </Field>

          <Field label="Start time">
            <TimePicker value={startTime} onValueChange={setStartTime} />
          </Field>

          <Field label="Due time">
            <TimePicker value={dueTime} onValueChange={setDueTime} />
          </Field>

          <Field label="Client">
            <Select value={clientId} onValueChange={setClientId} placeholder="None" options={[{ value: "", label: "None" }, ...clients.map((c) => ({ value: c.id, label: c.name }))]} />
          </Field>

          <Field label="Category">
            <Select value={categoryId} onValueChange={setCategoryId} placeholder="None" options={[{ value: "", label: "None" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]} />
          </Field>

          <Field label="Property" className="col-span-2">
            <input value={propertyName} onChange={(e) => setPropertyName(e.target.value)} className={inputClass} placeholder="Optional" />
          </Field>

          <Field label="Notes" className="col-span-2">
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={inputClass} placeholder="Optional notes..." />
          </Field>

          {series?.legacyAssignee && (
            <p className="col-span-2 text-xs text-warning">This one is tied to {series.legacyAssignee}. Saving moves it to the shift above.</p>
          )}

          <Button type="submit" disabled={busy || !!problem || title.trim().length < 2} className="col-span-2 mt-2">
            {busy ? "Saving..." : series ? "Save changes" : "Create recurring task"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Deleting stops new copies; past ones stay in History. Never optimistic.
function DeleteSeriesDialog({ series, onClose }: { series: RecurringTask; onClose: () => void }) {
  const router = useRouter();
  const [removeToday, setRemoveToday] = useState(false);
  const [busy, setBusy] = useState(false);
  const openToday = series.today && series.today.status !== "COMPLETED";

  async function confirm() {
    setBusy(true);
    const res = await fetch(`/api/tasks/series/${series.id}${removeToday ? "?open=remove" : ""}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return toast.error(data.error ?? "Couldn't delete the recurring task");
    }
    toast.success("Recurring task deleted");
    onClose();
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Delete recurring task">
        <div className="space-y-5 text-sm">
          <p>
            <span className="font-medium">{series.title}</span> stops repeating. Copies from earlier days stay in History.
          </p>
          {openToday && (
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 hover:bg-muted/30">
              <input type="checkbox" checked={removeToday} onChange={(e) => setRemoveToday(e.target.checked)} className="mt-0.5 h-4 w-4" />
              <span>
                Also take today&apos;s copy off the board
                <span className="block text-xs text-muted-foreground">It isn&apos;t done yet. You can bring it back from History, Deleted.</span>
              </span>
            </label>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={confirm} disabled={busy} className="bg-danger text-white hover:bg-danger/90">
              {busy ? "Deleting..." : "Delete recurring task"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
