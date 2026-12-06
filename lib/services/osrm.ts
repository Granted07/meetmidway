import type { Point, RoadRoute, Venue } from "../types";
import { fetchJsonWithTimeout, type UpstreamHttpError } from "../server/fetch";
import { ExternalApiError } from "../server/errors";
import { osrmRequestQueue } from "../server/osrmLimiter";

function getOsrmBaseUrl(): string {
  return (process.env.OSRM_BASE_URL?.trim() || "https://router.project-osrm.org").replace(/\/$/, "");
}

export async function travelTimes(
  people: Point[],
  venues: Venue[]
): Promise<{ durations: Array<Array<number | null>>; distances: Array<Array<number | null>> }> {
  const all = [...people, ...venues].slice(0, 100);
  const coords = all.map((point) => `${point.lon},${point.lat}`).join(";");
  const sources = people.map((_, index) => index).join(";");
  const destinations = venues
    .slice(0, Math.max(0, 100 - people.length))
    .map((_, index) => people.length + index)
    .join(";");
  const url =
    `${getOsrmBaseUrl()}/table/v1/driving/${coords}` +
    `?sources=${sources}&destinations=${destinations}&annotations=duration,distance`;

  return osrmRequestQueue.run("table", async () => {
    let data: unknown;
    try {
      const fetched = await fetchJsonWithTimeout(url, { timeoutMs: 20_000 });
      data = fetched.data;
    } catch (error) {
      if (error instanceof Error && error.message === "REQUEST_TIMEOUT") {
        throw new ExternalApiError("OSRM timed out while checking travel times.", "OSRM", 504);
      }
      if (error && typeof error === "object" && "status" in error && "upstreamMessage" in error) {
        const upstream = error as UpstreamHttpError;
        throw new ExternalApiError(upstream.message, "OSRM", 502, upstream.status);
      }
      throw new ExternalApiError(
        error instanceof Error ? error.message : "OSRM is unavailable.",
        "OSRM"
      );
    }

    const parsed = data as {
      code: string;
      message?: string;
      durations?: Array<Array<number | null>>;
      distances?: Array<Array<number | null>>;
    };
    if (parsed.code !== "Ok" || !parsed.durations || !parsed.distances) {
      throw new ExternalApiError(
        parsed.message || "Couldn't work out travel times and distances.",
        "OSRM",
        502
      );
    }

    return { durations: parsed.durations, distances: parsed.distances };
  });
}

export async function fetchRoadRoute(from: Point, to: Point): Promise<RoadRoute> {
  const url =
    `${getOsrmBaseUrl()}/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}` +
    `?overview=full&geometries=geojson&steps=false`;

  return osrmRequestQueue.run("route", async () => {
    let data: unknown;
    try {
      const fetched = await fetchJsonWithTimeout(url, { timeoutMs: 10_000 });
      data = fetched.data;
    } catch (error) {
      if (error instanceof Error && error.message === "REQUEST_TIMEOUT") {
        throw new ExternalApiError("OSRM timed out while loading a road route.", "OSRM", 504);
      }
      if (error && typeof error === "object" && "status" in error && "upstreamMessage" in error) {
        const upstream = error as UpstreamHttpError;
        throw new ExternalApiError(upstream.message, "OSRM", 502, upstream.status);
      }
      throw new ExternalApiError(
        error instanceof Error ? error.message : "OSRM is unavailable.",
        "OSRM"
      );
    }

    const parsed = data as {
      code: string;
      message?: string;
      routes?: Array<{
        distance: number;
        duration: number;
        geometry?: { coordinates?: unknown };
      }>;
    };

    const route = parsed.code === "Ok" ? parsed.routes?.[0] : undefined;
    const coordinates = route?.geometry?.coordinates;
    if (!route || !Array.isArray(coordinates)) {
      throw new ExternalApiError(
        parsed.message || "Couldn't load a road route.",
        "OSRM",
        502
      );
    }

    const converted = coordinates
      .filter((coordinate): coordinate is [number, number] =>
        Array.isArray(coordinate) &&
        coordinate.length >= 2 &&
        typeof coordinate[0] === "number" &&
        typeof coordinate[1] === "number"
      )
      .map(([lon, lat]): [number, number] => [lat, lon]);

    return {
      coordinates: converted,
      durationSec: route.duration,
      distanceM: route.distance,
    };
  });
}
