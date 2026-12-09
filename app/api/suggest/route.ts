import { NextRequest, NextResponse } from "next/server";
import { suggest, getSuggestionCacheKey } from "../../../lib/services/suggest";
import { suggestionIpLimit } from "../../../lib/server/guards";
import { logger } from "../../../lib/server/logger";

function getIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "local";
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  const latText = request.nextUrl.searchParams.get("lat")?.trim();
  const lonText = request.nextUrl.searchParams.get("lon")?.trim();

  if (query.length < 3 || query.length > 100) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "q must be 3 to 100 characters." } },
      { status: 400, headers: { "Cache-Control": "private, max-age=600" } }
    );
  }

  let bias: { lat: number; lon: number } | null = null;
  if (latText !== undefined || lonText !== undefined) {
    if (!latText || !lonText) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "lat and lon must be provided together." } },
        { status: 400, headers: { "Cache-Control": "private, max-age=600" } }
      );
    }

    const lat = Number(latText);
    const lon = Number(lonText);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 ||
        !Number.isFinite(lon) || lon < -180 || lon > 180) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Invalid latitude or longitude." } },
        { status: 400, headers: { "Cache-Control": "private, max-age=600" } }
      );
    }
    bias = { lat, lon };
  }

  // Optional region (from the person's device location) used to rank the
  // Geoapify/Photon fallback: same state first, then same country, then foreign.
  const countryText = request.nextUrl.searchParams.get("cc")?.trim().toLowerCase() ?? "";
  const stateText = request.nextUrl.searchParams.get("state")?.trim().slice(0, 80) ?? "";
  const region = /^[a-z]{2}$/.test(countryText)
    ? { countryCode: countryText, state: stateText || undefined }
    : null;

  // Google autocomplete session token (groups typing + the final pick for billing).
  const tokenText = request.nextUrl.searchParams.get("st")?.trim() ?? "";
  const sessionToken = /^[A-Za-z0-9-]{8,64}$/.test(tokenText) ? tokenText : undefined;

  const ip = getIp(request);
  if (!suggestionIpLimit.allow(ip)) {
    logger.warn("suggestion_rate_limit", { ip });
    return NextResponse.json(
      { error: { code: "RATE_LIMITED", message: "Too many suggestion requests." } },
      { status: 429, headers: { "Cache-Control": "private, max-age=600" } }
    );
  }

  try {
    const result = await suggest(query, bias, region, sessionToken);
    return NextResponse.json(result, {
      headers: { "Cache-Control": "private, max-age=600" },
    });
  } catch (error) {
    logger.error("suggestion_request_failed", {
      errorMessage: error instanceof Error ? error.message : String(error),
      cacheKey: getSuggestionCacheKey(query, bias, region),
    });
    return NextResponse.json(
      { suggestions: [], source: "none" },
      { headers: { "Cache-Control": "private, max-age=600" } }
    );
  }
}
