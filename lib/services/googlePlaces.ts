import type { AmenityValue, Point, Venue } from "../types";
import { VENUE_POOL_SIZE } from "../constants";
import { distanceMeters } from "../geo/geometry";
import { AppError, ExternalApiError } from "../server/errors";
import { fetchJsonWithTimeout, type UpstreamHttpError } from "../server/fetch";
import {
  googlePlacesBudget,
  googlePlacesIpLimit,
  googleTextCache,
  googleTextSearchBudget,
  googleTextSearchIpLimit,
} from "../server/guards";
import { logger } from "../server/logger";

const GOOGLE_TYPE_MAP: Record<AmenityValue, string[]> = {
  cafe: ["cafe"],
  restaurant: ["restaurant"],
  park: ["park"],
  pub: ["pub", "bar"],
  club: ["night_club"],
};

// rating and userRatingCount bill as the Enterprise SKU
// (1,000 free requests/month, or 7,000 with India pricing).
const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.location",
  "places.googleMapsUri",
  "places.rating",
  "places.userRatingCount",
].join(",");

type SearchStep = { radius: number; rank: "POPULARITY" | "DISTANCE" };

// Step 1: the most popular places close to the middle point.
// Step 2 (only if the pool is still small): widen the area, nearest first.
const STEPS: SearchStep[] = [
  { radius: 4000, rank: "POPULARITY" },
  { radius: 12000, rank: "DISTANCE" },
];
const MIN_POOL = 16;

// Custom search: bias toward the middle, then drop anything too far away.
const TEXT_BIAS_RADIUS_M = 8000;
const TEXT_MAX_AWAY_M = 30000;

type GooglePlace = {
  id?: unknown;
  displayName?: { text?: unknown };
  location?: { latitude?: unknown; longitude?: unknown };
  googleMapsUri?: unknown;
  rating?: unknown;
  userRatingCount?: unknown;
};

function toVenue(place: GooglePlace, seed: Point): Venue | null {
  const name = typeof place.displayName?.text === "string" ? place.displayName.text.trim() : "";
  const lat = typeof place.location?.latitude === "number" ? place.location.latitude : null;
  const lon = typeof place.location?.longitude === "number" ? place.location.longitude : null;
  if (!name || lat === null || lon === null) return null;

  return {
    name,
    lat,
    lon,
    away: distanceMeters(seed, { lat, lon }),
    googlePlaceId: typeof place.id === "string" ? place.id : undefined,
    googleMapsUri: typeof place.googleMapsUri === "string" ? place.googleMapsUri : undefined,
    rating: typeof place.rating === "number" ? place.rating : undefined,
    ratingCount: typeof place.userRatingCount === "number" ? place.userRatingCount : undefined,
  };
}

const venueKey = (venue: Venue): string =>
  venue.googlePlaceId ?? `${venue.name}|${venue.lat}|${venue.lon}`;

function mergeVenues(base: Venue[], extra: Venue[]): Venue[] {
  const seen = new Set(base.map(venueKey));
  const merged = [...base];
  for (const venue of extra) {
    const key = venueKey(venue);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(venue);
  }
  return merged.sort((a, b) => a.away - b.away);
}

async function postPlaces(
  path: "searchNearby" | "searchText",
  apiKey: string,
  body: object,
  seed: Point,
  logContext: Record<string, unknown>
): Promise<Venue[]> {
  try {
    const fetched = await fetchJsonWithTimeout(`https://places.googleapis.com/v1/places:${path}`, {
      timeoutMs: 8000,
      init: {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask": FIELD_MASK,
        },
        body: JSON.stringify(body),
      },
    });

    const payload = fetched.data as { places?: GooglePlace[] };
    return (payload.places ?? [])
      .map((place) => toVenue(place, seed))
      .filter((venue): venue is Venue => venue !== null)
      .sort((a, b) => a.away - b.away);
  } catch (error) {
    const upstream = error as Partial<UpstreamHttpError>;
    logger.warn("google_places_request_failed", {
      path,
      ...logContext,
      upstreamStatus: upstream.status,
      errorMessage: (error instanceof Error ? error.message : String(error)).slice(0, 200),
    });
    if (path === "searchText") {
      throw new ExternalApiError("Place search is temporarily unavailable. Try again or choose a category.", "Google");
    }
    return [];
  }
}

export async function fetchGoogleVenues(
  seed: Point,
  amenities: AmenityValue,
  ip = "local"
): Promise<Venue[]> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) return [];

  if (!googlePlacesIpLimit.allow(ip)) {
    logger.warn("google_places_ip_limit");
    return [];
  }

  let pool: Venue[] = [];
  for (const step of STEPS) {
    if (!(await googlePlacesBudget.tryConsume(1))) {
      logger.warn("google_places_budget_exhausted");
      break;
    }

    const venues = await postPlaces(
      "searchNearby",
      apiKey,
      {
        includedTypes: GOOGLE_TYPE_MAP[amenities],
        maxResultCount: 20,
        rankPreference: step.rank,
        locationRestriction: {
          circle: {
            center: { latitude: seed.lat, longitude: seed.lon },
            radius: step.radius,
          },
        },
      },
      seed,
      { rank: step.rank, radius: step.radius }
    );

    pool = mergeVenues(pool, venues);
    if (pool.length >= MIN_POOL) break;
  }

  pool = pool.slice(0, VENUE_POOL_SIZE);
  logger.info("google_places_fetched", {
    count: pool.length,
    rated: pool.filter((venue) => typeof venue.rating === "number").length,
  });
  return pool;
}

// Free-text search ("board game cafe", "rooftop bar"). Only runs while the
// monthly free budget lasts; otherwise the person is asked to pick a place type.
export async function fetchGoogleTextVenues(
  seed: Point,
  query: string,
  ip = "local"
): Promise<Venue[]> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) {
    throw new AppError(
      "Custom search isn't available right now. Pick a place type instead.",
      "CUSTOM_SEARCH_UNAVAILABLE",
      503
    );
  }

  // Cached answers cost nothing, so they skip the limits below.
  const cacheKey = `${query.toLowerCase()}|${seed.lat.toFixed(2)},${seed.lon.toFixed(2)}`;
  const cached = googleTextCache.get(cacheKey);
  if (cached) return cached;

  if (!googleTextSearchIpLimit.allow(ip)) {
    logger.warn("google_text_search_ip_limit");
    throw new AppError(
      "Too many custom searches. Wait a minute or pick a place type.",
      "RATE_LIMITED",
      429
    );
  }

  if (!(await googleTextSearchBudget.tryConsume(1))) {
    logger.warn("google_text_search_budget_exhausted");
    throw new AppError(
      "Custom search has reached its free limit for this month. Pick a place type instead.",
      "CUSTOM_SEARCH_LIMIT",
      429
    );
  }

  const venues = (
    await postPlaces(
      "searchText",
      apiKey,
      {
        textQuery: query,
        pageSize: 20,
        locationBias: {
          circle: {
            center: { latitude: seed.lat, longitude: seed.lon },
            radius: TEXT_BIAS_RADIUS_M,
          },
        },
      },
      seed,
      {}
    )
  )
    .filter((venue) => venue.away <= TEXT_MAX_AWAY_M)
    .slice(0, VENUE_POOL_SIZE);

  logger.info("google_text_search_fetched", {
    count: venues.length,
  });
  if (venues.length) googleTextCache.set(cacheKey, venues);
  return venues;
}
