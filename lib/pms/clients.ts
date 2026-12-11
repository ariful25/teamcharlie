import {
  readGuestyListing,
  readGuestyReservation,
  readGuestyReview,
  readHospitableListing,
  readHospitableReservation,
  readHospitableReview,
  readHostawayListing,
  readHostawayReservation,
  readHostawayReview,
  type PmsListing,
  type PmsProvider,
  type PmsReservation,
  type PmsReview,
} from "./read";

// Read-only connections to a client's own PMS. Server-only: keys never leave
// the server. Every call is a GET except the logins themselves. Rules from
// the providers' docs:
// - Guesty: login token lasts 24 hours and only 5 may be requested per key
//   per 24 hours, so the token is saved and reused (TokenStore). 15 requests
//   a second, 120 a minute; 429 carries Retry-After in seconds.
// - Hostaway: token from /v1/accessTokens lasts months; 403 means it expired.
//   429 carries X-RateLimit-Retry-After as a Unix time.
// - Hospitable: a Personal Access Token the client creates (read only), sent
//   as a Bearer token. Lasts a year.

export type Credentials =
  | { provider: "guesty"; clientId: string; clientSecret: string }
  | { provider: "hostaway"; accountId: string; apiKey: string }
  | { provider: "hospitable"; token: string };

export type TokenStore = {
  read(): Promise<{ token: string; expiresAt: Date } | null>;
  save(token: string, expiresAt: Date): Promise<void>;
  /** When logins were requested (Guesty's daily limit). */
  requests(): Promise<Date[]>;
  recordRequest(at: Date): Promise<void>;
};

export class PmsError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "PmsError";
  }
}

const LABEL: Record<PmsProvider, string> = { guesty: "Guesty", hostaway: "Hostaway", hospitable: "Hospitable" };
const REAL_BASE: Record<PmsProvider, string> = {
  guesty: "https://open-api.guesty.com",
  hostaway: "https://api.hostaway.com",
  hospitable: "https://public.api.hospitable.com",
};

/** Tests point every provider at a local fake (never on Vercel). */
function base(provider: PmsProvider) {
  const fake = process.env.PMS_FAKE_BASE_URL;
  if (fake && !process.env.VERCEL && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(fake)) return `${fake}/${provider}`;
  return REAL_BASE[provider];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** How long to wait after a 429, from whichever header the provider sends. Capped at 10 s. */
export function retryDelay(headers: Headers, now = Date.now()): number {
  const seconds = Number(headers.get("retry-after"));
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000, 10_000);
  const at = Number(headers.get("x-ratelimit-retry-after"));
  if (Number.isFinite(at) && at > 1e9) return Math.min(Math.max(at * 1000 - now, 500), 10_000);
  return 2000;
}

async function http(provider: PmsProvider, url: string, init: RequestInit = {}): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000), cache: "no-store" });
    } catch {
      throw new PmsError(`${LABEL[provider]} didn't answer. Try again in a minute.`);
    }
    if (res.status === 429 && attempt < 2) {
      await sleep(retryDelay(res.headers));
      continue;
    }
    return res;
  }
}

async function json(provider: PmsProvider, res: Response): Promise<any> {
  if (res.ok) return res.json().catch(() => {
    throw new PmsError(`${LABEL[provider]} sent something unreadable.`);
  });
  if (res.status === 401 || res.status === 403) throw new PmsError(`${LABEL[provider]} refused the key. Check it, or create a new one and connect again.`, res.status);
  if (res.status === 429) throw new PmsError(`${LABEL[provider]} is limiting requests right now. The next sync will continue.`, 429);
  throw new PmsError(`${LABEL[provider]} answered with an error (${res.status}).`, res.status);
}

/** The list inside a response, whichever wrapper the provider uses. */
export function listIn(body: any): any[] {
  if (Array.isArray(body)) return body;
  for (const key of ["results", "result", "data", "reviews", "items"]) {
    const v = body?.[key];
    if (Array.isArray(v)) return v;
    if (v && typeof v === "object") {
      const inner = listIn(v);
      if (inner.length || Array.isArray(v.data) || Array.isArray(v.results)) return inner;
    }
  }
  return [];
}

export type Window = { reservationsFrom: string; reviewsFrom: string };

export type Connector = {
  listings(): Promise<PmsListing[]>;
  reservations(w: Window, listingIds: string[]): Promise<PmsReservation[]>;
  reviews(w: Window, listingIds: string[]): Promise<PmsReview[]>;
};

const MAX_PAGES = 50;

/* ----------------------------------------------------------------- Guesty */

const GUESTY_DAILY_LOGINS = 5;

function guesty(c: Extract<Credentials, { provider: "guesty" }>, store: TokenStore): Connector {
  const root = base("guesty");

  async function token(force = false): Promise<string> {
    const saved = await store.read();
    // Reuse until an hour before it ends (Guesty's own advice).
    if (!force && saved && saved.expiresAt.getTime() - Date.now() > 60 * 60 * 1000) return saved.token;
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const recent = (await store.requests()).filter((d) => d.getTime() > dayAgo).sort((a, b) => a.getTime() - b.getTime());
    if (recent.length >= GUESTY_DAILY_LOGINS) {
      const free = new Date(recent[0].getTime() + 24 * 60 * 60 * 1000);
      throw new PmsError(`Guesty allows ${GUESTY_DAILY_LOGINS} logins a day for one key. The next one is possible after ${free.toISOString().slice(0, 16).replace("T", " ")} UTC.`);
    }
    await store.recordRequest(new Date());
    const res = await http("guesty", `${root}/oauth2/token`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", scope: "open-api", client_id: c.clientId, client_secret: c.clientSecret }),
    });
    const body = await json("guesty", res);
    if (!body?.access_token) throw new PmsError("Guesty didn't give a login token.");
    await store.save(body.access_token, new Date(Date.now() + (Number(body.expires_in) || 86_400) * 1000));
    return body.access_token;
  }

  async function get(path: string, params: Record<string, string>): Promise<any> {
    const url = `${root}${path}?${new URLSearchParams(params)}`;
    let res = await http("guesty", url, { headers: { Accept: "application/json", Authorization: `Bearer ${await token()}` } });
    // An expired token answers 401 or 403 (the docs say both): log in once more.
    if (res.status === 401 || res.status === 403) res = await http("guesty", url, { headers: { Accept: "application/json", Authorization: `Bearer ${await token(true)}` } });
    return json("guesty", res);
  }

  async function pages(path: string, params: Record<string, string>) {
    const all: any[] = [];
    for (let page = 0, skip = 0; page < MAX_PAGES; page++, skip += 100) {
      const rows = listIn(await get(path, { ...params, limit: "100", skip: String(skip) }));
      all.push(...rows);
      if (rows.length < 100) break;
    }
    return all;
  }

  return {
    async listings() {
      return (await pages("/v1/listings", { fields: "_id nickname title accommodates bedrooms bathrooms beds amenities address publicDescription defaultCheckInTime defaultCheckOutTime integrations.platform integrations.externalListingId integrations.fetchRequests" })).map(readGuestyListing);
    },
    async reservations(w) {
      // GET /v1/reservations is documented until March 2027; its replacement
      // (reservations-v3/search) has no guest names.
      const filters = JSON.stringify([{ field: "checkOut", operator: "$gt", value: `${w.reservationsFrom}T00:00:00.000Z` }]);
      const fields = "_id confirmationCode status checkInDateLocalized checkOutDateLocalized checkIn checkOut listingId guest.fullName guestsCount source integration.platform";
      return (await pages("/v1/reservations", { filters, fields, sort: "checkIn" })).map(readGuestyReservation);
    },
    async reviews(w) {
      const rows = await pages("/v1/reviews", { channelId: "airbnb2", startDate: `${w.reviewsFrom}T00:00:00.000Z` });
      return rows.map(readGuestyReview).filter((r): r is PmsReview => !!r);
    },
  };
}

/* --------------------------------------------------------------- Hostaway */

function hostaway(c: Extract<Credentials, { provider: "hostaway" }>, store: TokenStore): Connector {
  const root = base("hostaway");

  async function token(force = false): Promise<string> {
    const saved = await store.read();
    if (!force && saved && saved.expiresAt.getTime() > Date.now() + 60_000) return saved.token;
    await store.recordRequest(new Date());
    const res = await http("hostaway", `${root}/v1/accessTokens`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "Cache-control": "no-cache" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: c.accountId, client_secret: c.apiKey, scope: "general" }),
    });
    const body = await json("hostaway", res);
    if (!body?.access_token) throw new PmsError("Hostaway didn't give a login token.");
    await store.save(body.access_token, new Date(Date.now() + (Number(body.expires_in) || 30 * 86_400) * 1000));
    await sleep(1100); // "wait at least 1 second before making API calls using a newly issued token"
    return body.access_token;
  }

  async function get(path: string, params: Record<string, string | string[]>): Promise<any> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) for (const x of Array.isArray(v) ? v : [v]) qs.append(k, x);
    const url = `${root}${path}?${qs}`;
    let res = await http("hostaway", url, { headers: { Authorization: `Bearer ${await token()}`, "Cache-control": "no-cache" } });
    if (res.status === 403 || res.status === 401) res = await http("hostaway", url, { headers: { Authorization: `Bearer ${await token(true)}`, "Cache-control": "no-cache" } });
    return json("hostaway", res);
  }

  return {
    async listings() {
      const all: any[] = [];
      for (let page = 0; page < MAX_PAGES; page++) {
        const rows = listIn(await get("/v1/listings", { limit: "100", offset: String(page * 100) }));
        all.push(...rows);
        if (rows.length < 100) break;
      }
      return all.map(readHostawayListing);
    },
    async reservations(w) {
      const all: any[] = [];
      let afterId: string | null = null;
      for (let page = 0; page < MAX_PAGES; page++) {
        const rows = listIn(await get("/v1/reservations", { departureStartDate: w.reservationsFrom, limit: "100", ...(afterId ? { afterId } : {}) }));
        all.push(...rows);
        if (rows.length < 100) break;
        afterId = String(rows[rows.length - 1]?.id ?? "");
        if (!afterId) break;
      }
      return all.map(readHostawayReservation);
    },
    async reviews(w) {
      const all: any[] = [];
      for (let page = 0; page < MAX_PAGES; page++) {
        const rows = listIn(
          await get("/v1/reviews", { type: "guest-to-host", "statuses[]": ["published"], submittedAtStart: w.reviewsFrom, limit: "500", offset: String(page * 500) })
        );
        all.push(...rows);
        if (rows.length < 500) break;
      }
      return all.map(readHostawayReview).filter((r): r is PmsReview => !!r);
    },
  };
}

/* ------------------------------------------------------------- Hospitable */

function hospitable(c: Extract<Credentials, { provider: "hospitable" }>): Connector {
  const root = `${base("hospitable")}/v2`;

  async function get(path: string, params: Record<string, string | string[]>): Promise<any> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) for (const x of Array.isArray(v) ? v : [v]) qs.append(k, x);
    const res = await http("hospitable", `${root}${path}?${qs}`, { headers: { Accept: "application/json", Authorization: `Bearer ${c.token}` } });
    return json("hospitable", res);
  }

  async function pages(path: string, params: Record<string, string | string[]>, stop?: (rows: any[]) => boolean) {
    const all: any[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const body = await get(path, { ...params, per_page: "100", page: String(page) });
      const rows = listIn(body);
      all.push(...rows);
      const last = Number(body?.meta?.last_page);
      if (!rows.length || (Number.isFinite(last) && page >= last) || stop?.(rows)) break;
    }
    return all;
  }

  return {
    async listings() {
      return (await pages("/properties", { include: "listings,details" })).map(readHospitableListing);
    },
    async reservations(w, ids) {
      const out: PmsReservation[] = [];
      const until = new Date(Date.parse(`${w.reservationsFrom}T00:00:00Z`) + 540 * 86_400_000).toISOString().slice(0, 10);
      // One property per call: Hospitable's reservations carry no property id.
      for (const id of ids) {
        const rows = await pages("/reservations", { "properties[]": [id], start_date: w.reservationsFrom, end_date: until, date_query: "checkout", include: "guest" });
        out.push(...rows.map((r) => readHospitableReservation(r, id)));
      }
      return out;
    },
    async reviews(w, listingIds) {
      const out: PmsReview[] = [];
      const from = Date.parse(`${w.reviewsFrom}T00:00:00Z`);
      for (const id of listingIds) {
        // Newest first: stop paging once a page reaches past the window.
        const rows = await pages(`/properties/${encodeURIComponent(id)}/reviews`, { include: "reservation,guest" }, (page) =>
          page.some((r) => Date.parse(r?.reviewed_at) < from)
        );
        out.push(...rows.map((r) => readHospitableReview(r, id)).filter((r) => !r.reviewDate || r.reviewDate.getTime() >= from));
      }
      return out;
    },
  };
}

export function connector(c: Credentials, store: TokenStore): Connector {
  if (c.provider === "guesty") return guesty(c, store);
  if (c.provider === "hostaway") return hostaway(c, store);
  return hospitable(c);
}
