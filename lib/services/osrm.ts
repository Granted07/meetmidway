import type { Point, Venue } from "../types";
import { fetchJsonWithTimeout, type UpstreamHttpError } from "../server/fetch";
import { ExternalApiError } from "../server/errors";

export async function travelTimes(
  people: Point[],
  venues: Venue[]
): Promise<Array<Array<number | null>>> {
  const all = [...people, ...venues];
  const coords = all.map((point) => `${point.lon},${point.lat}`).join(";");
  const sources = people.map((_, index) => index).join(";");
  const destinations = venues.map((_, index) => people.length + index).join(";");
  const url =
    `https://router.project-osrm.org/table/v1/driving/${coords}` +
    `?sources=${sources}&destinations=${destinations}&annotations=duration`;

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
  };
  if (parsed.code !== "Ok" || !parsed.durations) {
    throw new ExternalApiError(
      parsed.message || "Couldn't work out travel times between these places.",
      "OSRM",
      502
    );
  }

  return parsed.durations;
}
