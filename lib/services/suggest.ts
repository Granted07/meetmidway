import type { Suggestion } from "../types";
import {
  fetchJsonWithTimeout,
  USER_AGENT,
  type UpstreamHttpError,
} from "../server/fetch";
import {
  geoapifyBudget,
  suggestionCache,
  suggestionCoalescer,
} from "../server/guards";
import { logger } from "../server/logger";
import { googleAutocomplete } from "./googleAutocomplete";
import { parsePlaces, type PlaceSuggestion } from "./geo-parse";

export type SuggestResult = {
  suggestions: Suggestion[];
  source: "google" | "geoapify" | "photon" | "none";
};

export type SuggestBias = { lat: number; lon: number } | null;
// Where the person is (from device location). Used to order the Geoapify/Photon
// fallback: same state, then same country, then the rest of the world.
export type SuggestRegion = { state?: string; countryCode?: string } | null;

const norm = (value?: string): string => (value ?? "").trim().toLowerCase();

function normalizeQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, " ");
}

function roundBias(value: number): string {
  return value.toFixed(1);
}

export function getSuggestionCacheKey(
  query: string,
  bias: SuggestBias,
  region: SuggestRegion = null
): string {
  const where = bias ? `${roundBias(bias.lat)},${roundBias(bias.lon)}` : "none";
  const area = region?.countryCode ? `${norm(region.countryCode)}/${norm(region.state)}` : "any";
  return `${normalizeQuery(query)}|${where}|${area}`;
}

// 0 = same state, 1 = same country, 2 = foreign.
function tier(place: PlaceSuggestion, region: SuggestRegion): number {
  if (!region?.countryCode) return 0;
  if (norm(place.countryCode) !== norm(region.countryCode)) return 2;
  if (!region.state || norm(place.state) === norm(region.state)) return 0;
  return 1;
}

// Stable sort: within a tier the provider's own (proximity-biased) order is kept.
function rankPlaces(places: PlaceSuggestion[], region: SuggestRegion): PlaceSuggestion[] {
  return places
    .map((place, index) => ({ place, index, rank: tier(place, region) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.place)
    .slice(0, 5);
}

async function geoapifyQuery(
  query: string,
  bias: SuggestBias,
  apiKey: string,
  limit: number,
  countryCode?: string
): Promise<PlaceSuggestion[]> {
  const url = new URL("https://api.geoapify.com/v1/geocode/autocomplete");
  url.searchParams.set("text", query);
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("lang", "en");
  url.searchParams.set("format", "json");
  if (bias) url.searchParams.set("bias", `proximity:${bias.lon},${bias.lat}`);
  if (countryCode) url.searchParams.set("filter", `countrycode:${norm(countryCode)}`);
  url.searchParams.set("apiKey", apiKey);

  try {
    const fetched = await fetchJsonWithTimeout(url.toString(), {
      timeoutMs: 4000,
      init: { headers: { "User-Agent": USER_AGENT } },
    });
    return parsePlaces(fetched.data, limit);
  } catch (error) {
    const upstreamStatus = error && typeof error === "object" && "status" in error
      ? (error as UpstreamHttpError).status
      : undefined;
    logger.warn("geoapify_suggestions_failed", {
      upstreamStatus,
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    return [];
  }
}

async function fetchGeoapify(
  query: string,
  bias: SuggestBias,
  region: SuggestRegion
): Promise<PlaceSuggestion[]> {
  const apiKey = process.env.GEOAPIFY_API_KEY?.trim();
  if (!apiKey) return [];

  const countryCode = region?.countryCode;
  // With a known country: one request limited to it (state/country matches),
  // one unrestricted request to fill in foreign results after them.
  if (countryCode && geoapifyBudget.tryConsume(2)) {
    const [local, anywhere] = await Promise.all([
      geoapifyQuery(query, bias, apiKey, 15, countryCode),
      geoapifyQuery(query, bias, apiKey, 6),
    ]);
    const known = new Set(local.map((place) => place.id));
    const foreign = anywhere.filter(
      (place) => !known.has(place.id) && norm(place.countryCode) !== norm(countryCode)
    );
    return rankPlaces([...local, ...foreign], region);
  }

  if (!geoapifyBudget.tryConsume(1)) return [];
  return rankPlaces(await geoapifyQuery(query, bias, apiKey, 15), region);
}

async function fetchPhoton(
  query: string,
  bias: SuggestBias,
  region: SuggestRegion
): Promise<PlaceSuggestion[]> {
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "15");
  url.searchParams.set("lang", "en");
  if (bias) {
    url.searchParams.set("lat", String(bias.lat));
    url.searchParams.set("lon", String(bias.lon));
  }

  try {
    const fetched = await fetchJsonWithTimeout(url.toString(), {
      timeoutMs: 4000,
      init: { headers: { "User-Agent": USER_AGENT } },
    });
    return rankPlaces(parsePlaces(fetched.data, 15), region);
  } catch (error) {
    logger.warn("photon_suggestions_failed", {
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    return [];
  }
}

// Google Places Autocomplete first; Geoapify, then Photon, only when Google is
// not configured, over its monthly cap, or returns nothing.
export async function suggest(
  query: string,
  bias: SuggestBias,
  region: SuggestRegion = null,
  sessionToken?: string
): Promise<SuggestResult> {
  const cacheKey = getSuggestionCacheKey(query, bias, region);

  return suggestionCoalescer.run(cacheKey, async () => {
    const google = await googleAutocomplete(query, bias, sessionToken);
    if (google.length) {
      logger.info("suggestions_fetched", { source: "google", count: google.length, cacheKey });
      return { suggestions: google, source: "google" } as SuggestResult;
    }

    const cached = suggestionCache.get(cacheKey);
    if (cached) {
      logger.info("suggestion_cache_hit", { cacheKey, source: cached.source });
      return cached as SuggestResult;
    }

    const geoapify = await fetchGeoapify(query, bias, region);
    if (geoapify.length) {
      suggestionCache.set(cacheKey, { suggestions: geoapify, source: "geoapify" });
      logger.info("suggestions_fetched", { source: "geoapify", count: geoapify.length, cacheKey });
      return { suggestions: geoapify, source: "geoapify" } as SuggestResult;
    }

    const photon = await fetchPhoton(query, bias, region);
    if (photon.length) {
      suggestionCache.set(cacheKey, { suggestions: photon, source: "photon" });
      logger.info("suggestions_fetched", { source: "photon", count: photon.length, cacheKey });
      return { suggestions: photon, source: "photon" } as SuggestResult;
    }

    logger.info("suggestions_empty", { cacheKey });
    return { suggestions: [], source: "none" } as SuggestResult;
  });
}
