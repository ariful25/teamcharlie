// Reads a listing's calendar export (Calendar → Availability → Sync calendars
// → Export on Airbnb). Pure, tested in scripts/test-performance.ts.
//
// Airbnb writes one VEVENT per reservation ("Reserved", with the reservation
// link in DESCRIPTION) and per blocked stretch ("Airbnb (Not available)").
// Only dates, kind and the confirmation code are kept: the DESCRIPTION also
// carries the guest's phone digits, which never leave this function.

export type CalendarEvent = {
  uid: string;
  start: string; // yyyy-MM-dd, first night
  end: string; // yyyy-MM-dd, exclusive (checkout day)
  kind: "RESERVED" | "BLOCKED";
  code: string | null;
};

/** Is this a calendar export link we're willing to fetch? Only Airbnb's own host, over https. */
export function isAirbnbCalendarUrl(raw: string) {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" && /(^|\.)airbnb\.[a-z]{2,3}(\.[a-z]{2})?$/i.test(u.hostname) && /^\/calendar\/ical\/[^/]+\.ics$/i.test(u.pathname);
  } catch {
    return false;
  }
}

function icsDate(value: string): string | null {
  const m = value.match(/(\d{4})(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export function parseCalendar(text: string): CalendarEvent[] {
  // RFC 5545 folding: a line starting with a space or tab continues the previous one.
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const events: CalendarEvent[] = [];
  let cur: Record<string, string> | null = null;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") cur = {};
    else if (line === "END:VEVENT" && cur) {
      const start = icsDate(cur.DTSTART ?? "");
      const end = icsDate(cur.DTEND ?? "") ?? (start ? nextDay(start) : null);
      if (start && end && end > start) {
        const description = (cur.DESCRIPTION ?? "").replace(/\\n/g, "\n");
        const code = description.match(/reservations\/details\/(HM[A-Z0-9]{8})/)?.[1] ?? null;
        const reserved = /reserved/i.test(cur.SUMMARY ?? "") || code != null;
        events.push({ uid: cur.UID || `${start}:${end}`, start, end, kind: reserved ? "RESERVED" : "BLOCKED", code });
      }
      cur = null;
    } else if (cur) {
      const i = line.indexOf(":");
      if (i > 0) cur[line.slice(0, i).split(";")[0].toUpperCase()] = line.slice(i + 1);
    }
  }
  return events;
}

function nextDay(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
