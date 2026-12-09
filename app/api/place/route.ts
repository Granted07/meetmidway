import { NextRequest, NextResponse } from "next/server";
import { googlePlaceLocation } from "../../../lib/services/googleAutocomplete";
import { googlePlaceIpLimit } from "../../../lib/server/googleAutocompleteGuards";
import { logger } from "../../../lib/server/logger";

function getIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "local";
}

// Resolves a Google place id (from an address suggestion) to coordinates.
export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id")?.trim() ?? "";
  const token = request.nextUrl.searchParams.get("st")?.trim() ?? "";

  if (!/^[A-Za-z0-9_-]{10,300}$/.test(id)) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Invalid place id." } },
      { status: 400 }
    );
  }

  if (!googlePlaceIpLimit.allow(getIp(request))) {
    return NextResponse.json(
      { error: { code: "RATE_LIMITED", message: "Too many requests." } },
      { status: 429 }
    );
  }

  try {
    const location = await googlePlaceLocation(id, /^[A-Za-z0-9-]{8,64}$/.test(token) ? token : undefined);
    if (!location) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Couldn't load that place." } },
        { status: 404 }
      );
    }
    return NextResponse.json({ place: location }, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (error) {
    logger.error("place_request_failed", {
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Couldn't load that place." } },
      { status: 500 }
    );
  }
}
