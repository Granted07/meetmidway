import { ensureSignedIn, getSupabase } from "../supabase/client";
import type { AddressSelection, AmenityValue, Goal, SearchResult } from "../types";

export const NAME_KEY = "mm-name";
export const MAX_NAME_LENGTH = 30;

export type SessionStatus = "open" | "searching" | "done" | "ended";

export type LiveSession = {
  id: string;
  code: string;
  host_id: string;
  venue_type: AmenityValue;
  custom_query: string;
  goal: Goal;
  status: SessionStatus;
  result: SearchResult | null;
  result_at: string | null;
  revision: number;
  search_until: string | null;
  last_error: string | null;
  created_at: string;
  expires_at: string;
};

export type LiveParticipant = {
  session_id: string;
  user_id: string;
  display_name: string;
  color_index: number;
  lat: number | null;
  lon: number | null;
  label: string | null;
  joined_at: string;
};

export type SessionSettings = Partial<Pick<LiveSession, "venue_type" | "custom_query" | "goal">>;

export type LiveErrorCode =
  | "not_found"
  | "full"
  | "rate_limited"
  | "invalid_name"
  | "not_allowed"
  | "unknown";

export class LiveError extends Error {
  constructor(
    public readonly code: LiveErrorCode,
    message: string
  ) {
    super(message);
    this.name = "LiveError";
  }
}

// RPCs raise short codes (session_full, rate_limited, ...) as the error message.
const toLiveError = (error: { message?: string }): LiveError => {
  const text = error.message ?? "";
  if (text.includes("session_full")) return new LiveError("full", "This session is full.");
  if (text.includes("rate_limited")) {
    return new LiveError("rate_limited", "Too many attempts. Try again in a minute.");
  }
  if (text.includes("invalid_name")) {
    return new LiveError("invalid_name", `Enter a name up to ${MAX_NAME_LENGTH} characters.`);
  }
  if (text.includes("not_allowed")) {
    return new LiveError("not_allowed", "Only the host can do that.");
  }
  return new LiveError("unknown", "Something went wrong. Try again.");
};

export const cleanName = (text: string): string =>
  text.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);

export const getStoredName = (): string => {
  try {
    return cleanName(window.localStorage.getItem(NAME_KEY) ?? "");
  } catch {
    return "";
  }
};

export const storeName = (name: string): void => {
  try {
    window.localStorage.setItem(NAME_KEY, cleanName(name));
  } catch {
    // Storage blocked: the name is asked again next time.
  }
};

export const createSession = async (name: string): Promise<string> => {
  await ensureSignedIn();
  const { data, error } = await getSupabase().rpc("mm_enter_room", { p_name: cleanName(name) });
  if (error) throw toLiveError(error);
  if (typeof data !== "string") throw new LiveError("unknown", "Couldn't create a session.");
  return data;
};

// Returns the session id. The RPC returns null for unknown, expired or ended codes.
export const joinSession = async (code: string, name: string): Promise<string> => {
  await ensureSignedIn();
  const { data, error } = await getSupabase().rpc("mm_enter_room", {
    p_code: code,
    p_name: cleanName(name),
  });
  if (error) throw toLiveError(error);
  if (typeof data !== "string") throw new LiveError("not_found", "That session doesn't exist.");
  return data;
};

// Only members can read a session, so a hit also means "already joined".
export const fetchSessionByCode = async (code: string): Promise<LiveSession | null> => {
  await ensureSignedIn();
  const { data, error } = await getSupabase()
    .from("sessions")
    .select("*")
    .eq("code", code)
    .maybeSingle();
  if (error) throw toLiveError(error);
  return (data as LiveSession | null) ?? null;
};

export const fetchRoom = async (
  sessionId: string
): Promise<{ session: LiveSession | null; participants: LiveParticipant[] }> => {
  const supabase = getSupabase();
  const [session, participants] = await Promise.all([
    supabase.from("sessions").select("*").eq("id", sessionId).maybeSingle(),
    supabase.from("participants").select("*").eq("session_id", sessionId),
  ]);
  if (session.error) throw toLiveError(session.error);
  if (participants.error) throw toLiveError(participants.error);
  return {
    session: (session.data as LiveSession | null) ?? null,
    participants: (participants.data ?? []) as LiveParticipant[],
  };
};

export const leave = async (sessionId: string): Promise<void> => {
  const userId = await ensureSignedIn();
  const { data, error } = await getSupabase()
    .from("participants")
    .delete()
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .select("user_id");
  if (error) throw toLiveError(error);
  if (!data?.length) throw new LiveError("not_allowed", "The room changed. Reload and try again.");
};

export const endSession = async (code: string): Promise<void> => {
  await ensureSignedIn();
  const { error } = await getSupabase().rpc("mm_end_room", { p_code: code });
  if (error) throw toLiveError(error);
};

// Pass null to clear my location.
export const updateMyLocation = async (
  sessionId: string,
  location: AddressSelection | null
): Promise<void> => {
  const userId = await ensureSignedIn();
  const { data, error } = await getSupabase()
    .from("participants")
    .update({
      lat: location?.lat ?? null,
      lon: location?.lon ?? null,
      label: location?.label.slice(0, 200) ?? null,
    })
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .select("user_id");
  if (error) throw toLiveError(error);
  if (!data?.length) throw new LiveError("not_allowed", "The room changed. Reload and try again.");
};

// RLS turns a blocked update (not the host, or a search is running) into zero rows.
export const updateSettings = async (
  sessionId: string,
  settings: SessionSettings,
  expectedRevision?: number
): Promise<number> => {
  await ensureSignedIn();
  const write = getSupabase().from("sessions").update(settings).eq("id", sessionId);
  if (expectedRevision !== undefined) write.eq("revision", expectedRevision);
  const { data, error } = await write.select("revision");
  if (error) throw toLiveError(error);
  if (!data?.length) throw new LiveError("not_allowed", "The room changed. Refresh and try again.");
  return data[0].revision;
};

export const requestSearch = async (code: string, revision: number): Promise<void> => {
  await ensureSignedIn();
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new LiveError("unknown", "Sign-in expired. Reload the page.");

  const response = await fetch(`/api/sessions/${encodeURIComponent(code)}/search`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ revision }),
  });
  if (response.ok) return;

  const payload = (await response.json().catch(() => null)) as {
    error?: { message?: string };
  } | null;
  const code403 = response.status === 403 ? "not_allowed" : null;
  const code429 = response.status === 429 ? "rate_limited" : null;
  throw new LiveError(
    code403 ?? code429 ?? "unknown",
    payload?.error?.message ?? "Search failed. Try again."
  );
};
