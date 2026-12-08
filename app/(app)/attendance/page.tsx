import { getScope } from "@/lib/scope";
import Link from "next/link";
import { CalendarClock, ShieldCheck } from "lucide-react";
import { getCurrentUser, can } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getTeamTimezone } from "@/lib/team-timezone";
import { dayAsTeamInstant, dayKey, formatDateLong, startOfDayUTC } from "@/lib/time";
import {
  getEmployeeShifts,
  getMyOvertime,
  getPeriodSummary,
  getReviewQueue,
  getShiftCardState,
  monthRange,
  weekRange,
} from "@/lib/queries/attendance";
import { Button } from "@/components/ui/button";
import { ShiftCard } from "@/components/dashboard/shift-card";
import { MyAttendance } from "@/components/attendance/my-attendance";
import { PeriodTable } from "@/components/attendance/period-table";
import { MonthSelector } from "@/components/attendance/month-selector";
import { WeekSelector } from "@/components/attendance/week-selector";
import { Panel } from "@/components/attendance/ui";
import { HoursSummary } from "@/components/attendance/hours-summary";
import { LeavePanel } from "@/components/attendance/leave-panel";
import { leaveBalances, leaveViews } from "@/lib/leave/service";

export default async function AttendancePage(
  props: { searchParams: Promise<{ year?: string; month?: string; weekStart?: string }> }
) {
  const searchParams = await props.searchParams;
  const currentUser = await getCurrentUser();
  const scope = await getScope(currentUser);
  const tz = await getTeamTimezone(currentUser.teamId);
  const isLead = can(currentUser, "editAttendance");

  const now = new Date();
  const today = startOfDayUTC(now, tz);
  const year = searchParams.year ? Number(searchParams.year) : today.getUTCFullYear();
  const month = searchParams.month ? Number(searchParams.month) : today.getUTCMonth();
  const weekAnchor = searchParams.weekStart ? dayAsTeamInstant(new Date(`${searchParams.weekStart}T00:00:00.000Z`), tz) : now;
  const week = await weekRange(currentUser.teamId, weekAnchor);
  const thisWeek = await weekRange(currentUser.teamId, now);
  const thisMonth = monthRange(today.getUTCFullYear(), today.getUTCMonth());
  const selectedMonth = monthRange(year, month);
  const onlyMe = isLead ? undefined : currentUser.id;

  const [shiftState, mine, myOvertime, myWeek, myMonth, weekRows, monthRows, queue, leads, checklist, balances, myLeave] = await Promise.all([
    getShiftCardState(currentUser.id),
    getEmployeeShifts(scope, currentUser.id, 14),
    getMyOvertime(currentUser.id),
    getPeriodSummary(scope, thisWeek.start, thisWeek.end, currentUser.id),
    getPeriodSummary(scope, thisMonth.start, thisMonth.end, currentUser.id),
    getPeriodSummary(scope, week.start, week.end, onlyMe),
    getPeriodSummary(scope, selectedMonth.start, selectedMonth.end, onlyMe),
    isLead ? getReviewQueue(scope) : Promise.resolve([]),
    prisma.user.findMany({
      // Who can approve this person's requests: Admin, HR and their own team's lead.
      where: {
        teamId: currentUser.teamId,
        active: true,
        OR: [{ role: { in: ["ADMIN", "HR"] } }, { role: "TEAM_LEAD", ...(currentUser.squadId ? { squadId: currentUser.squadId } : {}) }],
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.checklistItem.findMany({ where: { teamId: currentUser.teamId, type: "CHECKOUT", active: true }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
    leaveBalances(currentUser.id, currentUser.teamId, today.getUTCFullYear()),
    leaveViews(currentUser.teamId, { userId: currentUser.id }, 10),
  ]);

  const w = myWeek[0];
  const m = myMonth[0];

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-medium text-primary">{formatDateLong(now, tz)}</p>
          <h1 className="font-display text-2xl font-semibold md:text-3xl">Attendance</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your shifts, hours and requests. Expected times come from the{" "}
            <Link href="/shift-schedule" className="text-primary hover:underline">
              Shift Schedule
            </Link>
            .
          </p>
        </div>
        {isLead && (
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/attendance/admin?tab=review">
              {/* Secondary on purpose: Check in is this page's one primary action. */}
              <Button variant="secondary">
                <ShieldCheck className="h-4 w-4" /> Team Attendance
                {queue.length > 0 && <span className="rounded-full bg-warning/15 px-1.5 text-xs text-warning">{queue.length} to review</span>}
              </Button>
            </Link>
            <Link href="/shift-schedule">
              <Button variant="secondary">
                <CalendarClock className="h-4 w-4" /> Shift Schedule
              </Button>
            </Link>
          </div>
        )}
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-golden-r">
        <ShiftCard state={shiftState} checklistItems={checklist.map((c) => ({ id: c.id, label: c.label }))} leads={leads} />
        <HoursSummary week={w} month={m} />
      </div>

      <MyAttendance shifts={mine?.shifts ?? []} overtime={myOvertime} leads={leads} today={dayKey(today)} />

      <LeavePanel balances={balances} requests={myLeave} today={dayKey(today)} />

      <Panel title={isLead ? "Team weekly hours" : "Weekly hours"} action={<WeekSelector weekStart={week.start} />}>
        <PeriodTable rows={weekRows} emptyLabel="No attendance this week." linkRows={isLead} />
      </Panel>

      <Panel title={isLead ? "Team monthly hours" : "Monthly hours"} action={<MonthSelector year={year} month={month} />}>
        <PeriodTable rows={monthRows} linkRows={isLead} />
      </Panel>
    </div>
  );
}
