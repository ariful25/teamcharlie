// When a recurring task is due. Pure — tested in scripts/test-tasks.ts.
// Days are the team's calendar days as UTC-midnight Dates (see startOfDayUTC),
// so getUTCDay()/getUTCDate() give the team's local weekday and date.

export type RepeatRule = {
  date: Date; // the series' start day
  repeatMode: string;
  repeatDays: number[];
  repeatDayOfMonth: number | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function isDueOn(t: RepeatRule, day: Date): boolean {
  // A series scheduled to begin next week produces nothing before then.
  if (t.date.getTime() > day.getTime()) return false;
  if (t.repeatMode === "DAILY") return true;
  if (t.repeatMode === "WEEKLY" || t.repeatMode === "CUSTOM") return t.repeatDays.includes(day.getUTCDay());
  if (t.repeatMode === "MONTHLY") {
    // Clamp to the month's real length so "the 31st" still fires on Feb 28/29.
    const daysInMonth = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0)).getUTCDate();
    const target = Math.min(t.repeatDayOfMonth ?? t.date.getUTCDate(), daysInMonth);
    return day.getUTCDate() === target;
  }
  if (t.repeatMode === "YEARLY") return day.getUTCMonth() === t.date.getUTCMonth() && day.getUTCDate() === t.date.getUTCDate();
  return false;
}

/** The first day on or after `from` the series is due, or null if never within ~13 months. */
export function nextDueOn(t: RepeatRule, from: Date): Date | null {
  for (let i = 0; i <= 400; i++) {
    const day = new Date(from.getTime() + i * DAY_MS);
    if (isDueOn(t, day)) return day;
  }
  return null;
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/** "Every day", "Mon, Wed and Fri", "Weekdays", "Monthly on the 5th", "Every 3 Mar". */
export function describeRepeat(t: RepeatRule): string {
  if (t.repeatMode === "DAILY") return "Every day";
  if (t.repeatMode === "WEEKLY" || t.repeatMode === "CUSTOM") {
    // Monday first, the way a work week reads.
    const days = [1, 2, 3, 4, 5, 6, 0].filter((d) => t.repeatDays.includes(d));
    if (days.length === 7) return "Every day";
    if (days.length === 5 && !days.includes(0) && !days.includes(6)) return "Weekdays";
    if (days.length === 2 && days.includes(0) && days.includes(6)) return "Weekends";
    const names = days.map((d) => DAY_NAMES[d]);
    return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? "No days picked";
  }
  if (t.repeatMode === "MONTHLY") return `Monthly on the ${ordinal(t.repeatDayOfMonth ?? t.date.getUTCDate())}`;
  if (t.repeatMode === "YEARLY") return `Every ${t.date.getUTCDate()} ${MONTHS[t.date.getUTCMonth()]}`;
  return "Does not repeat";
}

/** A recurring task belongs to a shift, never to one person: each day's copy
 *  goes to whoever works that shift. Null when the input is fine. */
export function seriesProblem(t: { repeatMode: string; repeatDays: number[]; shiftTypeId?: string | null }): string | null {
  if (t.repeatMode === "NONE") return null;
  if (!t.shiftTypeId) return "Pick the shift this recurring task belongs to";
  if ((t.repeatMode === "WEEKLY" || t.repeatMode === "CUSTOM") && t.repeatDays.length === 0) return "Pick at least one day for a weekly repeat";
  return null;
}
