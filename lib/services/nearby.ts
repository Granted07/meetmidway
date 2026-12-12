import type { Suggestion } from "../types";
import { fetchJsonWithTimeout, USER_AGENT } from "../server/fetch";
import { geoapifyBudget } from "../server/guards";
import { logger } from "../server/logger";
import { parsePlaces } from "./geo-parse";

const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; suggestions: Suggestion[] }>();

const CATEGORIES = [
  "catering.cafe",
  "catering.restaurant",
  "public_transport.subway",
  "public_transport.train",
  "tourism.attraction",
  "commercial.shopping_mall",
  "leisure.park",
].join(",");

export async function nearbyPlaces(lat: number, lon: number): Promise<Suggestion[]> {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.suggestions;

  let suggestions: Suggestion[] = [];
  const apiKey = process.env.GEOAPIFY_API_KEY?.trim();

  if (apiKey && (await geoapifyBudget.tryConsume(1))) {
    const url = new URL("https://api.geoapify.com/v2/places");
    url.searchParams.set("categories", CATEGORIES);
    url.searchParams.set("filter", `circle:${lon},${lat},2500`);
    url.searchParams.set("bias", `proximity:${lon},${lat}`);
    url.searchParams.set("limit", "10");
    url.searchParams.set("lang", "en");
    url.searchParams.set("apiKey", apiKey);
    try {
      const fetched = await fetchJsonWithTimeout(url.toString(), {
        timeoutMs: 4000,
        init: { headers: { "User-Agent": USER_AGENT } },
      });
      suggestions = parsePlaces(fetched.data, 5);
    } catch (error) {
      logger.warn("geoapify_nearby_failed", {
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (!suggestions.length) {
    const url = new URL("https://photon.komoot.io/reverse");
    url.searchParams.set("lat", String(lat));
    url.searchParams.set("lon", String(lon));
    url.searchParams.set("radius", "2");
    url.searchParams.set("limit", "10");
    try {
      const fetched = await fetchJsonWithTimeout(url.toString(), {
        timeoutMs: 4000,
        init: { headers: { "User-Agent": USER_AGENT } },
      });
      suggestions = parsePlaces(fetched.data, 5);
    } catch (error) {
      logger.warn("photon_nearby_failed", {
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (suggestions.length) {
    if (cache.size >= 100) cache.delete(cache.keys().next().value as string);
    cache.set(key, { at: Date.now(), suggestions });
  }
  return suggestions;
}
