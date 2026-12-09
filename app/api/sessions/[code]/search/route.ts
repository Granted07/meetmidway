import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { runMeetingPipeline } from "../../../../../lib/services/meetingPipeline";
import { AppError, ExternalApiError, errorResponse } from "../../../../../lib/server/errors";
import { sessionSearchLimit } from "../../../../../lib/server/guards";
import { logger } from "../../../../../lib/server/logger";
import { getAdminClient } from "../../../../../lib/server/supabaseAdmin";
import { isValidCode } from "../../../../../lib/session";
import type { AmenityValue, LocatedPerson } from "../../../../../lib/types";

// Lower this if your hosting plan caps function time below 60 seconds.
export const maxDuration = 60;

type ClaimedSession = {
  id: string;
  venue_type: AmenityValue;
  custom_query: string;
};

type ParticipantRow = {
  display_name: string;
  color_index: number;
  lat: number;
  lon: number;
};

const bearerToken = (request: NextRequest): string => {
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "");
  return match ? match[1] : "";
};

// What the room sees in last_error. Never upstream text.
const safeMessage = (error: unknown): string => {
  if (error instanceof AppError && error.expose) return error.message;
  if (error instanceof ExternalApiError) {
    return "The map services are busy. Try again in a moment.";
  }
  return "Something went wrong. Try again.";
};

// Puts a claimed session back to 'open' after a failure.
const release = async (sessionId: string, message: string): Promise<void> => {
  try {
    const { error } = await getAdminClient()
      .from("sessions")
      .update({ status: "open", last_error: message })
      .eq("id", sessionId)
      .eq("status", "searching");
    if (error) throw new Error(error.message);
  } catch (caught) {
    logger.error("session_release_failed", {
      sessionId,
      errorMessage: caught instanceof Error ? caught.message : String(caught),
    });
  }
};

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  const requestId = request.headers.get("x-request-id") || randomUUID();
  const startedAt = Date.now();
  let claimedId: string | null = null;

  try {
    const admin = getAdminClient();

    const token = bearerToken(request);
    if (!token) throw new AppError("Sign in to continue.", "UNAUTHORIZED", 401);
    const { data: auth, error: authError } = await admin.auth.getUser(token);
    if (authError || !auth.user) throw new AppError("Sign in to continue.", "UNAUTHORIZED", 401);
    const userId = auth.user.id;

    if (!sessionSearchLimit.allow(userId)) {
      throw new AppError("Too many searches. Wait a minute and try again.", "RATE_LIMITED", 429);
    }

    // Unknown codes and non-hosts get the same answer.
    const forbidden = new AppError("Only the host can run a search.", "FORBIDDEN", 403);
    const code = (await params).code.toUpperCase();
    if (!isValidCode(code)) throw forbidden;

    // Atomic claim: only the host, only when open or done, only before expiry.
    const { data: claimed, error: claimError } = await admin
      .from("sessions")
      .update({ status: "searching", last_error: null })
      .eq("code", code)
      .eq("host_id", userId)
      .in("status", ["open", "done"])
      .gt("expires_at", new Date().toISOString())
      .select("id, venue_type, custom_query");
    if (claimError) throw new Error(claimError.message);

    if (!claimed?.length) {
      const { data: current } = await admin
        .from("sessions")
        .select("host_id, status")
        .eq("code", code)
        .maybeSingle();
      if (!current || current.host_id !== userId) throw forbidden;
      if (current.status === "searching") {
        throw new AppError("A search is already running.", "SEARCH_IN_PROGRESS", 409);
      }
      throw new AppError("This session has ended.", "SESSION_ENDED", 409);
    }

    const session = claimed[0] as ClaimedSession;
    claimedId = session.id;

    logger.info("session_search_started", { requestId, sessionId: session.id });

    const customQuery = session.custom_query.trim().replace(/\s+/g, " ");
    if (customQuery && (customQuery.length < 2 || customQuery.length > 80)) {
      throw new AppError("Custom search must be 2 to 80 characters.", "VALIDATION_ERROR", 400);
    }

    const { data: rows, error: rowsError } = await admin
      .from("participants")
      .select("display_name, color_index, lat, lon")
      .eq("session_id", session.id)
      .not("lat", "is", null)
      .not("lon", "is", null)
      .order("color_index");
    if (rowsError) throw new Error(rowsError.message);

    const people: LocatedPerson[] = ((rows ?? []) as ParticipantRow[]).map((row) => ({
      lat: row.lat,
      lon: row.lon,
      label: row.display_name,
      colorIndex: row.color_index,
    }));
    if (people.length < 2) {
      throw new AppError(
        "At least two people need to pick an address first.",
        "VALIDATION_ERROR",
        400
      );
    }

    const forwardedIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    const scored = await runMeetingPipeline({
      people,
      venueType: session.venue_type,
      customQuery,
      ip: forwardedIp || "local",
    });

    // Guarded on 'searching' so a session ended mid-search stays ended.
    const { data: saved, error: saveError } = await admin
      .from("sessions")
      .update({
        result: { people, scored },
        status: "done",
        result_at: new Date().toISOString(),
        last_error: null,
      })
      .eq("id", session.id)
      .eq("status", "searching")
      .select("id");
    if (saveError) throw new Error(saveError.message);
    claimedId = null;

    if (!saved?.length) {
      logger.warn("session_search_discarded", { requestId, sessionId: session.id });
      throw new AppError("This session has ended.", "SESSION_ENDED", 409);
    }

    logger.info("session_search_completed", {
      requestId,
      sessionId: session.id,
      durationMs: Date.now() - startedAt,
      venueCount: scored.length,
    });

    return NextResponse.json({ ok: true }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    if (claimedId) await release(claimedId, safeMessage(error));

    const result = errorResponse(error, requestId);
    logger.error("session_search_failed", {
      requestId,
      durationMs: Date.now() - startedAt,
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorMessage: error instanceof Error ? error.message : String(error),
      status: result.status,
    });

    return NextResponse.json(result.body, {
      status: result.status,
      headers: { "x-request-id": requestId },
    });
  }
}