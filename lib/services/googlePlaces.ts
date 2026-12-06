import type { AmenityValue, Point, Venue } from "../types";
import { distanceMeters } from "../geo/geometry";
import { ExternalApiError } from "../server/errors";
import { fetchJsonWithTimeout, type UpstreamHttpError } from "../server/fetch";
import { googlePlacesBudget, googlePlacesIpLimit } from "../server/guards";
import { logger } from "../server/logger";

export type GoogleVenue = Venue & {
  googlePlaceId?: string;
  googleMapsUri?: string;
};

const GOOGLE_TYPE_MAP: Record<AmenityValue, string[]> = {
  cafe: ["cafe"],
  restaurant: ["restaurant"],
  "cafe|restaurant": ["cafe", "restaurant"],
  "pub|bar": ["bar", "pub"],
  "library|community_centre": ["library", "community_center"],
};

export async function fetchGoogleVenues(
  seed: Point,
  amenities: AmenityValue,
  ip = "local"
): Promise<GoogleVenue[]> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) return [];

  if (!googlePlacesIpLimit.allow(ip)) {
    logger.warn("google_places_ip_limit", { ip });
    return [];
  }

  if (!googlePlacesBudget.tryConsume(1)) {
    logger.warn("google_places_daily_budget_exhausted");
    return [];
  }

  const radius = 10000;
  const includedTypes = GOOGLE_TYPE_MAP[amenities];
  const body = {
    includedTypes,
    maxResultCount: 20,
    rankPreference: "DISTANCE",
    locationRestriction: {
      circle: {
        center: { latitude: seed.lat, longitude: seed.lon },
        radius,
      },
    },
  };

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
            "X-Goog-FieldMask": "places.id,places.displayName,places.location,places.googleMapsUri",
          },
          body: JSON.stringify(body),
        },
      }
    );

    if (!fetched.response.ok) {
      const upstream = fetched.data as UpstreamHttpError;
      logger.warn("google_places_request_failed", {
        upstreamStatus: upstream.status,
      });
      return [];
    }

    const payload = fetched.data as {
      places?: Array<{
        id?: unknown;
        displayName?: { text?: unknown };
        location?: { latitude?: unknown; longitude?: unknown };
        googleMapsUri?: unknown;
      }>;
    };

    return (payload.places ?? [])
      .map((place): GoogleVenue | null => {
        const name = typeof place.displayName?.text === "string"
          ? place.displayName.text.trim()
          : "";
        const lat = typeof place.location?.latitude === "number"
          ? place.location.latitude
          : null;
        const lon = typeof place.location?.longitude === "number"
          ? place.location.longitude
          : null;

        if (!name || lat === null || lon === null) return null;

        const venue: GoogleVenue = {
          name,
          lat,
          lon,
          away: distanceMeters(seed, { lat, lon }),
          googlePlaceId: typeof place.id === "string" ? place.id : undefined,
          googleMapsUri: typeof place.googleMapsUri === "string"
            ? place.googleMapsUri
            : undefined,
        };
        return venue;
      })
      .filter((venue): venue is GoogleVenue => venue !== null)
      .sort((a, b) => a.away - b.away)
      .slice(0, 20);
  } catch (error) {
    logger.warn("google_places_request_failed", {
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    return [];
  }
}
