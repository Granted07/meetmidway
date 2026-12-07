import { NextRequest, NextResponse } from "next/server";
import { nearbyPlaces } from "../../../lib/services/nearby";
import { suggestionIpLimit } from "../../../lib/server/guards";
import { logger } from "../../../lib/server/logger";

function getIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "local";
}

export async function GET(request: NextRequest) {
  const lat = Number(request.nextUrl.searchParams.get("lat"));
  const lon = Number(request.nextUrl.searchParams.get("lon"));

  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Invalid latitude or longitude." } },
      { status: 400 }
    );
  }

  if (!suggestionIpLimit.allow(getIp(request))) {
    return NextResponse.json(
      { error: { code: "RATE_LIMITED", message: "Too many requests." } },
      { status: 429 }
    );
  }

  try {
    return NextResponse.json({ suggestions: await nearbyPlaces(lat, lon) }, {
      headers: { "Cache-Control": "private, max-age=600" },
    });
  } catch (error) {
    logger.error("nearby_request_failed", {
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json({ suggestions: [] });
  }
}
