// Reads the money out of Airbnb's "Reservation confirmed" email. Pure, tested
// in scripts/test-performance.ts against a real (anonymized) email.
//
//   HOST PAYOUT
//   4 nights room fee $353.00
//   Cleaning fee $138.00
//   Nightly rate adjustment -$9.70
//   Host service fee (15.5%) -$74.60
//   YOU EARN $406.70
//
// "Reservation updated" emails carry no amounts, so a stay whose dates change
// keeps the value per night it was booked at.

export type StayMoney = {
  currency: string | null;
  nights: number;
  /** Room fee plus nightly adjustments and discounts: what the nights sold for, before Airbnb's fee. */
  roomCents: number;
  /** "You earn": room, cleaning and other fees, after Airbnb's host fee. */
  payoutCents: number;
};

/** "$1,175.00", "-$9.70", "€ 85,50" → cents; null when there is no amount. */
export function toCents(text: string): number | null {
  const m = text.match(/(-?)\s*[^\d\s-]{0,3}\s*(\d{1,3}(?:[,.\s]\d{3})*|\d+)(?:[.,](\d{2}))?(?!\d)/);
  if (!m) return null;
  const whole = Number(m[2].replace(/[,.\s]/g, ""));
  const cents = whole * 100 + Number(m[3] ?? 0);
  return m[1] ? -cents : cents;
}

export function readStayMoney(body: string): StayMoney | null {
  const text = body.replace(/\r/g, "");
  const section = text.split(/HOST PAYOUT/i)[1];
  if (!section) return null;
  const earnLine = section.match(/YOU EARN[^\n]*/i)?.[0];
  const payoutCents = earnLine ? toCents(earnLine.replace(/YOU EARN/i, "")) : null;
  const room = section.match(/(\d+)\s+nights?\s+room fee[ \t]+([^\n]+)/i);
  if (payoutCents == null || !room) return null;
  const nights = Number(room[1]);
  let roomCents = toCents(room[2]);
  if (!nights || roomCents == null) return null;
  const lines = section.split(/YOU EARN/i)[0].split("\n");
  for (const line of lines) {
    // The amount is the last thing on the line ("7% weekly discount -$30.00").
    const amount = line.match(/-?[^\d\s-]{0,3}\s?\d[\d,.]*\s*$/)?.[0];
    if (amount && /adjustment|discount/i.test(line) && !/cleaning|service fee/i.test(line)) roomCents += toCents(amount) ?? 0;
  }
  return { currency: text.match(/TOTAL \(([A-Z]{3})\)/)?.[1] ?? null, nights, roomCents, payoutCents };
}
