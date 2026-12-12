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
  people: LocatedPerson[] | null;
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
const release = async (sessionId: string, searchId: string, message: string): Promise<void> => {
  try {
    const { error } = await getAdminClient()
      .from("sessions")
      .update({ status: "open", search_id: null, search_until: null, last_error: message })
      .eq("search_id", searchId)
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
  const searchId = randomUUID();
  let claimedId: string | null = null;
  let deadline: ReturnType<typeof setTimeout> | undefined;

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

    const body = await request.json().catch(() => null);
    if (!Number.isSafeInteger(body?.revision) || body.revision < 0) {
      throw new AppError("Refresh the room and try again.", "BAD_REVISION", 400);
    }
    const { data: claimed, error: claimError } = await admin.rpc("claim_meeting", {
      p_code: code, p_host: userId, p_revision: body.revision, p_search: searchId,
    });
    if (claimError) throw new Error(claimError.message);
    if (!claimed) {
      const { data: current } = await admin
        .from("sessions")
        .select("host_id, status")
        .eq("code", code)
        .maybeSingle();
      if (!current || current.host_id !== userId) throw forbidden;
      if (current.status === "searching") {
        throw new AppError("A search is already running.", "SEARCH_IN_PROGRESS", 409);
      }
      if (current.status === "ended") throw new AppError("This session has ended.", "SESSION_ENDED", 409);
      throw new AppError("The group changed. Check the starting points and retry.", "ROOM_CHANGED", 409);
    }

    const session = claimed as ClaimedSession;
    claimedId = session.id;

    logger.info("session_search_started", { requestId, sessionId: session.id });

    const customQuery = session.custom_query.trim().replace(/\s+/g, " ");
    if (customQuery && (customQuery.length < 2 || customQuery.length > 80)) {
      throw new AppError("Custom search must be 2 to 80 characters.", "VALIDATION_ERROR", 400);
    }

    const people = session.people ?? [];
    if (people.length < 2) {
      throw new AppError(
        "At least two people need to pick an address first.",
        "VALIDATION_ERROR",
        400
      );
    }

    const forwardedIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    const scored = await Promise.race([
      runMeetingPipeline({ people, venueType: session.venue_type, customQuery, ip: forwardedIp || "local" }),
      new Promise<never>((_, reject) => {
        deadline = setTimeout(() => reject(new AppError("Search timed out. Please retry.", "TIMEOUT", 504)),
          Math.max(1, 48_000 - (Date.now() - startedAt)));
      }),
    ]);

    // Guarded on 'searching' so a session ended mid-search stays ended.
    const { data: saved, error: saveError } = await admin
      .from("sessions")
      .update({
        result: { people, scored },
        status: "done",
        search_id: null,
        search_until: null,
        result_at: new Date().toISOString(),
        last_error: null,
      })
      .eq("id", session.id)
      .eq("search_id", searchId)
      .gt("search_until", new Date().toISOString())
      .gt("expires_at", new Date().toISOString())
      .eq("revision", body.revision)
      .eq("status", "searching")
      .select("id");
    if (saveError) throw new Error(saveError.message);
    claimedId = null;

    if (!saved?.length) {
      logger.warn("session_search_discarded", { requestId, sessionId: session.id });
      throw new AppError("The room changed or the search expired. Please retry.", "ROOM_CHANGED", 409);
    }

    logger.info("session_search_completed", {
      requestId,
      sessionId: session.id,
      durationMs: Date.now() - startedAt,
      venueCount: scored.length,
    });

    return NextResponse.json({ ok: true }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    if (claimedId) await release(claimedId, searchId, safeMessage(error));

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
  } finally {
    clearTimeout(deadline);
  }
}
