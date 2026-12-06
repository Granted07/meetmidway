import type { AmenityValue, Point, Venue } from "../types";
import { distanceMeters } from "../geo/geometry";
import { fetchJsonWithTimeout, type UpstreamHttpError } from "../server/fetch";
import { googlePlacesBudget, googlePlacesIpLimit } from "../server/guards";
import { logger } from "../server/logger";

const GOOGLE_TYPE_MAP: Record<AmenityValue, string[]> = {
  cafe: ["cafe"],
  restaurant: ["restaurant"],
  "cafe|restaurant": ["cafe", "restaurant"],
  "pub|bar": ["bar", "pub"],
  "library|community_centre": ["library", "community_center"],
};

// rating and userRatingCount bill as the Nearby Search Enterprise SKU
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
// Step 2 (only if step 1 finds fewer than 6): widen the area, nearest first.
const STEPS: SearchStep[] = [
  { radius: 4000, rank: "POPULARITY" },
  { radius: 12000, rank: "DISTANCE" },
];

type GooglePlace = {
  id?: unknown;
  displayName?: { text?: unknown };
  location?: { latitude?: unknown; longitude?: unknown };
  googleMapsUri?: unknown;
  rating?: unknown;
  userRatingCount?: unknown;
};

async function searchNearby(
  apiKey: string,
  seed: Point,
  amenities: AmenityValue,
  step: SearchStep
): Promise<Venue[]> {
  try {
    const fetched = await fetchJsonWithTimeout(
      "https://places.googleapis.com/v1/places:searchNearby",
      {
        timeoutMs: 8000,
        init: {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": apiKey,
            "X-Goog-FieldMask": FIELD_MASK,
          },
          body: JSON.stringify({
            includedTypes: GOOGLE_TYPE_MAP[amenities],
            maxResultCount: 20,
            rankPreference: step.rank,
            locationRestriction: {
              circle: {
                center: { latitude: seed.lat, longitude: seed.lon },
                radius: step.radius,
              },
            },
          }),
        },
      }
    );

    const payload = fetched.data as { places?: GooglePlace[] };

    return (payload.places ?? [])
      .map((place): Venue | null => {
        const name =
          typeof place.displayName?.text === "string" ? place.displayName.text.trim() : "";
        const lat =
          typeof place.location?.latitude === "number" ? place.location.latitude : null;
        const lon =
          typeof place.location?.longitude === "number" ? place.location.longitude : null;
        if (!name || lat === null || lon === null) return null;

        return {
          name,
          lat,
          lon,
          away: distanceMeters(seed, { lat, lon }),
          googlePlaceId: typeof place.id === "string" ? place.id : undefined,
          googleMapsUri:
            typeof place.googleMapsUri === "string" ? place.googleMapsUri : undefined,
          rating: typeof place.rating === "number" ? place.rating : undefined,
          ratingCount:
            typeof place.userRatingCount === "number" ? place.userRatingCount : undefined,
        };
      })
      .filter((venue): venue is Venue => venue !== null)
      .sort((a, b) => a.away - b.away)
      .slice(0, 20);
  } catch (error) {
    const upstream = error as Partial<UpstreamHttpError>;
    logger.warn("google_places_request_failed", {
      rank: step.rank,
      radius: step.radius,
      upstreamStatus: upstream.status,
      errorMessage: (error instanceof Error ? error.message : String(error)).slice(0, 200),
    });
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
    logger.warn("google_places_ip_limit", { ip });
    return [];
  }

  let best: Venue[] = [];
  for (const step of STEPS) {
    if (!googlePlacesBudget.tryConsume(1)) {
      logger.warn("google_places_budget_exhausted");
      break;
    }

    const venues = await searchNearby(apiKey, seed, amenities, step);
    if (venues.length > best.length) best = venues;
    if (venues.length >= 6) break;
  }

  logger.info("google_places_fetched", {
    count: best.length,
    rated: best.filter((venue) => typeof venue.rating === "number").length,
  });
  return best;
}