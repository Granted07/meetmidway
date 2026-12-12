"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabase } from "../lib/supabase/client";
import {
  LiveError,
  cleanName,
  endSession,
  fetchRoom,
  fetchSessionByCode,
  getStoredName,
  joinSession,
  leave as leaveSession,
  requestSearch,
  storeName,
  updateMyLocation,
  updateSettings,
  type LiveParticipant,
  type LiveSession,
  type SessionSettings,
} from "../lib/live/api";
import { ensureSignedIn } from "../lib/supabase/client";
import type { AddressSelection } from "../lib/types";

export type LiveState =
  | "connecting"
  | "needs_name"
  | "ready"
  | "not_found"
  | "full"
  | "ended"
  | "error";

export type Presence = Record<string, { typing: boolean }>;

const TYPING_IDLE_MS = 4000;
const REFETCH_DELAY_MS = 400;

const keyByUser = (list: LiveParticipant[]): Record<string, LiveParticipant> =>
  Object.fromEntries(list.map((participant) => [participant.user_id, participant]));

// Realtime can leave out unchanged large columns, and a re-sent result is a new
// object. Keep the old result while result_at is unchanged.
const mergeSession = (prev: LiveSession | null, next: LiveSession): LiveSession => {
  if (prev && prev.revision > next.revision) return prev;
  const merged = { ...prev, ...next } as LiveSession;
  if (prev?.result && prev.result_at === merged.result_at && merged.status === "done") merged.result = prev.result;
  return merged;
};

export function useLiveSession(code: string) {
  const [phase, setPhase] = useState<Exclude<LiveState, "ended">>("connecting");
  const [error, setError] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [session, setSession] = useState<LiveSession | null>(null);
  const [byUser, setByUser] = useState<Record<string, LiveParticipant>>({});
  const [presence, setPresence] = useState<Presence>({});

  const [saving, setSaving] = useState(false);
  const writes = useRef(Promise.resolve());
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!session) return;
    const next = Math.min(Date.parse(session.expires_at),
      session.search_until && Date.parse(session.search_until) > now ? Date.parse(session.search_until) : Infinity);
    if (next <= now) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now() + 50));
    return () => clearTimeout(timer);
  }, [session, now]);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const subscribed = useRef(false);
  const refreshRef = useRef<(() => Promise<void>) | null>(null);
  const typingRef = useRef(false);
  const typingTimer = useRef<number | undefined>(undefined);

  const fail = useCallback((caught: unknown): void => {
    if (caught instanceof LiveError && caught.code === "full") {
      setPhase("full");
    } else if (caught instanceof LiveError && caught.code === "not_found") {
      setPhase("not_found");
    } else if (caught instanceof LiveError && caught.code === "invalid_name") {
      setError(caught.message);
      setPhase("needs_name");
    } else {
      setError(caught instanceof Error ? caught.message : "Something went wrong.");
      setPhase("error");
    }
  }, []);

  const joinWith = useCallback(
    async (name: string): Promise<void> => {
      setPhase("connecting");
      setError("");
      try {
        setRoomId(await joinSession(code, name));
      } catch (caught) {
        fail(caught);
      }
    },
    [code, fail]
  );

  // Sign in, then either open the session I'm already in or join with my stored name.
  useEffect(() => {
    let cancelled = false;
    setPhase("connecting");
    setError("");
    setRoomId(null);
    setSession(null);
    setByUser({});

    void (async () => {
      try {
        const uid = await ensureSignedIn();
        if (cancelled) return;
        setUserId(uid);

        const existing = await fetchSessionByCode(code);
        if (cancelled) return;
        if (existing) {
          setSession(existing);
          setRoomId(existing.id);
          return;
        }

        const name = getStoredName();
        if (!name) {
          setPhase("needs_name");
          return;
        }
        await joinWith(name);
      } catch (caught) {
        if (!cancelled) fail(caught);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [code, joinWith, fail]);

  // One channel per session.
  useEffect(() => {
    if (!roomId || !userId) return;
    const supabase = getSupabase();
    let cancelled = false;
    let loaded = false;
    let version = 0;
    let refetchTimer: number | undefined;

    const refetch = async (): Promise<void> => {
      const attempt = ++version;
      try {
        const room = await fetchRoom(roomId);
        if (cancelled || attempt !== version) return;
        const fresh = room.session;
        if (!fresh) {
          setPhase("not_found");
          return;
        }
        loaded = true;
        setSession((prev) => mergeSession(prev, fresh));
        setByUser(keyByUser(room.participants));
        setPhase((current) => (current === "connecting" ? "ready" : current));
      } catch (caught) {
        if (!cancelled && !loaded) fail(caught);
      }
    };
    refreshRef.current = refetch;
    void refetch();

    const scheduleRefetch = (): void => {
      window.clearTimeout(refetchTimer);
      refetchTimer = window.setTimeout(() => void refetch(), REFETCH_DELAY_MS);
    };

    const channel = supabase.channel(`session:${roomId}`, {
      config: { presence: { key: userId } },
    });
    channelRef.current = channel;

    channel
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "sessions", filter: `id=eq.${roomId}` },
        (payload) => {
          if (payload.eventType === "DELETE") {
            setPhase("not_found");
            return;
          }
          setSession((prev) => mergeSession(prev, payload.new as LiveSession));
          scheduleRefetch();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "participants",
          filter: `session_id=eq.${roomId}`,
        },
        (payload) => {
          if (payload.eventType === "DELETE") {
            // DELETE payloads only reliably carry the primary key.
            const gone = (payload.old as Partial<LiveParticipant>).user_id;
            if (!gone) {
              scheduleRefetch();
              return;
            }
            setByUser((prev) => {
              const next = { ...prev };
              delete next[gone];
              return next;
            });
            return;
          }
          const row = payload.new as LiveParticipant;
          setByUser((prev) => ({ ...prev, [row.user_id]: row }));
        }
      )
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<{ typing?: boolean }>();
        const next: Presence = {};
        for (const [key, metas] of Object.entries(state)) {
          next[key] = { typing: !!metas[metas.length - 1]?.typing };
        }
        setPresence(next);
      })
      // A DELETE event can be missed, and someone leaving also drops their presence.
      .on("presence", { event: "leave" }, scheduleRefetch)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          subscribed.current = true;
          void refetch(); // every (re)subscribe, to heal missed events
          void channel.track({ typing: typingRef.current });
        } else if ((status === "CHANNEL_ERROR" || status === "TIMED_OUT") && !loaded) {
          subscribed.current = false;
          void refetch();
        } else {
          subscribed.current = false;
        }
      });

    // Keep the room usable during a websocket outage.
    const poll = window.setInterval(() => { if (!subscribed.current) void refetch(); }, 5000);
    return () => {
      window.clearInterval(poll);
      cancelled = true;
      subscribed.current = false;
      typingRef.current = false;
      refreshRef.current = null;
      channelRef.current = null;
      window.clearTimeout(refetchTimer);
      window.clearTimeout(typingTimer.current);
      void supabase.removeChannel(channel);
    };
  }, [roomId, userId, fail]);

  const publishTyping = useCallback((typing: boolean): void => {
    if (typingRef.current === typing) return;
    typingRef.current = typing;
    if (subscribed.current) void channelRef.current?.track({ typing });
  }, []);

  // Call with true while typing. It turns itself off after a short idle.
  const setTyping = useCallback(
    (typing: boolean): void => {
      window.clearTimeout(typingTimer.current);
      publishTyping(typing);
      if (typing) {
        typingTimer.current = window.setTimeout(() => publishTyping(false), TYPING_IDLE_MS);
      }
    },
    [publishTyping]
  );

  const refresh = useCallback(async (): Promise<void> => {
    await refreshRef.current?.();
  }, []);

  const submitName = useCallback(
    async (name: string): Promise<void> => {
      const clean = cleanName(name);
      if (!clean) {
        setError("Enter a name.");
        return;
      }
      storeName(clean);
      await joinWith(clean);
    },
    [joinWith]
  );

  // Serialize writes so a slow earlier response cannot overwrite a newer pick.
  const enqueue = useCallback((write: () => Promise<void>) => {
    setSaving(true);
    const task = writes.current.then(write);
    writes.current = task.catch(() => undefined);
    const tail = writes.current;
    return task.finally(async () => {
      if (tail !== writes.current) return;
      await refresh();
      if (tail === writes.current) setSaving(false);
    });
  }, [refresh]);

  const setMyLocation = useCallback(async (location: AddressSelection | null) => {
    if (roomId) await enqueue(() => updateMyLocation(roomId, location));
  }, [roomId, enqueue]);

  const setSettings = useCallback(async (settings: SessionSettings) => {
    if (roomId) await enqueue(async () => { await updateSettings(roomId, settings); });
  }, [roomId, enqueue]);

  const search = useCallback(async (query: string) => {
    if (!session || saving) return;
    try {
      let revision = session.revision;
      if (query !== session.custom_query) {
        await enqueue(async () => {
          revision = await updateSettings(session.id, { custom_query: query }, session.revision);
        });
      }
      await requestSearch(code, revision);
    } finally {
      await refresh();
    }
  }, [code, session, saving, refresh, enqueue]);

  const end = useCallback(async (): Promise<void> => {
    await endSession(code);
    setSession((prev) => (prev ? { ...prev, status: "ended" } : prev));
  }, [code]);

  const leave = useCallback(async (): Promise<void> => {
    if (roomId) await leaveSession(roomId);
  }, [roomId]);

  const participants = useMemo(
    () => Object.values(byUser).sort((a, b) => a.color_index - b.color_index),
    [byUser]
  );
  const isHost = !!session && session.host_id === userId;
  const expired = !!session && Date.parse(session.expires_at) <= now;
  const timedOut = session?.status === "searching" &&
    (!session.search_until || Date.parse(session.search_until) <= now);
  const state: LiveState = phase === "ready" && (expired || session?.status === "ended") ? "ended" : phase;

  return {
    state,
    saving,
    timedOut,
    error,
    userId,
    session,
    participants,
    presence,
    isHost,
    submitName,
    setMyLocation,
    setSettings,
    search,
    end,
    leave,
    setTyping,
    refresh,
  };
}
