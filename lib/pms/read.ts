// Readers for Guesty, Hostaway and Hospitable data. Pure (no network, no
// database), tested in scripts/test-pms.ts with fixtures shaped like real
// responses (Hospitable and Hostaway checked against live accounts in
// December 2026; Guesty reviews are not documented, see readGuestyReview).
//
// Rules shared with the rest of the app:
// - Ratings are never guessed. A rating that doesn't read cleanly as 1 to 5
//   stars comes back as null and the review waits in the Review inbox.
// - Only Airbnb reservations and reviews are used for now (the Reviews
//   pipeline and 5-star scores are Airbnb's); other channels are counted.

export type PmsProvider = "guesty" | "hostaway" | "hospitable";
export type Channel = "airbnb" | "booking" | "vrbo" | "direct" | "other";

export type PmsListing = {
  id: string;
  name: string;
  airbnbListingId: string | null;
  listingName: string | null;
  description: string | null;
  amenities: string[];
  propertyType: string | null;
  location: string | null;
  guestCapacity: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  beds: number | null;
  rules: string | null;
  wifiName: string | null;
  wifiPassword: string | null;
  doorCode: string | null;
  checkInInfo: string | null;
  checkoutInfo: string | null;
};

export type PmsReservation = {
  id: string;
  channel: Channel;
  confirmationCode: string | null;
  listingId: string | null;
  guestName: string | null;
  guests: number | null;
  checkIn: string | null; // YYYY-MM-DD, the listing's own calendar day
  checkOut: string | null;
  status: "booked" | "cancelled" | "other";
};

export type PmsReview = {
  id: string;
  channel: Channel;
  listingId: string | null;
  confirmationCode: string | null;
  guestName: string | null;
  /** 1 to 5 stars, or null when it couldn't be read with confidence. */
  rating: number | null;
  comment: string;
  privateNote: string | null;
  reviewDate: Date | null;
  replied: boolean;
};

/* ---------------------------------------------------------------- helpers */

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const obj = (v: unknown): Record<string, any> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : {});
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);

/** "https://www.airbnb.com/rooms/615132560489395092?x=1" → "615132560489395092". */
export function airbnbIdFromUrl(url: unknown): string | null {
  const s = str(url);
  return s?.match(/airbnb\.[a-z.]+\/(?:h\/[^/?#]+|rooms\/(?:plus\/)?)?(\d{5,})/i)?.[1] ?? s?.match(/rooms\/(?:plus\/)?(\d{5,})/)?.[1] ?? null;
}

/** Airbnb confirmation codes look like HMY3BX3EZ2. Finds one inside longer ids. */
export function airbnbCode(...values: unknown[]): string | null {
  for (const v of values) {
    const m = str(v)?.toUpperCase().match(/\bHM[A-Z0-9]{8}\b/);
    if (m) return m[0];
  }
  return null;
}

/** A date or date-time as the calendar day it names: "2026-09-19T00:00:00-05:00" → "2026-09-19". */
export function calendarDay(v: unknown): string | null {
  const m = str(v)?.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

/** "2025-08-15 21:40:26" (no zone: Hostaway's are UTC) or ISO → Date. */
export function readTime(v: unknown): Date | null {
  const s = str(v);
  if (!s) return null;
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s) ? `${s.replace(" ", "T")}Z` : s;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d;
}

/** "free_on_premise_parking" → "Free on premise parking". */
export function amenityLabel(key: string): string {
  const t = key.replace(/[_-]+/g, " ").trim().toLowerCase();
  return t ? t[0].toUpperCase() + t.slice(1) : key;
}

/** A 1 to 5 star rating, only when it's a whole number in range. */
function stars(v: unknown): number | null {
  const n = num(v);
  return n !== null && Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

/** "16:00" or 16 → "16:00". */
function clock(v: unknown): string | null {
  const n = num(v);
  if (n !== null && Number.isInteger(n) && n >= 0 && n <= 23) return `${String(n).padStart(2, "0")}:00`;
  const s = str(v);
  return s && /^\d{1,2}:\d{2}$/.test(s) ? s.padStart(5, "0") : null;
}

const join = (...parts: (string | null | undefined)[]) => parts.filter((p) => p && p.trim()).join(", ") || null;
const fullName = (...parts: (string | null)[]) => parts.filter(Boolean).join(" ") || null;
const text = (...parts: (string | null | undefined)[]) => parts.filter((p) => p && p.trim()).join("\n\n").trim() || null;

export function channelFromName(v: unknown): Channel {
  const s = (str(v) ?? "").toLowerCase();
  if (/airbnb/.test(s)) return "airbnb";
  if (/booking/.test(s)) return "booking";
  if (/vrbo|homeaway/.test(s)) return "vrbo";
  if (/direct|website|manual|engine/.test(s)) return "direct";
  return "other";
}

/* ------------------------------------------------------------- Hospitable */

export function readHospitableListing(p: any): PmsListing {
  const details = obj(p?.details);
  const address = obj(p?.address);
  const capacity = obj(p?.capacity);
  const rules = obj(p?.house_rules);
  const airbnb = arr(p?.listings).find((l) => str(l?.platform)?.toLowerCase() === "airbnb");
  const ruleLines = [
    rules.pets_allowed === false ? "No pets" : rules.pets_allowed === true ? "Pets allowed" : null,
    rules.smoking_allowed === false ? "No smoking" : null,
    rules.events_allowed === false ? "No parties or events" : null,
  ].filter(Boolean);
  const checkin = clock(p?.checkin);
  const checkout = clock(p?.checkout);
  return {
    id: String(p?.id ?? ""),
    name: str(p?.name) ?? str(p?.public_name) ?? "Unnamed listing",
    airbnbListingId: str(airbnb?.platform_id)?.match(/^\d{5,}$/)?.[0] ?? null,
    listingName: str(p?.public_name),
    description: str(p?.description) ?? str(p?.summary),
    amenities: arr(p?.amenities).map((a) => str(a)).filter((a): a is string => !!a).map(amenityLabel),
    propertyType: str(p?.property_type),
    location: join(str(address.city), str(address.state), str(address.country_name) ?? str(address.country)),
    guestCapacity: num(capacity.max),
    bedrooms: num(capacity.bedrooms),
    bathrooms: num(capacity.bathrooms),
    beds: num(capacity.beds),
    rules: text(ruleLines.length ? ruleLines.join(". ") + "." : null, str(details.additional_rules)),
    wifiName: str(details.wifi_name),
    wifiPassword: str(details.wifi_password),
    doorCode: null, // Hospitable gives codes per reservation (smartlock), not per listing
    checkInInfo: checkin ? `Check-in from ${checkin}` : null,
    checkoutInfo: checkout ? `Checkout by ${checkout}` : null,
  };
}

export function readHospitableReservation(r: any, propertyId: string): PmsReservation {
  const guest = obj(r?.guest);
  const category = (str(obj(obj(r?.reservation_status).current).category) ?? str(r?.status) ?? "").toLowerCase();
  const channel = channelFromName(r?.platform);
  return {
    id: String(r?.id ?? ""),
    channel,
    confirmationCode: channel === "airbnb" ? airbnbCode(r?.code, r?.platform_id) : str(r?.code),
    listingId: propertyId,
    guestName: fullName(str(guest.first_name), str(guest.last_name)),
    guests: num(obj(r?.guests).total),
    checkIn: calendarDay(r?.arrival_date) ?? calendarDay(r?.check_in),
    checkOut: calendarDay(r?.departure_date) ?? calendarDay(r?.check_out),
    status: category === "accepted" ? "booked" : /cancel/.test(category) ? "cancelled" : "other",
  };
}

export function readHospitableReview(v: any, propertyId: string): PmsReview {
  const pub = obj(v?.public);
  const priv = obj(v?.private);
  const reservation = obj(v?.reservation);
  const guest = obj(v?.guest);
  const channel = channelFromName(v?.platform);
  return {
    id: String(v?.id ?? ""),
    channel,
    listingId: propertyId,
    confirmationCode: airbnbCode(reservation.code),
    guestName: fullName(str(guest.first_name), str(guest.last_name)),
    rating: channel === "airbnb" ? stars(pub.rating) : null,
    comment: str(pub.review) ?? "",
    privateNote: str(priv.feedback),
    reviewDate: readTime(v?.reviewed_at),
    replied: !!str(pub.response) || !!str(v?.responded_at),
  };
}

/* --------------------------------------------------------------- Hostaway */

// Hostaway's channel ids (its API docs, and live data: Airbnb is 2018).
const HOSTAWAY_CHANNELS: Record<number, Channel> = { 2018: "airbnb", 2005: "booking", 2002: "vrbo", 2010: "vrbo", 2000: "direct", 2013: "direct" };

export function hostawayChannel(id: unknown, name?: unknown): Channel {
  const n = num(id);
  return (n !== null && HOSTAWAY_CHANNELS[n]) || channelFromName(name);
}

export function readHostawayListing(l: any): PmsListing {
  const checkin = clock(l?.checkInTimeStart);
  const checkout = clock(l?.checkOutTime);
  return {
    id: String(l?.id ?? ""),
    name: str(l?.internalListingName) ?? str(l?.name) ?? "Unnamed listing",
    airbnbListingId: airbnbIdFromUrl(l?.airbnbListingUrl),
    listingName: str(l?.externalListingName) ?? str(l?.name),
    description: str(l?.description),
    amenities: [], // Hostaway sends amenity ids only, without their names
    propertyType: null,
    location: join(str(l?.city), str(l?.state), str(l?.country)),
    guestCapacity: num(l?.personCapacity),
    bedrooms: num(l?.bedroomsNumber),
    bathrooms: num(l?.bathroomsNumber),
    beds: num(l?.bedsNumber),
    rules: str(l?.houseRules),
    wifiName: str(l?.wifiUsername),
    wifiPassword: str(l?.wifiPassword),
    doorCode: str(l?.doorSecurityCode),
    checkInInfo: checkin ? `Check-in from ${checkin}` : null,
    checkoutInfo: checkout ? `Checkout by ${checkout}` : null,
  };
}

export function readHostawayReservation(r: any): PmsReservation {
  const channel = hostawayChannel(r?.channelId, r?.channelName);
  const status = (str(r?.status) ?? "").toLowerCase();
  return {
    id: String(r?.id ?? ""),
    channel,
    confirmationCode: channel === "airbnb" ? airbnbCode(r?.reservationId, r?.channelReservationId, r?.hostawayReservationId) : str(r?.channelReservationId) ?? str(r?.reservationId),
    listingId: str(r?.listingMapId),
    guestName: str(r?.guestName) ?? fullName(str(r?.guestFirstName), str(r?.guestLastName)),
    guests: num(r?.numberOfGuests),
    checkIn: calendarDay(r?.arrivalDate),
    checkOut: calendarDay(r?.departureDate),
    status: status === "new" || status === "modified" ? "booked" : status === "cancelled" ? "cancelled" : "other",
  };
}

/** Hostaway scores Airbnb reviews out of 10 (10 is 5 stars). Odd numbers aren't Airbnb stars, so they aren't guessed. */
export function hostawayStars(rating: unknown): number | null {
  const n = num(rating);
  return n !== null && Number.isInteger(n) && n >= 2 && n <= 10 && n % 2 === 0 ? n / 2 : null;
}

/** Null for anything that isn't a guest's published review of the stay. */
export function readHostawayReview(v: any): PmsReview | null {
  if (str(v?.type) !== "guest-to-host") return null;
  if (str(v?.status) && str(v?.status) !== "published") return null;
  if (num(v?.isCancelled) === 1) return null;
  const channel = hostawayChannel(v?.channelId);
  return {
    id: String(v?.id ?? ""),
    channel,
    listingId: str(v?.listingMapId),
    confirmationCode: airbnbCode(v?.externalReservationId, v?.channelReservationId),
    guestName: str(v?.guestName) ?? str(v?.reviewerName),
    rating: channel === "airbnb" ? hostawayStars(v?.rating) : null,
    comment: str(v?.publicReview) ?? "",
    privateNote: str(v?.privateFeedback),
    reviewDate: readTime(v?.submittedAt),
    replied: !!str(v?.revieweeResponse),
  };
}

/* ----------------------------------------------------------------- Guesty */

/** Guesty doesn't document where the Airbnb listing id sits: look in the Airbnb integration's known fields. */
export function guestyAirbnbId(l: any): string | null {
  for (const i of arr(l?.integrations)) {
    if (!/airbnb/i.test(str(i?.platform) ?? "")) continue;
    const candidates = [
      i?.externalListingId,
      i?.id,
      ...arr(i?.externalListingIds),
      ...arr(i?.fetchRequests).flatMap((f: any) => arr(f?.externalListingIds)),
      ...arr(i?.listings).map((x: any) => (typeof x === "object" ? x?.id ?? x?.externalListingId : x)),
    ];
    const id = candidates.map((c) => str(c)).find((c) => c && /^\d{5,}$/.test(c));
    if (id) return id;
  }
  return null;
}

export function readGuestyListing(l: any): PmsListing {
  const address = obj(l?.address);
  const pub = obj(l?.publicDescription);
  return {
    id: String(l?._id ?? ""),
    name: str(l?.nickname) ?? str(l?.title) ?? "Unnamed listing",
    airbnbListingId: guestyAirbnbId(l),
    listingName: str(l?.title),
    description: text(str(pub.summary), str(pub.space)),
    amenities: arr(l?.amenities).map((a) => str(a)).filter((a): a is string => !!a),
    propertyType: str(l?.propertyType),
    location: join(str(address.city), str(address.state), str(address.country)),
    guestCapacity: num(l?.accommodates),
    bedrooms: num(l?.bedrooms),
    bathrooms: num(l?.bathrooms),
    beds: num(l?.beds),
    rules: str(pub.houseRules),
    wifiName: null, // not in Guesty's listing data
    wifiPassword: null,
    doorCode: null, // never read out of free-text check-in notes
    checkInInfo: clock(l?.defaultCheckInTime) ? `Check-in from ${clock(l?.defaultCheckInTime)}` : null,
    checkoutInfo: clock(l?.defaultCheckOutTime) ? `Checkout by ${clock(l?.defaultCheckOutTime)}` : null,
  };
}

export function readGuestyReservation(r: any): PmsReservation {
  const channel = channelFromName(str(obj(r?.integration).platform) ?? str(r?.source));
  const status = (str(r?.status) ?? "").toLowerCase();
  return {
    id: String(r?._id ?? ""),
    channel,
    confirmationCode: channel === "airbnb" ? airbnbCode(r?.confirmationCode) : str(r?.confirmationCode),
    listingId: str(r?.listingId) ?? str(obj(r?.listing)._id),
    guestName: str(obj(r?.guest).fullName),
    guests: num(r?.guestsCount),
    checkIn: calendarDay(r?.checkInDateLocalized) ?? calendarDay(r?.checkIn),
    checkOut: calendarDay(r?.checkOutDateLocalized) ?? calendarDay(r?.checkOut),
    status: status === "confirmed" ? "booked" : /cancel/.test(status) ? "cancelled" : "other",
  };
}

/**
 * Guesty passes the channel's own review through as `rawReview` without
 * documenting it. For Airbnb we read Airbnb's field names; if they aren't
 * there the rating stays null and the review waits for a person.
 */
export function readGuestyReview(v: any): PmsReview | null {
  const raw = obj(v?.rawReview);
  const role = (str(raw.reviewer_role) ?? str(raw.role) ?? "").toLowerCase();
  if (role === "host") return null;
  const channel = channelFromName(v?.channelId);
  return {
    id: String(v?._id ?? ""),
    channel,
    listingId: str(v?.listingId),
    confirmationCode: airbnbCode(v?.externalReservationId, raw.reservation_confirmation_code),
    guestName: str(obj(raw.reviewer).first_name) ?? str(raw.reviewer_name),
    rating: channel === "airbnb" ? stars(raw.overall_rating ?? raw.rating) : null,
    comment: str(raw.public_review) ?? str(raw.comments) ?? "",
    privateNote: str(raw.private_feedback),
    reviewDate: readTime(raw.submitted_at ?? v?.createdAt),
    replied: !!str(raw.reviewee_response) || arr(v?.reviewReplies).some((r: any) => str(r?.status) === "COMPLETED"),
  };
}
