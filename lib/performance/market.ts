// Where competitor numbers will come from. Nothing is connected yet: our own
// figures are exact (booking emails + calendar export), the market's would be
// a provider's estimate (AirDNA, PriceLabs…). Airbnb is never scraped for them.
//
// To connect one: implement MarketSource (one call per listing and range,
// cached by the provider's own refresh rate) and return it from
// marketSource(). The dashboard already shows a market column per listing.

import type { DayRange } from "./calc";

export type MarketListing = { id: string; airbnbListingId: string | null; location: string | null; bedrooms: number | null; guestCapacity: number | null };

export type MarketBenchmark = {
  occupancy: number | null; // 0 to 1
  avgRateCents: number | null;
  currency: string;
  /** How many comparable listings the figure is based on. */
  compCount: number;
  source: string;
  asOf: Date;
};

export interface MarketSource {
  name: string;
  benchmarks(listings: MarketListing[], range: DayRange): Promise<Map<string, MarketBenchmark>>;
}

export function marketSource(): MarketSource | null {
  return null;
}
