import { MemoryLruCache, MemorySlidingWindowLimit, ProviderBudget, cap } from "./guards";
import type { PlaceSuggestion } from "../services/geo-parse";

export const googleAutocompleteBudget = new ProviderBudget(
  "autocomplete", 2147483647, cap("GOOGLE_AUTOCOMPLETE_MONTHLY_CAP", 10000)
);
export const googlePlaceDetailsBudget = new ProviderBudget(
  "details", 2147483647, cap("GOOGLE_PLACE_DETAILS_MONTHLY_CAP", 8000)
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
