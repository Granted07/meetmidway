import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { geometricMedian } from "../../../lib/geo/geometry";
import { scoreVenues } from "../../../lib/geo/scoring";
import { geocode, sleep } from "../../../lib/services/nominatim";
import { fetchVenues } from "../../../lib/services/geoapify";
import { travelTimes } from "../../../lib/services/osrm";
import { AppError, ExternalApiError, errorResponse } from "../../../lib/server/errors";
import { logger } from "../../../lib/server/logger";
import type { AmenityValue, Goal, LocatedPerson } from "../../../lib/types";

const AMENITIES: AmenityValue[] = ["cafe", "restaurant", "park", "pub", "club"];

export async function POST(request: NextRequest) {
  const requestId = request.headers.get("x-request-id") || randomUUID();
  const startedAt = Date.now();

  try {
    let body: {
      people?: unknown;
      venueType?: unknown;
      goal?: unknown;
      customQuery?: unknown;
    };

    try {
      body = (await request.json()) as typeof body;
    } catch {
      throw new AppError("Request body must be valid JSON.", "VALIDATION_ERROR", 400);
    }

    if (!Array.isArray(body.people)) {
      throw new AppError("People locations are required.", "VALIDATION_ERROR", 400);
    }

    const people = body.people
      .map((row, colorIndex) => {
        if (typeof row === "string") {
          const query = row.trim();
          return query ? { query, colorIndex, selected: null } : null;
        }

        if (!row || typeof row !== "object") return null;
        const value = row as Record<string, unknown>;
        const query = typeof value.query === "string" ? value.query.trim() : "";
        if (!query) return null;

        const lat = typeof value.lat === "number" ? value.lat : null;
        const lon = typeof value.lon === "number" ? value.lon : null;
        const label = typeof value.label === "string" && value.label.trim()
          ? value.label.trim().slice(0, 200)
          : query.slice(0, 200);

        const selected = lat !== null && lon !== null &&
          Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
          Number.isFinite(lon) && lon >= -180 && lon <= 180
          ? { lat, lon, label }
          : null;

        return { query, colorIndex, selected };
      })
      .filter((row): row is {
        query: string;
        colorIndex: number;
        selected: { lat: number; lon: number; label: string } | null;
      } => row !== null)
      .slice(0, 8);

    if (people.length < 2) {
      throw new AppError("Add at least two locations.", "VALIDATION_ERROR", 400);
    }

        const customQuery =
      typeof body.customQuery === "string" ? body.customQuery.trim().replace(/\s+/g, " ") : "";
    if (customQuery && (customQuery.length < 2 || customQuery.length > 80)) {
      throw new AppError("Custom search must be 2 to 80 characters.", "VALIDATION_ERROR", 400);
    }

    // A filled custom search replaces the place type, so the type is only checked without one.
    if (!customQuery && !AMENITIES.includes(body.venueType as AmenityValue)) {
      throw new AppError("Invalid place type.", "VALIDATION_ERROR", 400);
    }
    const venueType: AmenityValue = AMENITIES.includes(body.venueType as AmenityValue)
      ? (body.venueType as AmenityValue)
      : "cafe";

    if (body.goal !== "fair" && body.goal !== "total") {
      throw new AppError("Invalid ranking goal.", "VALIDATION_ERROR", 400);
    }

    logger.info("meeting_search_started", {
      requestId,
      personCount: people.length,
      venueType: customQuery ? "custom" : venueType,
      goal: body.goal,
    });

    const located: LocatedPerson[] = [];
    for (let index = 0; index < people.length; index++) {
      const person = people[index];

      if (person.selected) {
        logger.info("geocoding_skipped_selected_address", {
          requestId,
          index: index + 1,
          personCount: people.length,
        });
        located.push({
          lat: person.selected.lat,
          lon: person.selected.lon,
          label: person.selected.label,
          colorIndex: person.colorIndex,
        });
        continue;
      }

      logger.info("geocoding_started", {
        requestId,
        index: index + 1,
        personCount: people.length,
      });
      const place = await geocode(person.query);
      located.push({ ...place, colorIndex: person.colorIndex });

      if (index < people.length - 1) await sleep(1100);
    }

    const seed = geometricMedian(located);
    const forwardedIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    const visitorIp = forwardedIp || "local";
    const venues = (
      await fetchVenues(seed, venueType, visitorIp, customQuery)
    ).slice(0, Math.max(0, 100 - located.length));
    if (!venues.length) {
      throw new AppError(
        customQuery
          ? `No places found for "${customQuery}" near the middle. Try different wording or pick a place type.`
          : "No places found near the middle. Try a different place type.",
        "NO_VENUES",
        404
      );
    }

    const travel = await travelTimes(located, venues);
    const scored = scoreVenues(venues, travel.durations, travel.distances);
    if (!scored.length) {
      throw new AppError(
        "None of the places nearby could be reached by road.",
        "NO_REACHABLE_VENUES",
        404
      );
    }

    logger.info("meeting_search_completed", {
      requestId,
      durationMs: Date.now() - startedAt,
      venueCount: scored.length,
    });

    return NextResponse.json(
      { people: located, scored },
      { headers: { "x-request-id": requestId } }
    );
  } catch (error) {
    const result = errorResponse(error, requestId);
    logger.error("meeting_search_failed", {
      requestId,
      durationMs: Date.now() - startedAt,
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorMessage: error instanceof Error ? error.message : String(error),
      ...(error instanceof ExternalApiError
        ? {
            service: error.service,
            upstreamStatus: error.upstreamStatus,
          }
        : {}),
      status: result.status,
    });

    return NextResponse.json(result.body, {
      status: result.status,
      headers: { "x-request-id": requestId },
    });
  }
}
