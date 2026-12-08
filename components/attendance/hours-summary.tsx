import { cn } from "@/lib/utils";
import { hm } from "@/lib/attendance/format";

// One card for "my hours": this week next to this month, the paid figure
// big and the details as quiet rows. Replaces eight separate tiles that
// wrapped their numbers on desktop and filled two screens on a phone.

type Line = { label: string; value: string | number; hint?: string; tone?: "warning" | "danger" | "accent" };

const toneClass = { warning: "text-warning", danger: "text-danger", accent: "text-accent" } as const;

function Column({ title, paid, scheduled, lines }: { title: string; paid: number; scheduled: number; lines: Line[] }) {
  return (
    <div className="space-y-3 px-5 py-5">
      <div>
        <p className="text-xs font-medium text-muted-foreground">{title}</p>
        <p className="mt-1 whitespace-nowrap font-display text-3xl font-semibold tabular-nums">{hm(paid)}</p>
        <p className="text-xs text-muted-foreground">paid of {hm(scheduled)} scheduled</p>
      </div>
      <dl className="divide-y divide-border/60 text-sm">
        {lines.map((l) => (
          <div key={l.label} className="flex items-baseline justify-between gap-3 py-2">
            <dt className="text-muted-foreground">
              {l.label}
              {l.hint && <span className="block text-[11px] text-muted-foreground/70">{l.hint}</span>}
            </dt>
            <dd className={cn("whitespace-nowrap font-medium tabular-nums", l.tone && toneClass[l.tone])}>{l.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

type Period = {
  regularMinutes: number;
  overtimeMinutes: number;
  scheduledMinutes: number;
  pendingMinutes: number;
  extraMinutes: number;
  needsReview: number;
  lateCount: number;
  missedPunches: number;
} | null | undefined;

export function HoursSummary({ week: w, month: m }: { week: Period; month: Period }) {
  return (
    <section className="glass overflow-hidden rounded-2xl shadow-card">
      <header className="border-b border-border/60 px-5 py-3.5">
        <h3 className="text-sm font-semibold">My hours</h3>
      </header>
      <div className="grid grid-cols-1 divide-y divide-border/60 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <Column
          title="This week"
          paid={(w?.regularMinutes ?? 0) + (w?.overtimeMinutes ?? 0)}
          scheduled={w?.scheduledMinutes ?? 0}
          lines={[
            { label: "Approved overtime", value: hm(w?.overtimeMinutes ?? 0), tone: w?.overtimeMinutes ? "accent" : undefined },
            {
              label: "Waiting for review",
              value: hm(w?.pendingMinutes ?? 0),
              hint: w?.needsReview ? `${w.needsReview} shift${w.needsReview === 1 ? "" : "s"}` : undefined,
              tone: w?.needsReview ? "warning" : undefined,
            },
            { label: "Late", value: w?.lateCount ?? 0, hint: "includes missed check-ins", tone: w?.lateCount ? "warning" : undefined },
          ]}
        />
        <Column
          title="This month"
          paid={(m?.regularMinutes ?? 0) + (m?.overtimeMinutes ?? 0)}
          scheduled={m?.scheduledMinutes ?? 0}
          lines={[
            { label: "Approved overtime", value: hm(m?.overtimeMinutes ?? 0), tone: m?.overtimeMinutes ? "accent" : undefined },
            { label: "Extra time, not approved", value: hm(m?.extraMinutes ?? 0), hint: "not paid", tone: m?.extraMinutes ? "danger" : undefined },
            { label: "Missed punches", value: m?.missedPunches ?? 0, tone: m?.missedPunches ? "danger" : undefined },
          ]}
        />
      </div>
    </section>
  );
}
