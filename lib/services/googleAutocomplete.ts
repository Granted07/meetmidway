import type { Point } from "../types";
import { fetchJsonWithTimeout, type UpstreamHttpError } from "../server/fetch";
import {
  googleAutocompleteBudget,
  googleAutocompleteCache,
  googlePlaceDetailsBudget,
  googlePlaceDetailsCache,
} from "../server/googleAutocompleteGuards";
import { logger } from "../server/logger";
import type { PlaceSuggestion } from "./geo-parse";

const AUTOCOMPLETE_URL = "https://places.googleapis.com/v1/places:autocomplete";
const BIAS_RADIUS_M = 50000; // the maximum Google accepts for a circle bias

type Prediction = {
  placeId?: unknown;
  text?: { text?: unknown };
  structuredFormat?: {
    mainText?: { text?: unknown };
    secondaryText?: { text?: unknown };
  };
};

const str = (value: unknown): string => (typeof value === "string" ? value : "");

function cacheKey(query: string, bias: Point | null): string {
  const where = bias ? `${bias.lat.toFixed(1)},${bias.lon.toFixed(1)}` : "none";
  return `${query.trim().toLowerCase().replace(/\s+/g, " ")}|${where}`;
}

// Google Places Autocomplete (New). Returns [] when Google is not configured,
// over budget, or failing, so the caller can fall back to another provider.
// Predictions carry no coordinates: those come from googlePlaceLocation().
export async function googleAutocomplete(
  query: string,
  bias: Point | null,
  sessionToken?: string
): Promise<PlaceSuggestion[]> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) return [];

  const key = cacheKey(query, bias);
  const cached = googleAutocompleteCache.get(key);
  if (cached) return cached;

  if (!(await googleAutocompleteBudget.tryConsume(1))) {
    logger.warn("google_autocomplete_budget_exhausted");
    return [];
  }

  const body: Record<string, unknown> = { input: query, languageCode: "en" };
  if (sessionToken) body.sessionToken = sessionToken;
  if (bias) {
    const center = { latitude: bias.lat, longitude: bias.lon };
    body.locationBias = { circle: { center, radius: BIAS_RADIUS_M } };
    body.origin = center;
  }

  try {
    const fetched = await fetchJsonWithTimeout(AUTOCOMPLETE_URL, {
      timeoutMs: 4000,
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey },
        body: JSON.stringify(body),
      },
    });

    const payload = fetched.data as { suggestions?: Array<{ placePrediction?: Prediction }> };
    const out: PlaceSuggestion[] = [];
    const seen = new Set<string>();

    for (const item of payload.suggestions ?? []) {
      const prediction = item.placePrediction;
      const placeId = str(prediction?.placeId);
      if (!prediction || !placeId || seen.has(placeId)) continue;
      seen.add(placeId);

      const full = str(prediction.text?.text);
      const primary = str(prediction.structuredFormat?.mainText?.text) || full;
      if (!primary) continue;
      const secondary = str(prediction.structuredFormat?.secondaryText?.text);

      out.push({
        id: `google-${placeId}`,
        primary,
        secondary,
        label: full || [primary, secondary].filter(Boolean).join(", "),
        lat: 0,
        lon: 0,
        placeId,
      });
    }

    const result = out.slice(0, 5);
    if (result.length) googleAutocompleteCache.set(key, result);
    return result;
  } catch (error) {
    const upstream = error as Partial<UpstreamHttpError>;
    logger.warn("google_autocomplete_failed", {
      upstreamStatus: upstream.status,
      errorMessage: (error instanceof Error ? error.message : String(error)).slice(0, 200),
    });
    return [];
  }
}

// Place Details (New), location only (Essentials SKU). Passing the same
// session token as the autocomplete requests lets Google bill them as one session.
export async function googlePlaceLocation(
  placeId: string,
  sessionToken?: string
): Promise<{ lat: number; lon: number } | null> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) return null;

  const cached = googlePlaceDetailsCache.get(placeId);
  if (cached) return cached;

  if (!(await googlePlaceDetailsBudget.tryConsume(1))) {
    logger.warn("google_place_details_budget_exhausted");
    return null;
  }

  const url = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`);
  if (sessionToken) url.searchParams.set("sessionToken", sessionToken);

  try {
    const fetched = await fetchJsonWithTimeout(url.toString(), {
      timeoutMs: 4000,
      init: { headers: { "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "id,location" } },
    });
    const place = fetched.data as { location?: { latitude?: unknown; longitude?: unknown } };
    const lat = place.location?.latitude;
    const lon = place.location?.longitude;
    if (typeof lat !== "number" || typeof lon !== "number") return null;

    const location = { lat, lon };
    googlePlaceDetailsCache.set(placeId, location);
    return location;
  } catch (error) {
    const upstream = error as Partial<UpstreamHttpError>;
    logger.warn("google_place_details_failed", {
      upstreamStatus: upstream.status,
      errorMessage: (error instanceof Error ? error.message : String(error)).slice(0, 200),
    });
    return null;
  }
}
