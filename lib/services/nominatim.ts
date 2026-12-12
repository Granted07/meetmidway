import type { Point } from "../types";
import { extractUpstreamMessage, USER_AGENT } from "../server/fetch";
import { AppError, ExternalApiError } from "../server/errors";

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export async function geocode(query: string): Promise<Point & { label: string }> {
  const url =
    "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" +
    encodeURIComponent(query);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  let response: Response;
  try {
    response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": USER_AGENT },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new ExternalApiError("Nominatim timed out while looking up an address.", "Nominatim", 504);
    }
    throw new ExternalApiError(
      error instanceof Error ? error.message : "Nominatim is unavailable.",
      "Nominatim"
    );
  } finally {
    clearTimeout(timeout);
  }

  const text = await response.text();
  let data: unknown;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  } else {
    data = null;
  }

  if (!response.ok) {
    const upstreamMessage = extractUpstreamMessage(data);
    throw new ExternalApiError(
      upstreamMessage || `Nominatim request failed with status ${response.status}`,
      "Nominatim",
      502,
      response.status
    );
  }

  const places = data as Array<{ lat: string; lon: string; display_name: string }>;
  if (!Array.isArray(places) || places.length === 0) {
    throw new AppError(`Couldn't find "${query}". Try adding the city or a landmark.`, "ADDRESS_NOT_FOUND", 422);
  }

  return {
    lat: parseFloat(places[0].lat),
    lon: parseFloat(places[0].lon),
    label: places[0].display_name,
  };
}
