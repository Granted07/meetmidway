import type { AmenityValue, Point, Venue } from "../types";
import { VENUE_POOL_SIZE } from "../constants";
import { distanceMeters } from "../geo/geometry";
import { ExternalApiError } from "../server/errors";
import { fetchJsonWithTimeout, type UpstreamHttpError } from "../server/fetch";
import { fetchVenues as fetchOpenVenues } from "./overpass";
import { geoapifyBudget } from "../server/guards";
import { logger } from "../server/logger";
import { fetchGoogleTextVenues, fetchGoogleVenues } from "./googlePlaces";

const RADII = [1500, 4000, 10000] as const;
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 100;
// Fewer venues than this and the next search radius is tried.
const MIN_VENUES = 10;

const CATEGORY_MAP: Record<AmenityValue, string> = {
  cafe: "catering.cafe",
  restaurant: "catering.restaurant",
  park: "leisure.park",
  pub: "catering.pub,catering.bar",
  club: "adult.nightclub",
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

function toGeoapifyError(error: unknown): ExternalApiError {
  if (error instanceof Error && error.message === "REQUEST_TIMEOUT") {
    return new ExternalApiError("Geoapify timed out while searching for venues.", "Geoapify", 504);
  }

  if (error && typeof error === "object" && "status" in error && "upstreamMessage" in error) {
    const upstream = error as UpstreamHttpError;

    if (upstream.status === 401 || upstream.status === 403) {
      return new ExternalApiError(
        "Geoapify API key is missing or invalid.",
        "Geoapify",
        502,
        upstream.status
      );
    }

    if (upstream.status === 429) {
      return new ExternalApiError(
        "Geoapify daily limit reached. Try again later.",
        "Geoapify",
        429,
        upstream.status
      );
    }

    return new ExternalApiError(
      `Geoapify request failed with status ${upstream.status}${upstream.upstreamMessage ? `: ${upstream.upstreamMessage}` : ""}`,
      "Geoapify",
      502,
      upstream.status
    );
  }

  return new ExternalApiError(
    error instanceof Error ? error.message : "Geoapify is unavailable.",
    "Geoapify"
  );
}

async function fetchGeoapifyVenues(seed: Point, amenities: AmenityValue): Promise<Venue[]> {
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
    if (!(await geoapifyBudget.tryConsume())) {
      throw new ExternalApiError("Venue search has reached its daily limit. Try again later.", "Geoapify", 429);
    }
    const url = new URL("https://api.geoapify.com/v2/places");
    url.searchParams.set("categories", categories);
    url.searchParams.set("filter", `circle:${seed.lon},${seed.lat},${radius}`);
    url.searchParams.set("bias", `proximity:${seed.lon},${seed.lat}`);
    url.searchParams.set("limit", "50");
    url.searchParams.set("apiKey", apiKey);

    let data: unknown;
    try {
      const fetched = await fetchJsonWithTimeout(url.toString(), { timeoutMs: 20_000 });
      data = fetched.data;
    } catch (error) {
      throw toGeoapifyError(error);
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

    if (venues.length >= MIN_VENUES || radius === RADII[RADII.length - 1]) {
      const nearest = venues.slice(0, VENUE_POOL_SIZE);
      cacheVenues(cacheKey, nearest);
      return nearest;
    }
  }

  return [];
}

export async function fetchVenues(
  seed: Point,
  amenities: AmenityValue,
  ip = "local",
  customQuery = ""
): Promise<Venue[]> {
  // A filled custom search replaces the place type.
  if (customQuery) return fetchGoogleTextVenues(seed, customQuery, ip);

  const googleVenues = await fetchGoogleVenues(seed, amenities, ip);
  if (googleVenues.length >= MIN_VENUES) return googleVenues;

  if (!process.env.GEOAPIFY_API_KEY?.trim()) {
    if (googleVenues.length) return googleVenues;
    const key = "osm:" + getCacheKey(seed, amenities);
    const cached = getCachedVenue(key);
    if (cached) return cached;
    const venues = await fetchOpenVenues(seed, amenities);
    cacheVenues(key, venues);
    return venues;
  }

  try {
    const geoVenues = await fetchGeoapifyVenues(seed, amenities);
    return geoVenues.length > googleVenues.length ? geoVenues : googleVenues;
  } catch (error) {
    // Google found something, so a Geoapify failure shouldn't sink the search.
    if (googleVenues.length) {
      logger.warn("geoapify_topup_failed", {
        errorMessage: error instanceof Error ? error.message : String(error),
      });
      return googleVenues;
    }
    throw error;
  }
}
