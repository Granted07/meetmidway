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
  const merged = { ...prev, ...next } as LiveSession;
  if (prev && prev.result_at === merged.result_at) merged.result = prev.result;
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
    let refetchTimer: number | undefined;

    const refetch = async (): Promise<void> => {
      try {
        const room = await fetchRoom(roomId);
        if (cancelled) return;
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

    return () => {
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

  const setMyLocation = useCallback(
    async (location: AddressSelection | null): Promise<void> => {
      if (!roomId || !userId) return;
      setByUser((prev) =>
        prev[userId]
          ? {
              ...prev,
              [userId]: {
                ...prev[userId],
                lat: location?.lat ?? null,
                lon: location?.lon ?? null,
                label: location?.label ?? null,
              },
            }
          : prev
      );
      try {
        await updateMyLocation(roomId, location);
      } catch (caught) {
        void refresh();
        throw caught;
      }
    },
    [roomId, userId, refresh]
  );

  const setSettings = useCallback(
    async (settings: SessionSettings): Promise<void> => {
      if (!roomId) return;
      setSession((prev) => (prev ? { ...prev, ...settings } : prev));
      try {
        await updateSettings(roomId, settings);
      } catch (caught) {
        void refresh();
        throw caught;
      }
    },
    [roomId, refresh]
  );

  const search = useCallback(async (): Promise<void> => {
    await requestSearch(code);
  }, [code]);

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
  const state: LiveState = phase === "ready" && session?.status === "ended" ? "ended" : phase;

  return {
    state,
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