import type { Suggestion } from "../types";
import { fetchJsonWithTimeout, USER_AGENT } from "../server/fetch";
import { geoapifyBudget } from "../server/guards";
import { logger } from "../server/logger";
import { parsePlaces } from "./geo-parse";

const cache = new Map<string, Suggestion | null>();

export async function reverseGeocode(lat: number, lon: number): Promise<Suggestion | null> {
  const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  if (cache.has(key)) return cache.get(key) ?? null;

  let place: Suggestion | null = null;
  const apiKey = process.env.GEOAPIFY_API_KEY?.trim();

  if (apiKey && (await geoapifyBudget.tryConsume(1))) {
    const url = new URL("https://api.geoapify.com/v1/geocode/reverse");
    url.searchParams.set("lat", String(lat));
    url.searchParams.set("lon", String(lon));
    url.searchParams.set("format", "json");
    url.searchParams.set("lang", "en");
    url.searchParams.set("apiKey", apiKey);
    try {
      const fetched = await fetchJsonWithTimeout(url.toString(), {
        timeoutMs: 4000,
        init: { headers: { "User-Agent": USER_AGENT } },
      });
      place = parsePlaces(fetched.data, 1)[0] ?? null;
    } catch (error) {
      logger.warn("geoapify_reverse_failed", {
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (!place) {
    const url = new URL("https://photon.komoot.io/reverse");
    url.searchParams.set("lat", String(lat));
    url.searchParams.set("lon", String(lon));
    url.searchParams.set("limit", "1");
    try {
      const fetched = await fetchJsonWithTimeout(url.toString(), {
        timeoutMs: 4000,
        init: { headers: { "User-Agent": USER_AGENT } },
      });
      place = parsePlaces(fetched.data, 1)[0] ?? null;
    } catch (error) {
      logger.warn("photon_reverse_failed", {
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (place) {
    if (cache.size >= 200) cache.delete(cache.keys().next().value as string);
    cache.set(key, place);
  }
  return place;
}
