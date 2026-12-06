import type { AmenityValue, Point, Venue } from "../types";
import { distanceMeters } from "../geo/geometry";
import { ExternalApiError } from "../server/errors";
import { fetchJsonWithTimeout, type UpstreamHttpError } from "../server/fetch";
import { logger } from "../server/logger";
import { geoapifyBudget } from "../server/guards";
import { fetchGoogleVenues } from "./googlePlaces";

const RADII = [1500, 4000, 10000] as const;
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 100;

const CATEGORY_MAP: Record<AmenityValue, string> = {
  cafe: "catering.cafe",
  restaurant: "catering.restaurant",
  "cafe|restaurant": "catering.cafe,catering.restaurant",
  "pub|bar": "catering.pub,catering.bar",
  "library|community_centre": "education.library,activity.community_center",
};

type CacheEntry = {
  venues: Venue[];
  expiresAt: number;
};

const venueCache = new Map<string, CacheEntry>();

function roundCoordinate(value: number): string {
  return value.toFixed(3);
}

function getCacheKey(seed: Point, amenities: AmenityValue): string {
  return `${amenities}:${roundCoordinate(seed.lat)},${roundCoordinate(seed.lon)}`;
}

function getCachedVenue(key: string): Venue[] | null {
  const entry = venueCache.get(key);
  if (!entry) return null;

  if (entry.expiresAt <= Date.now()) {
    venueCache.delete(key);
    return null;
  }

  venueCache.delete(key);
  venueCache.set(key, entry);
  return entry.venues;
}

function cacheVenues(key: string, venues: Venue[]): void {
  venueCache.set(key, {
    venues,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  while (venueCache.size > CACHE_MAX_ENTRIES) {
    const oldestKey = venueCache.keys().next().value;
    if (typeof oldestKey !== "string") break;
    venueCache.delete(oldestKey);
  }
}

export async function fetchVenues(
  seed: Point,
  amenities: AmenityValue,
  ip = "local"
): Promise<Venue[]> {
  const googleVenues = await fetchGoogleVenues(seed, amenities, ip);
  if (googleVenues.length >= 6) {
    return googleVenues.slice(0, 20);
  }

  const cacheKey = getCacheKey(seed, amenities);

  const cached = getCachedVenue(cacheKey);
  if (cached) return cached;

  const apiKey = process.env.GEOAPIFY_API_KEY?.trim();
  if (!apiKey) {
    logger.error("GEOAPIFY_API_KEY is not set");
    throw new ExternalApiError("Venue search is not configured.", "Geoapify", 500);
  }

  const categories = CATEGORY_MAP[amenities];

  for (const radius of RADII) {
    const url = new URL("https://api.geoapify.com/v2/places");
    url.searchParams.set("categories", categories);
    url.searchParams.set("filter", `circle:${seed.lon},${seed.lat},${radius}`);
    url.searchParams.set("bias", `proximity:${seed.lon},${seed.lat}`);
    url.searchParams.set("limit", "30");
    url.searchParams.set("apiKey", apiKey);

    let data: unknown;
    try {
      const fetched = await fetchJsonWithTimeout(url.toString(), { timeoutMs: 20_000 });
      data = fetched.data;
    } catch (error) {
      if (error instanceof Error && error.message === "REQUEST_TIMEOUT") {
        throw new ExternalApiError(
          "Geoapify timed out while searching for venues.",
          "Geoapify",
          504
        );
      }

      if (error && typeof error === "object" && "status" in error && "upstreamMessage" in error) {
        const upstream = error as UpstreamHttpError;

        if (upstream.status === 401 || upstream.status === 403) {
          throw new ExternalApiError(
            "Geoapify API key is missing or invalid.",
            "Geoapify",
            502,
            upstream.status
          );
        }

        if (upstream.status === 429) {
          throw new ExternalApiError(
            "Geoapify daily limit reached. Try again later.",
            "Geoapify",
            429,
            upstream.status
          );
        }

        throw new ExternalApiError(
          `Geoapify request failed with status ${upstream.status}${upstream.upstreamMessage ? `: ${upstream.upstreamMessage}` : ""}`,
          "Geoapify",
          502,
          upstream.status
        );
      }

      throw new ExternalApiError(
        error instanceof Error ? error.message : "Geoapify is unavailable.",
        "Geoapify"
      );
    }

    const featureCollection = data as {
      features?: Array<{
        properties?: {
          name?: unknown;
          lat?: unknown;
          lon?: unknown;
        };
      }>;
    };

    const venues = (featureCollection.features ?? [])
      .map((feature) => {
        const properties = feature.properties;
        const name = typeof properties?.name === "string" ? properties.name.trim() : "";
        const lat = typeof properties?.lat === "number" ? properties.lat : null;
        const lon = typeof properties?.lon === "number" ? properties.lon : null;

        if (!name || lat === null || lon === null) return null;

        const venue: Venue = {
          name,
          lat,
          lon,
          away: 0,
        };
        venue.away = distanceMeters(seed, venue);
        return venue;
      })
      .filter((venue): venue is Venue => venue !== null)
      .sort((a, b) => a.away - b.away);

    if (venues.length >= 6) {
      const nearest = venues.slice(0, 20);
      cacheVenues(cacheKey, nearest);
      return nearest;
    }

    if (radius === 10000) {
      const nearest = venues.slice(0, 20);
      cacheVenues(cacheKey, nearest);
      return nearest;
    }
  }

  return [];
}
