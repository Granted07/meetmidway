import { MemoryLruCache, MemorySlidingWindowLimit, UtcMonthlyBudget } from "./guards";
import type { PlaceSuggestion } from "../services/geo-parse";

function parseCap(name: string, fallback: number): number {
  const configured = Number.parseInt(process.env[name] ?? String(fallback), 10);
  return Number.isFinite(configured) && configured >= 0 ? configured : fallback;
}

// Address suggestions (Places API New: Autocomplete) and the follow-up lookup
// that turns a picked suggestion into coordinates (Place Details, location only).
export const googleAutocompleteBudget = new UtcMonthlyBudget(
  parseCap("GOOGLE_AUTOCOMPLETE_MONTHLY_CAP", 10000)
);
export const googlePlaceDetailsBudget = new UtcMonthlyBudget(
  parseCap("GOOGLE_PLACE_DETAILS_MONTHLY_CAP", 8000)
);

export const googleAutocompleteCache = new MemoryLruCache<string, PlaceSuggestion[]>(
  60 * 60 * 1000,
  500
);
export const googlePlaceDetailsCache = new MemoryLruCache<string, { lat: number; lon: number }>(
  24 * 60 * 60 * 1000,
  500
);

export const googlePlaceIpLimit = new MemorySlidingWindowLimit(30, 60 * 1000);
