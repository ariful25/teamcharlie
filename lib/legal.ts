// Who runs this deployment, as named on /privacy and /terms. Change it here;
// the pages read nothing else. Bump LEGAL_UPDATED whenever either page's
// meaning changes.
export const LEGAL = {
  operator: "STR Assistance",
  contactEmail: "ariful.islam.tajim@gmail.com",
  country: "Bangladesh",
  updated: "2026-12-02",
};

export function legalDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}
