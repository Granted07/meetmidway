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

const AMENITIES: AmenityValue[] = [
  "cafe|restaurant",
  "cafe",
  "restaurant",
  "pub|bar",
  "library|community_centre",
];

export async function POST(request: NextRequest) {
  const requestId = request.headers.get("x-request-id") || randomUUID();
  const startedAt = Date.now();

  try {
    let body: {
      people?: unknown;
      venueType?: unknown;
      goal?: unknown;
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
      .map((query, colorIndex) => ({
        query: typeof query === "string" ? query.trim() : "",
        colorIndex,
      }))
      .filter((row) => row.query)
      .slice(0, 8);

    if (people.length < 2) {
      throw new AppError("Add at least two locations.", "VALIDATION_ERROR", 400);
    }

    if (!AMENITIES.includes(body.venueType as AmenityValue)) {
      throw new AppError("Invalid place type.", "VALIDATION_ERROR", 400);
    }

    if (body.goal !== "fair" && body.goal !== "total") {
      throw new AppError("Invalid ranking goal.", "VALIDATION_ERROR", 400);
    }

    logger.info("meeting_search_started", {
      requestId,
      personCount: people.length,
      venueType: body.venueType,
      goal: body.goal,
    });

    const located: LocatedPerson[] = [];
    for (let index = 0; index < people.length; index++) {
      logger.info("geocoding_started", {
        requestId,
        index: index + 1,
        personCount: people.length,
      });
      const place = await geocode(people[index].query);
      located.push({ ...place, colorIndex: people[index].colorIndex });

      if (index < people.length - 1) await sleep(1100);
    }

    const seed = geometricMedian(located);
    const venues = await fetchVenues(seed, body.venueType as AmenityValue);
    if (!venues.length) {
      throw new AppError(
        "No places found near the middle. Try a different place type.",
        "NO_VENUES",
        404
      );
    }

    const durations = await travelTimes(located, venues);
    const scored = scoreVenues(venues, durations);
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
