"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogTrigger, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Field, inputClass } from "@/components/shared/form-field";
import { TimePicker } from "@/components/ui/time-picker";
import { clientDateKey } from "@/lib/time";
import { seriesProblem } from "@/lib/tasks/recurrence";
import { useTeamTimezone } from "@/components/providers/team-timezone";
import { DatePicker } from "@/components/ui/date-picker";

type Option = { id: string; name: string };

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const PRIORITY_OPTIONS = [
  { value: "NORMAL", label: "Normal", dotColor: "#94a3b8" },
  { value: "IMPORTANT", label: "Important", dotColor: "#facc15" },
  { value: "URGENT", label: "Urgent", dotColor: "#f87171" },
];

const STATUS_OPTIONS = [
  { value: "UPCOMING", label: "Upcoming" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "COMPLETED", label: "Completed" },
  { value: "BLOCKED", label: "Blocked" },
];

const REPEAT_OPTIONS = [
  { value: "NONE", label: "Does not repeat" },
  { value: "DAILY", label: "Daily" },
  { value: "WEEKLY", label: "Weekly" },
  { value: "MONTHLY", label: "Monthly" },
  { value: "YEARLY", label: "Yearly" },
];

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function QuickAddTaskModal({
  clients,
  employees,
  categories,
  shiftTypes,
}: {
  clients: Option[];
  employees: Option[];
  categories: Option[];
  shiftTypes: Option[];
}) {
  const tz = useTeamTimezone();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [title, setTitle] = useState("");
  const [clientId, setClientId] = useState("");
  const [propertyName, setPropertyName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [assignedUserId, setAssignedUserId] = useState("");
  const [shiftTypeId, setShiftTypeId] = useState("");
  // clientDateKey formats "today" in the team's own timezone, not
  // the browser's — a raw new Date().toISOString().slice(0, 10) takes the
  // UTC calendar day, which is the wrong date for part of the day whenever
  // local time and UTC disagree on what day it is (e.g. any time between
  // local midnight and 6am in Asia/Dhaka, UTC+6).
  const [date, setDate] = useState(() => clientDateKey(new Date(), tz));
  const [startTime, setStartTime] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [priority, setPriority] = useState("NORMAL");
  const [status, setStatus] = useState("UPCOMING");
  const [blockedReason, setBlockedReason] = useState("");
  const [notes, setNotes] = useState("");
  const [repeatMode, setRepeatMode] = useState("NONE");
  const [repeatDays, setRepeatDays] = useState<number[]>([]);
  // Only used for MONTHLY — defaults to the day-of-month of the selected
  // Date field whenever Monthly is picked, so the common case ("repeat on
  // whatever day I set this task for") needs no extra input.
  const [repeatDayOfMonth, setRepeatDayOfMonth] = useState<number>(() => Number(date.slice(8, 10)));

  // Clear the form after a successful create — it used to reopen still
  // holding the previous task, making accidental duplicates easy.
  function resetForm() {
    const today = clientDateKey(new Date(), tz);
    setTitle("");
    setClientId("");
    setPropertyName("");
    setCategoryId("");
    setAssignedUserId("");
    setShiftTypeId("");
    setDate(today);
    setStartTime("");
    setDueTime("");
    setPriority("NORMAL");
    setStatus("UPCOMING");
    setBlockedReason("");
    setNotes("");
    setRepeatMode("NONE");
    setRepeatDays([]);
    setRepeatDayOfMonth(Number(today.slice(8, 10)));
  }

  function toggleDay(d: number) {
    setRepeatDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // A recurring task belongs to a shift, never one person (lib/tasks/recurrence).
    const problem = seriesProblem({ repeatMode, repeatDays, shiftTypeId });
    if (problem) {
      toast.error(problem);
      return;
    }
    setSubmitting(true);
    const payload = {
      title,
      clientId: clientId || null,
      propertyName: propertyName || null,
      categoryId: categoryId || null,
      assignedUserId: repeatMode === "NONE" ? assignedUserId || null : null,
      shiftTypeId: shiftTypeId || null,
      date,
      startTime: startTime || null,
      dueTime: dueTime || null,
      priority,
      status,
      blockedReason: status === "BLOCKED" ? blockedReason || null : null,
      notes,
      repeatMode,
      repeatDays,
      repeatDayOfMonth: repeatMode === "MONTHLY" ? repeatDayOfMonth : null,
    };

    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    setSubmitting(false);
    if (res.ok) {
      // A task for a later day isn't on today's board: say where it went.
      const later = date > clientDateKey(new Date(), tz);
      const when = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
      if (repeatMode !== "NONE") toast.success(later ? `Recurring task created. It starts ${when}, see Coming up on Tasks.` : "Recurring task created");
      else toast.success(later ? `Task saved for ${when}. It's under Coming up on Tasks until then.` : "Task created");
      setOpen(false);
      resetForm();
      router.refresh();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error ?? "Could not create task");
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="lg" className="shadow-glow">
          <Plus className="h-4 w-4" /> Add Task
        </Button>
      </DialogTrigger>
      <DialogContent title="Add Task">
        <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3">
          <Field label="Task Name" className="col-span-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className={inputClass}
              placeholder="e.g. Follow up with guest"
            />
          </Field>

          <Field label="Client">
            <Select
              value={clientId}
              onValueChange={setClientId}
              placeholder="Unassigned"
              options={[{ value: "", label: "Unassigned" }, ...clients.map((c) => ({ value: c.id, label: c.name }))]}
            />
          </Field>

          <Field label="Property">
            <input
              value={propertyName}
              onChange={(e) => setPropertyName(e.target.value)}
              className={inputClass}
              placeholder="Optional"
            />
          </Field>

          <Field label="Category">
            <Select
              value={categoryId}
              onValueChange={setCategoryId}
              placeholder="None"
              options={[{ value: "", label: "None" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
            />
          </Field>

          {repeatMode !== "NONE" ? (
            <Field label="Assigned Employee">
              <p className="flex h-10 items-center rounded-xl border border-dashed border-border bg-muted/20 px-3 text-xs text-muted-foreground">
                {shiftTypeId
                  ? `Whoever works the ${shiftTypes.find((s) => s.id === shiftTypeId)?.name} shift that day`
                  : "Recurring tasks go to whoever works the shift"}
              </p>
            </Field>
          ) : (
            <Field label="Assigned Employee">
              <Select
                value={assignedUserId}
                onValueChange={setAssignedUserId}
                placeholder="Unassigned"
                options={[{ value: "", label: "Unassigned" }, ...employees.map((e) => ({ value: e.id, label: e.name }))]}
              />
            </Field>
          )}

          {repeatMode !== "NONE" && (
            <Field label="Shift">
              <Select value={shiftTypeId} onValueChange={setShiftTypeId} placeholder="Pick a shift" options={shiftTypes.map((s) => ({ value: s.id, label: s.name }))} />
            </Field>
          )}

          <Field label="Date">
            <DatePicker value={date} onChange={(v) => setDate(v)} required />
          </Field>

          <Field label="Priority">
            <Select value={priority} onValueChange={setPriority} options={PRIORITY_OPTIONS} />
          </Field>

          <Field label="Start Time">
            <TimePicker value={startTime} onValueChange={setStartTime} />
          </Field>

          <Field label="Due Time">
            <TimePicker value={dueTime} onValueChange={setDueTime} />
          </Field>

          <Field label="Status">
            <Select value={status} onValueChange={setStatus} options={STATUS_OPTIONS} />
          </Field>

          <Field label="Repeat">
            <Select
              value={repeatMode}
              onValueChange={(next) => {
                setRepeatMode(next);
                // Shift-based assignment only makes sense for a recurring
                // task — clear it if Repeat goes back to "Does not repeat"
                // so a stale, now-hidden value can't sneak into submission.
                if (next === "NONE") setShiftTypeId("");
                if (next === "MONTHLY") setRepeatDayOfMonth(Number(date.slice(8, 10)));
              }}
              options={REPEAT_OPTIONS}
            />
          </Field>

          {status === "BLOCKED" && (
            <Field label="Blocked Reason" className="col-span-2">
              <input
                value={blockedReason}
                onChange={(e) => setBlockedReason(e.target.value)}
                className={inputClass}
                placeholder="e.g. Waiting on owner approval"
              />
            </Field>
          )}

          {(repeatMode === "WEEKLY" || repeatMode === "CUSTOM") && (
            <div className="col-span-2 flex flex-wrap gap-2">
              {DAYS.map((d, i) => (
                <button
                  type="button"
                  key={d}
                  onClick={() => toggleDay(i)}
                  className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                    repeatDays.includes(i)
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border text-muted-foreground hover:border-primary/30"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          )}

          {repeatMode === "MONTHLY" && (
            <Field label="Day of month" className="col-span-2">
              <input
                type="number"
                min={1}
                max={31}
                value={repeatDayOfMonth}
                onChange={(e) => setRepeatDayOfMonth(Math.min(31, Math.max(1, Number(e.target.value) || 1)))}
                className={inputClass}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Repeats on the {repeatDayOfMonth}
                {repeatDayOfMonth === 1 || repeatDayOfMonth === 21 || repeatDayOfMonth === 31
                  ? "st"
                  : repeatDayOfMonth === 2 || repeatDayOfMonth === 22
                    ? "nd"
                    : repeatDayOfMonth === 3 || repeatDayOfMonth === 23
                      ? "rd"
                      : "th"}{" "}
                of every month. On shorter months it falls on the last day instead.
              </p>
            </Field>
          )}

          {repeatMode === "YEARLY" && (
            <p className="col-span-2 text-xs text-muted-foreground">
              Repeats every {MONTH_NAMES[Number(date.slice(5, 7)) - 1]} {Number(date.slice(8, 10))}, based on the Date
              field above.
            </p>
          )}

          <Field label="Notes" className="col-span-2">
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className={inputClass}
              placeholder="Optional notes..."
            />
          </Field>

          <Button type="submit" disabled={submitting} className="col-span-2 mt-2">
            {submitting ? "Creating..." : "Create Task"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
