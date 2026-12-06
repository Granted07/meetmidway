import { NextRequest, NextResponse } from "next/server";
import { fetchRoadRoute } from "../../../lib/services/osrm";
import { routeCache, routeCoalescer, routeIpLimit } from "../../../lib/server/guards";
import { errorResponse } from "../../../lib/server/errors";
import { logger } from "../../../lib/server/logger";

function getIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "local";
}

function roundCoordinate(value: number): string {
  return value.toFixed(5);
}

export async function GET(request: NextRequest) {
  const fromLatText = request.nextUrl.searchParams.get("fromLat")?.trim();
  const fromLonText = request.nextUrl.searchParams.get("fromLon")?.trim();
  const toLatText = request.nextUrl.searchParams.get("toLat")?.trim();
  const toLonText = request.nextUrl.searchParams.get("toLon")?.trim();

  if (!fromLatText || !fromLonText || !toLatText || !toLonText) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Route coordinates are required." } },
      { status: 400 }
    );
  }

  const fromLat = Number(fromLatText);
  const fromLon = Number(fromLonText);
  const toLat = Number(toLatText);
  const toLon = Number(toLonText);

  if (!Number.isFinite(fromLat) || fromLat < -90 || fromLat > 90 ||
      !Number.isFinite(fromLon) || fromLon < -180 || fromLon > 180 ||
      !Number.isFinite(toLat) || toLat < -90 || toLat > 90 ||
      !Number.isFinite(toLon) || toLon < -180 || toLon > 180) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Invalid route coordinates." } },
      { status: 400 }
    );
  }

  const ip = getIp(request);
  if (!routeIpLimit.allow(ip)) {
    return NextResponse.json(
      { error: { code: "RATE_LIMITED", message: "Too many route requests." } },
      { status: 429, headers: { "Cache-Control": "private, max-age=3600" } }
    );
  }

  const cacheKey = [
    roundCoordinate(fromLat),
    roundCoordinate(fromLon),
    roundCoordinate(toLat),
    roundCoordinate(toLon),
  ].join(",");

  const cached = routeCache.get(cacheKey);
  if (cached) {
    return NextResponse.json(cached, {
      headers: { "Cache-Control": "private, max-age=3600" },
    });
  }

  try {
    const roadRoute = await routeCoalescer.run(cacheKey, () =>
      fetchRoadRoute(
        { lat: fromLat, lon: fromLon },
        { lat: toLat, lon: toLon }
      )
    );

    routeCache.set(cacheKey, roadRoute);
    return NextResponse.json(roadRoute, {
      headers: { "Cache-Control": "private, max-age=3600" },
    });
  } catch (error) {
    const requestId = crypto.randomUUID();
    const result = errorResponse(error, requestId);
    logger.error("road_route_failed", {
      requestId,
      errorMessage: error instanceof Error ? error.message : String(error),
      status: result.status,
    });

    return NextResponse.json(result.body, {
      status: result.status === 504 ? 502 : result.status,
      headers: { "Cache-Control": "private, max-age=3600" },
    });
  }
}
