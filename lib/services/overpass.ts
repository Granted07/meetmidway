import type { AmenityValue, Point, Venue } from "../types";
import { VENUE_POOL_SIZE } from "../constants";
import { distanceMeters } from "../geo/geometry";
import { fetchJsonWithTimeout, type UpstreamHttpError } from "../server/fetch";
import { ExternalApiError } from "../server/errors";

const tags: Record<AmenityValue, string> = {
  cafe: '["amenity"="cafe"]',
  restaurant: '["amenity"="restaurant"]',
  pub: '["amenity"~"^(pub|bar)$"]',
  club: '["amenity"="nightclub"]',
  park: '["leisure"="park"]',
};

export async function fetchVenues(seed: Point, amenities: AmenityValue): Promise<Venue[]> {
  for (const radius of [1500, 4000, 10000]) {
    const query =
      `[out:json][timeout:10];` +
      `nwr${tags[amenities]}["name"](around:${radius},${seed.lat},${seed.lon});` +
      `out center 80;`;

    let data: unknown;
    try {
      const fetched = await fetchJsonWithTimeout(
        "https://overpass-api.de/api/interpreter?data=" + encodeURIComponent(query),
        { timeoutMs: 12_000 }
      );
      data = fetched.data;
      if (!Array.isArray((data as { elements?: unknown })?.elements)) throw new Error("Invalid venue data");
    } catch (error) {
      if (error instanceof Error && error.message === "REQUEST_TIMEOUT") {
        throw new ExternalApiError("Overpass timed out while searching for venues.", "Overpass", 504);
      }
      if (error && typeof error === "object" && "status" in error && "upstreamMessage" in error) {
        const upstream = error as UpstreamHttpError;
        throw new ExternalApiError(upstream.message, "Overpass", 502, upstream.status);
      }
      throw new ExternalApiError(
        error instanceof Error ? error.message : "Overpass is unavailable.",
        "Overpass"
      );
    }

    const parsed = data as {
      elements: Array<{
        lat?: number;
        lon?: number;
        center?: { lat: number; lon: number };
        tags: { name: string };
      }>;
    };

    const venues = parsed.elements
      .map((element) => ({
        name: element.tags.name,
        lat: element.lat ?? element.center?.lat,
        lon: element.lon ?? element.center?.lon,
      }))
      .filter((venue): venue is { name: string; lat: number; lon: number } =>
        venue.lat != null && venue.lon != null
      )
      .map((venue) => ({ ...venue, away: distanceMeters(seed, venue) }))
      .sort((a, b) => a.away - b.away);

    if (venues.length >= 6 || radius === 10000) return venues.slice(0, VENUE_POOL_SIZE);
  }

  return [];
}
