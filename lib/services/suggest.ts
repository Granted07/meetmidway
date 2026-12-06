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

export type SuggestResult = {
  suggestions: Suggestion[];
  source: "geoapify" | "photon" | "none";
};

export type SuggestBias = { lat: number; lon: number } | null;

function normalizeQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, " ");
}

function roundBias(value: number): string {
  return value.toFixed(1);
}

export function getSuggestionCacheKey(
  query: string,
  bias: SuggestBias
): string {
  return `${normalizeQuery(query)}|${bias ? `${roundBias(bias.lat)},${roundBias(bias.lon)}` : "none"}`;
}

function geoapifySuggestions(data: unknown): Suggestion[] {
  const parsed = data as {
    results?: Array<{
      place_id?: unknown;
      formatted?: unknown;
      address_line1?: unknown;
      address_line2?: unknown;
      lat?: unknown;
      lon?: unknown;
    }>;
  };

  return (parsed.results ?? [])
    .map((result, index) => {
      const lat = typeof result.lat === "number" ? result.lat : null;
      const lon = typeof result.lon === "number" ? result.lon : null;
      const formatted = typeof result.formatted === "string" ? result.formatted : "";
      const primary = typeof result.address_line1 === "string"
        ? result.address_line1
        : formatted;
      const secondary = typeof result.address_line2 === "string"
        ? result.address_line2
        : "";

      if (!primary || lat === null || lon === null) return null;

      return {
        id: typeof result.place_id === "string"
          ? result.place_id
          : `geoapify-${index}-${lat}-${lon}-${primary}`,
        primary,
        secondary,
        label: formatted || [primary, secondary].filter(Boolean).join(", "),
        lat,
        lon,
      } satisfies Suggestion;
    })
    .filter((item): item is Suggestion => item !== null)
    .slice(0, 5);
}

async function fetchGeoapify(query: string, bias: SuggestBias): Promise<Suggestion[]> {
  const apiKey = process.env.GEOAPIFY_API_KEY?.trim();
  if (!apiKey || !geoapifyBudget.tryConsume(1)) return [];

  const url = new URL("https://api.geoapify.com/v1/geocode/autocomplete");
  url.searchParams.set("text", query);
  url.searchParams.set("limit", "5");
  url.searchParams.set("lang", "en");
  url.searchParams.set("format", "json");
  if (bias) {
    url.searchParams.set("bias", `proximity:${bias.lon},${bias.lat}`);
  }
  url.searchParams.set("apiKey", apiKey);

  try {
    const fetched = await fetchJsonWithTimeout(url.toString(), {
      timeoutMs: 4000,
      init: { headers: { "User-Agent": USER_AGENT } },
    });
    return geoapifySuggestions(fetched.data);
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

function photonSuggestions(data: unknown): Suggestion[] {
  const parsed = data as {
    features?: Array<{
      geometry?: { coordinates?: unknown };
      properties?: {
        name?: unknown;
        street?: unknown;
        housenumber?: unknown;
        city?: unknown;
        state?: unknown;
        postcode?: unknown;
        country?: unknown;
        osm_id?: unknown;
      };
    }>;
  };

  return (parsed.features ?? [])
    .map((feature, index) => {
      const coordinates = feature.geometry?.coordinates;
      if (!Array.isArray(coordinates) || coordinates.length < 2) return null;

      const lon = typeof coordinates[0] === "number" ? coordinates[0] : null;
      const lat = typeof coordinates[1] === "number" ? coordinates[1] : null;
      const properties = feature.properties ?? {};
      const name = typeof properties.name === "string" ? properties.name : "";
      const street = typeof properties.street === "string" ? properties.street : "";
      const housenumber = typeof properties.housenumber === "string"
        ? properties.housenumber
        : "";
      const city = typeof properties.city === "string" ? properties.city : "";
      const state = typeof properties.state === "string" ? properties.state : "";
      const postcode = typeof properties.postcode === "string" ? properties.postcode : "";
      const country = typeof properties.country === "string" ? properties.country : "";

      const primary = [housenumber, street].filter(Boolean).join(" ") || name;
      const secondaryParts = [city || name, state, postcode, country].filter(
        (part, partIndex, all) => part && all.indexOf(part) === partIndex
      );

      if (!primary || lat === null || lon === null) return null;

      const osmId = typeof properties.osm_id === "number"
        ? String(properties.osm_id)
        : String(index);

      return {
        id: `photon-${osmId}-${lat}-${lon}-${primary}`,
        primary,
        secondary: secondaryParts.join(", "),
        label: [primary, ...secondaryParts].join(", "),
        lat,
        lon,
      } satisfies Suggestion;
    })
    .filter((item): item is Suggestion => item !== null)
    .slice(0, 5);
}

async function fetchPhoton(query: string, bias: SuggestBias): Promise<Suggestion[]> {
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "5");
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
    return photonSuggestions(fetched.data);
  } catch (error) {
    logger.warn("photon_suggestions_failed", {
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    return [];
  }
}

export async function suggest(
  query: string,
  bias: SuggestBias
): Promise<SuggestResult> {
  const cacheKey = getSuggestionCacheKey(query, bias);
  const cached = suggestionCache.get(cacheKey);
  if (cached) {
    logger.info("suggestion_cache_hit", { cacheKey, source: cached.source });
    return cached;
  }

  return suggestionCoalescer.run(cacheKey, async () => {
    const geoapify = await fetchGeoapify(query, bias);
    if (geoapify.length) {
      suggestionCache.set(cacheKey, { suggestions: geoapify, source: "geoapify" });
      logger.info("suggestions_fetched", {
        source: "geoapify",
        count: geoapify.length,
        cacheKey,
      });
      return { suggestions: geoapify, source: "geoapify" };
    }

    const photon = await fetchPhoton(query, bias);
    if (photon.length) {
      suggestionCache.set(cacheKey, { suggestions: photon, source: "photon" });
      logger.info("suggestions_fetched", {
        source: "photon",
        count: photon.length,
        cacheKey,
      });
      return { suggestions: photon, source: "photon" };
    }

    logger.info("suggestions_empty", { cacheKey });
    return { suggestions: [], source: "none" };
  });
}
