import { Prisma, type IntegrationProvider } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { reviewFingerprint } from "@/lib/listing-health/csv";
import { computeCompletionPct } from "@/lib/services/property-knowledge";
import { advanceStays, linkPmsReview, upsertStayFromPms } from "@/lib/reviews/service";
import { syncPropertyToSheet } from "@/lib/google-sheets/sync";
import { connector, PmsError, type Credentials, type TokenStore } from "./clients";
import type { Channel, PmsListing, PmsProvider } from "./read";

// One client's PMS → Charlie HQ, read only. Everything lands on that client
// only (its listings, its stays, its reviews); the client is the wall.
//   listings     → Knowledge Base items, linked by Airbnb listing id. PMS
//                  details only fill fields that are empty.
//   reservations → Reviews pipeline stays (Airbnb only for now).
//   reviews      → Listing Health reviews (Airbnb only); unreadable ratings
//                  wait in the Review inbox.

export const PMS_PROVIDERS = ["GUESTY", "HOSTAWAY", "HOSPITABLE"] as const;
export type PmsIntegrationProvider = (typeof PMS_PROVIDERS)[number];
export const isPmsProvider = (p: string): p is PmsIntegrationProvider => (PMS_PROVIDERS as readonly string[]).includes(p);
export const pmsKey = (p: PmsIntegrationProvider) => p.toLowerCase() as PmsProvider;

const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export type SyncSummary = {
  at: string;
  listings: { linked: number; created: number; filled: number; noAirbnb: number };
  reservations: { created: number; updated: number; otherChannels: Partial<Record<Channel, number>>; skipped: number };
  reviews: { added: number; alreadyHad: number; needsPerson: number; otherChannels: number };
  error?: string;
};

/** Reads the saved keys. Never returned to the browser. */
export function readCredentials(provider: PmsIntegrationProvider, enc: string | null): Credentials | null {
  const raw = enc ? decryptSecret(enc) : null;
  if (!raw) return null;
  try {
    return { ...(JSON.parse(raw) as object), provider: pmsKey(provider) } as Credentials;
  } catch {
    return null;
  }
}

function tokenStore(integrationId: string): TokenStore {
  return {
    async read() {
      const row = await prisma.clientIntegration.findUnique({ where: { id: integrationId }, select: { accessTokenEnc: true, accessTokenExpiresAt: true } });
      const token = row?.accessTokenEnc ? decryptSecret(row.accessTokenEnc) : null;
      return token && row?.accessTokenExpiresAt ? { token, expiresAt: row.accessTokenExpiresAt } : null;
    },
    async save(token, expiresAt) {
      await prisma.clientIntegration.update({ where: { id: integrationId }, data: { accessTokenEnc: encryptSecret(token), accessTokenExpiresAt: expiresAt } });
    },
    async requests() {
      return (await prisma.clientIntegration.findUnique({ where: { id: integrationId }, select: { tokenRequestedAt: true } }))?.tokenRequestedAt ?? [];
    },
    async recordRequest(at) {
      const prev = await this.requests();
      const keep = [...prev.filter((d) => d.getTime() > at.getTime() - DAY), at].slice(-10);
      await prisma.clientIntegration.update({ where: { id: integrationId }, data: { tokenRequestedAt: keep } });
    },
  };
}

/** Checks a key before saving it: one listings call. */
export async function testCredentials(c: Credentials, integrationId: string) {
  const listings = await connector(c, tokenStore(integrationId)).listings();
  return { listings: listings.length, onAirbnb: listings.filter((l) => l.airbnbListingId).length };
}

/* --------------------------------------------------------------- listings */

const FILLABLE = ["listingName", "description", "propertyType", "location", "guestCapacity", "bedrooms", "bathrooms", "beds", "rules", "wifiName", "wifiPassword", "doorCode", "checkInInfo", "checkoutInfo"] as const;

/** Only the fields that are empty in Charlie HQ and known in the PMS. Pure. */
export function fillEmpty(current: Record<string, unknown>, from: PmsListing): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of FILLABLE) {
    const now = current[f];
    const next = from[f];
    const empty = now === null || now === undefined || (typeof now === "string" && !now.trim());
    if (empty && next !== null && next !== undefined && next !== "") out[f] = next;
  }
  if (Array.isArray(current.amenities) && current.amenities.length === 0 && from.amenities.length) out.amenities = from.amenities;
  return out;
}

async function syncListings(clientId: string, provider: PmsProvider, listings: PmsListing[], summary: SyncSummary) {
  const items = await prisma.propertyKnowledgeItem.findMany({ where: { clientId } });
  const map = new Map<string, string>(); // PMS listing id → Knowledge Base item id
  const touched: string[] = [];

  for (const l of listings) {
    if (!l.id) continue;
    let item =
      items.find((i) => i.pmsProvider === provider && i.pmsListingId === l.id) ??
      (l.airbnbListingId ? items.find((i) => i.airbnbListingId === l.airbnbListingId || i.airbnbUrl.includes(`/rooms/${l.airbnbListingId}`)) : undefined);

    if (!item && !l.airbnbListingId) {
      summary.listings.noAirbnb++;
      continue;
    }

    if (!item) {
      const base = {
        clientId,
        internalName: l.name.slice(0, 200),
        airbnbUrl: `https://www.airbnb.com/rooms/${l.airbnbListingId}`,
        airbnbListingId: l.airbnbListingId,
        pmsProvider: provider,
        pmsListingId: l.id,
        amenities: l.amenities,
        ...fillEmpty({ amenities: [] }, l),
      };
      try {
        item = await prisma.propertyKnowledgeItem.create({ data: { ...base, status: "NEEDS_REVIEW", completionPct: computeCompletionPct(base) } });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") continue; // a parallel sync made it
        throw err;
      }
      items.push(item);
      summary.listings.created++;
      touched.push(item.id);
      map.set(l.id, item.id);
      continue;
    }

    const data: Record<string, unknown> = fillEmpty(item as unknown as Record<string, unknown>, l);
    const linkFree = !item.pmsProvider && !items.some((i) => i.pmsProvider === provider && i.pmsListingId === l.id);
    if (linkFree) Object.assign(data, { pmsProvider: provider, pmsListingId: l.id });
    if (!item.airbnbListingId && l.airbnbListingId) data.airbnbListingId = l.airbnbListingId;
    const filled = Object.keys(data).filter((k) => !["pmsProvider", "pmsListingId", "airbnbListingId"].includes(k)).length;
    if (Object.keys(data).length) {
      const merged = { ...item, ...data };
      await prisma.propertyKnowledgeItem.update({ where: { id: item.id }, data: { ...data, completionPct: computeCompletionPct(merged as Record<string, unknown>) } });
      Object.assign(item, data);
      if (filled) {
        summary.listings.filled++;
        touched.push(item.id);
      }
    }
    if (linkFree || (item.pmsProvider === provider && item.pmsListingId === l.id)) summary.listings.linked++;
    map.set(l.id, item.id);
  }

  // Changed details go to the client's Google Sheet like any other edit.
  for (const id of touched) syncPropertyToSheet(id, "PMS_SYNC").catch(() => {});
  return map;
}

/* ------------------------------------------------------------------- sync */

/**
 * Syncs one client's PMS. `first` reads a year of reviews; later syncs read
 * the last 30 days of checkouts and reviews since the previous sync (with a
 * week of overlap, since reviews can be published late).
 */
export async function syncClientPms(integrationId: string, now = new Date()): Promise<SyncSummary> {
  const integration = await prisma.clientIntegration.findUnique({ where: { id: integrationId }, include: { client: { select: { id: true, teamId: true, active: true } } } });
  if (!integration || !isPmsProvider(integration.provider)) throw new PmsError("This tool can't sync.");
  const creds = readCredentials(integration.provider, integration.credentialsEnc);
  if (!creds) throw new PmsError("No key saved. Connect again.");
  const { teamId, id: clientId } = integration.client;
  const provider = pmsKey(integration.provider);

  const summary: SyncSummary = {
    at: now.toISOString(),
    listings: { linked: 0, created: 0, filled: 0, noAirbnb: 0 },
    reservations: { created: 0, updated: 0, otherChannels: {}, skipped: 0 },
    reviews: { added: 0, alreadyHad: 0, needsPerson: 0, otherChannels: 0 },
  };

  try {
    const conn = connector(creds, tokenStore(integration.id));
    const window = {
      reservationsFrom: isoDay(new Date(now.getTime() - 30 * DAY)),
      reviewsFrom: isoDay(integration.lastSyncedAt ? new Date(integration.lastSyncedAt.getTime() - 7 * DAY) : new Date(now.getTime() - 365 * DAY)),
    };

    const listings = await conn.listings();
    const map = await syncListings(clientId, provider, listings, summary);
    const linkedIds = [...map.keys()];

    for (const r of await conn.reservations(window, linkedIds)) {
      if (r.channel !== "airbnb") {
        summary.reservations.otherChannels[r.channel] = (summary.reservations.otherChannels[r.channel] ?? 0) + 1;
        continue;
      }
      const propertyId = r.listingId ? map.get(r.listingId) : undefined;
      if (r.status === "other" || !r.confirmationCode || !propertyId) {
        summary.reservations.skipped++;
        continue;
      }
      const result = await upsertStayFromPms(teamId, {
        provider,
        reservationId: r.id,
        confirmationCode: r.confirmationCode,
        propertyId,
        guestName: r.guestName,
        guests: r.guests,
        checkIn: r.checkIn,
        checkOut: r.checkOut,
        cancelled: r.status === "cancelled",
      });
      if (result === "created") summary.reservations.created++;
      if (result === "updated") summary.reservations.updated++;
    }
    await advanceStays(teamId, now);

    const actorId = integration.connectedById ?? (await prisma.user.findFirst({ where: { teamId, role: "ADMIN", active: true }, select: { id: true } }))?.id;
    for (const v of await conn.reviews(window, linkedIds)) {
      const propertyId = v.listingId ? map.get(v.listingId) : undefined;
      if (v.channel !== "airbnb") {
        summary.reviews.otherChannels++;
        continue;
      }
      if (!propertyId || !v.id) continue;
      const externalId = `${provider}:${v.id}`;
      if (await prisma.listingReview.findFirst({ where: { propertyId, externalId }, select: { id: true } })) {
        summary.reviews.alreadyHad++;
        continue;
      }
      // Already here from email sync, CSV or paste: same listing, same words.
      const text = v.comment.replace(/\s+/g, " ").trim();
      if (text) {
        const same = (await prisma.listingReview.findMany({ where: { propertyId, externalId: null }, select: { id: true, comment: true } })).find(
          (x) => x.comment.replace(/\s+/g, " ").trim() === text,
        );
        if (same) {
          await prisma.listingReview.update({ where: { id: same.id }, data: { externalId } });
          summary.reviews.alreadyHad++;
          continue;
        }
      }
      if (v.rating === null || !actorId) {
        const inboxId = `pms:${externalId}`;
        if (await prisma.reviewInboxItem.findFirst({ where: { teamId, externalId: inboxId }, select: { id: true } })) continue; // already waiting
        const listing = listings.find((l) => l.id === v.listingId);
        await prisma.reviewInboxItem
          .create({
            data: {
              teamId,
              externalId: inboxId,
              subject: `${provider[0].toUpperCase()}${provider.slice(1)} review${listing ? ` · ${listing.name}` : ""}`.slice(0, 500),
              fromAddress: provider,
              receivedAt: v.reviewDate ?? now,
              body: v.comment,
              status: "NEEDS_REVIEW",
              kind: "GUEST_REVIEW",
              propertyId,
              parsed: { guestName: v.guestName, rating: null, comment: v.comment, listingRef: listing?.airbnbListingId ?? null },
            },
          })
          .then(() => summary.reviews.needsPerson++)
          .catch((err) => {
            if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
          });
        continue;
      }
      const fingerprint = reviewFingerprint({ rating: v.rating, comment: v.comment, reviewDate: v.reviewDate });
      let saved;
      try {
        saved = await prisma.listingReview.create({
          data: {
            propertyId,
            source: integration.provider,
            rating: v.rating,
            comment: v.comment,
            guestName: v.guestName,
            privateNote: v.privateNote,
            reviewDate: v.reviewDate,
            fingerprint,
            externalId,
            respondedAt: v.replied ? v.reviewDate ?? now : null,
            createdById: actorId,
          },
        });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          summary.reviews.alreadyHad++;
          continue;
        }
        throw err;
      }
      summary.reviews.added++;
      await linkPmsReview(teamId, { id: saved.id, propertyId, guestName: v.guestName, rating: v.rating, reviewDate: v.reviewDate, respondedAt: saved.respondedAt }, v.confirmationCode);
    }

    await prisma.clientIntegration.update({
      where: { id: integration.id },
      data: { status: "CONNECTED", lastSyncedAt: now, lastCheckedAt: now, lastError: null, lastSyncSummary: summary as unknown as Prisma.InputJsonValue },
    });
    return summary;
  } catch (err) {
    const message = err instanceof PmsError ? err.message : "The sync stopped on an unexpected error. Try again, and tell an admin if it keeps happening.";
    if (!(err instanceof PmsError)) console.error("PMS sync failed", integration.provider, err);
    summary.error = message;
    await prisma.clientIntegration.update({
      where: { id: integration.id },
      data: { status: "ERROR", lastCheckedAt: now, lastError: message, lastSyncSummary: summary as unknown as Prisma.InputJsonValue },
    });
    throw new PmsError(message);
  }
}

/** For the daily cron: the connections synced longest ago first, within a time budget. */
export async function syncDuePms(budgetMs: number, now = new Date()) {
  const started = Date.now();
  const due = await prisma.clientIntegration.findMany({
    where: { provider: { in: [...PMS_PROVIDERS] as IntegrationProvider[] }, credentialsEnc: { not: null }, client: { active: true } },
    orderBy: { lastSyncedAt: { sort: "asc", nulls: "first" } },
    select: { id: true },
  });
  const done: { id: string; ok: boolean }[] = [];
  for (const d of due) {
    if (Date.now() - started > budgetMs) break;
    try {
      await syncClientPms(d.id, now);
      done.push({ id: d.id, ok: true });
    } catch {
      done.push({ id: d.id, ok: false });
    }
  }
  return { due: due.length, done };
}
