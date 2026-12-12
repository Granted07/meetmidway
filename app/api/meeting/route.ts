import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { geocode, sleep } from "../../../lib/services/nominatim";
import { runMeetingPipeline } from "../../../lib/services/meetingPipeline";
import { AppError, ExternalApiError, errorResponse } from "../../../lib/server/errors";
import { meetingIpLimit } from "../../../lib/server/guards";
import { logger } from "../../../lib/server/logger";
import type { AmenityValue, LocatedPerson } from "../../../lib/types";

const AMENITIES: AmenityValue[] = ["cafe", "restaurant", "park", "pub", "club"];

export async function POST(request: NextRequest) {
  const requestId = request.headers.get("x-request-id") || randomUUID();
  const startedAt = Date.now();

  let personId: number | undefined;
  try {
    const visitorIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    if (!meetingIpLimit.allow(visitorIp)) throw new AppError("Wait a minute before searching again.", "RATE_LIMITED", 429);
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

    if (!Array.isArray(body?.people) || body.people.length > 8) {
      throw new AppError("People locations are required.", "VALIDATION_ERROR", 400);
    }

    const people = body.people
      .map((row, index) => {
        const colorIndex = Number.isInteger(row?.colorIndex) && row.colorIndex >= 0 && row.colorIndex < 8 ? row.colorIndex : index;
        const id = Number.isSafeInteger(row?.id) && row.id >= 0 ? row.id : index;
        if (typeof row === "string") {
          const query = row.trim();
          return query ? { id, query, colorIndex, selected: null } : null;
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

        return { id, query, colorIndex, selected };
      })
      .filter((row): row is {
        id: number;
        query: string;
        colorIndex: number;
        selected: { lat: number; lon: number; label: string } | null;
      } => row !== null)
      .slice(0, 8);

    if (people.length < 2) {
      throw new AppError("Add at least two locations.", "VALIDATION_ERROR", 400);
    }

    if (new Set(people.map((p) => p.id)).size !== people.length ||
        new Set(people.map((p) => p.colorIndex)).size !== people.length) {
      throw new AppError("Each person needs a unique slot.", "VALIDATION_ERROR", 400);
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
          id: person.id,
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
      personId = person.id;
      const place = await geocode(person.query);
      personId = undefined;
      located.push({ ...place, id: person.id, colorIndex: person.colorIndex });

      if (index < people.length - 1) await sleep(1100);
    }

    const scored = await runMeetingPipeline({
      people: located,
      venueType,
      customQuery,
      ip: visitorIp,
    });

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
      code: result.body.error.code,
      ...(error instanceof ExternalApiError
        ? {
            service: error.service,
            upstreamStatus: error.upstreamStatus,
          }
        : {}),
      status: result.status,
    });

    return NextResponse.json({ error: { ...result.body.error, personId } }, {
      status: result.status,
      headers: { "x-request-id": requestId },
    });
  }
}
