"use client";

import "leaflet/dist/leaflet.css";
import "../app/exact-pin.css";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactElement } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import gsap from "gsap";
import AddressInput from "./AddressInput";
import Credits from "./Credits";
import FieldBackground from "./FieldBackground";
import FindButton from "./FindButton";
import MapJump from "./MapJump";
import MapView from "./MapView";
import NameGate from "./NameGate";
import OptionsBar from "./OptionsBar";
import ResultsPanel from "./ResultsPanel";
import { useDeviceLocation, type LocateOutcome } from "../hooks/useDeviceLocation";
import { useLiveSession } from "../hooks/useLiveSession";
import { useRankedResults } from "../hooks/useRankedResults";
import { useRoadRoutes } from "../hooks/useRoadRoutes";
import { COLORS } from "../lib/constants";
import { formatCoords } from "../lib/geo/coords";
import type { SessionSettings } from "../lib/live/api";
import { sharedLocation } from "../lib/live/location";
import { inviteUrl } from "../lib/session";
import type { AddressSelection, AmenityValue, Goal } from "../lib/types";

type SessionRoomProps = { code: string; customAvailable: boolean };

const GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const LEVELS: Record<string, number> = { idle: 0, typed: 1, set: 2 };
const SAVE_DELAY_MS = 600;

const normalizeQuery = (value: string): string => value.trim().replace(/\s+/g, " ");

const errorText = (caught: unknown, fallback: string): string =>
  caught instanceof Error ? caught.message : fallback;

const Connecting = (): ReactElement => (
  <main className="join" aria-busy="true">
    <h1 className="sr-only">Connecting</h1>
    <span className="dots" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  </main>
);

const Notice = ({ tag, detail }: { tag: string; detail?: string }): ReactElement => (
  <main className="join">
    <div className="join-card" role="status">
      <h1 className="sr-only">{tag}</h1>
      <div className="room-head" aria-hidden="true">
        <span className="tag">{tag}</span>
      </div>
      {detail && <p className="error">{detail}</p>}
      <Link href="/" className="btn-solid">
        Home
      </Link>
    </div>
  </main>
);

export default function SessionRoom({ code, customAvailable }: SessionRoomProps) {
  const router = useRouter();
  const live = useLiveSession(code);
  const device = useDeviceLocation();
  const { session, participants, presence, userId, isHost, state } = live;

  const [exact, setExact] = useState(false);
  const [pendingPin, setPendingPin] = useState<AddressSelection | null>(null);
  const addressVersion = useRef(0);
  const shared = useRef(false);
  const alert = useRef<HTMLParagraphElement>(null);
  const [text, setText] = useState("");
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  const [requesting, setRequesting] = useState(false);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLDivElement>(null);
  const seeded = useRef({ text: false, draft: false });
  const saveTimer = useRef<number | undefined>(undefined);

  const me = participants.find((person) => person.user_id === userId) ?? null;
  const inRoom = state === "ready";
  const ended = state === "ended";
  const busy = requesting || (session?.status === "searching" && !live.timedOut);
  const editingQuery = isHost && normalizeQuery(draft) !== session?.custom_query;
  const result = !ended && !busy && !editingQuery && !live.saving && session?.status === "done"
    ? session.result : null;
  const shownError = note || session?.last_error || "";
  useEffect(() => {
    if (shownError) alert.current?.scrollIntoView({ block: "center" });
  }, [shownError]);
  const { ranked, visible, hasMore, showMore, active, setActive } = useRankedResults(
    result?.scored ?? null,
    session?.goal ?? "fair"
  );
  const roadRoutes = useRoadRoutes(result, ranked[active] ?? null);

  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && "share" in navigator);
    return () => window.clearTimeout(saveTimer.current);
  }, []);

  // Fill my box from my saved address (after a reload) and the host's custom query, once.
  useEffect(() => {
    if (!seeded.current.text && me) {
      seeded.current.text = true;
      shared.current = me.lat !== null;
      setText(me.label ?? "");
    }
  }, [me]);

  useEffect(() => {
    if (!seeded.current.draft && session) {
      seeded.current.draft = true;
      setDraft(session.custom_query);
    }
  }, [session]);

  // The code scrambles into place, one character at a time.
  useEffect(() => {
    if (!inRoom) return;
    const cells = Array.from(codeRef.current?.querySelectorAll<HTMLElement>(".code-cell") ?? []);
    if (!cells.length || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = gsap.context(() => {
      cells.forEach((cell, index) => {
        const progress = { p: 0 };
        let step = -1;
        gsap.fromTo(
          cell,
          { yPercent: 40, opacity: 0 },
          { yPercent: 0, opacity: 1, duration: 0.5, delay: index * 0.08, ease: "expo.out" }
        );
        gsap.to(progress, {
          p: 1,
          duration: 0.9 + index * 0.12,
          delay: index * 0.08,
          ease: "none",
          onUpdate: () => {
            const next = Math.floor(progress.p * 14);
            if (next === step) return;
            step = next;
            cell.textContent =
              progress.p < 1 ? GLYPHS[Math.floor(Math.random() * GLYPHS.length)] : code[index];
          },
          onComplete: () => {
            cell.textContent = code[index];
          },
        });
      });
    }, codeRef);

    return () => {
      ctx.revert();
      cells.forEach((cell, index) => {
        cell.textContent = code[index];
      });
    };
  }, [code, inRoom]);

  const copy = async (kind: "code" | "link"): Promise<void> => {
    try {
      await navigator.clipboard.writeText(kind === "code" ? code : inviteUrl(code));
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1400);
    } catch {
      setNote("Couldn’t copy. Share the five-character code above.");
    }
  };

  const share = (): void => {
    void navigator.share({ url: inviteUrl(code) }).catch(() => undefined);
  };

  // Selection stays local until Share. Editing a shared pin withdraws it immediately.
  const withdraw = () => {
    if (!shared.current) return;
    shared.current = false;
    void live.setMyLocation(null).catch(() => {
      shared.current = true;
      setNote("Your old pin may still be shared. Retry clearing it.");
    });
  };

  const changeText = (value: string) => {
    addressVersion.current++;
    withdraw();
    setPendingPin(null);
    setText(value);
    setNote("");
    live.setTyping(value.trim() !== "");
  };

  const pick = (point: AddressSelection) => {
    changeText(point.label);
    live.setTyping(false);
    setPendingPin(point);
  };

  const sharePin = async () => {
    if (!pendingPin || live.saving) return;
    const version = addressVersion.current;
    const location = sharedLocation(pendingPin, exact);
    shared.current = true;
    setNote("");
    try {
      await live.setMyLocation(location);
      if (version === addressVersion.current) {
        setText(location.label.slice(0, 200));
        setPendingPin(null);
        setExact(false);
      }
    } catch (caught) {
      setNote(errorText(caught, "Couldn’t save your starting point. Retry sharing."));
    }
  };

  const locateMe = async (): Promise<LocateOutcome> => {
    const version = ++addressVersion.current;
    const outcome = await device.locate();
    if (outcome.ok && version === addressVersion.current) {
      const { lat, lon } = outcome.coords;
      pick({ lat, lon, label: outcome.label ?? `My location (${formatCoords(lat, lon)})` });
    }
    return outcome;
  };

  const saveSettings = async (settings: SessionSettings): Promise<void> => {
    setNote("");
    try {
      await live.setSettings(settings);
    } catch (caught) {
      setNote(errorText(caught, "Couldn't save that. Try again."));
    }
  };

  const changeVenueType = (value: AmenityValue): void => {
    window.clearTimeout(saveTimer.current);
    setDraft("");
    void saveSettings({ venue_type: value, custom_query: "" });
  };

  const changeCustom = (value: string): void => {
    setDraft(value);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(
      () => void saveSettings({ custom_query: normalizeQuery(value) }),
      SAVE_DELAY_MS
    );
  };

  const changeGoal = (value: Goal): void => {
    void saveSettings({ goal: value });
  };

  const find = async (): Promise<void> => {
    if (!isHost || ended || busy || live.saving || !session) return;
    if (pendingPin) {
      setNote("Share your starting point first, or clear it to search without yourself.");
      return;
    }
    if (text.trim() !== "" && text !== me?.label) {
      setNote("Pick your address from the list first.");
      return;
    }
    if (participants.filter((person) => person.lat !== null).length < 2) {
      setNote("Needs at least two addresses.");
      return;
    }

    setNote("");
    setRequesting(true);
    try {
      // A custom query still waiting to be saved must reach the server first.
      window.clearTimeout(saveTimer.current);
      const wanted = normalizeQuery(draft);
      await live.search(wanted);
    } catch (caught) {
      setNote(errorText(caught, "Search failed. Try again."));
    } finally {
      setRequesting(false);
    }
  };

  const endNow = async (): Promise<void> => {
    if (!window.confirm("End this session for everyone?")) return;
    try {
      await live.end();
    } catch (caught) {
      setNote(errorText(caught, "Couldn't end the session."));
    }
  };

  const leaveNow = async (): Promise<void> => {
    try {
      await live.leave();
      router.push("/");
    } catch (caught) {
      setNote(errorText(caught, "Couldn't leave the session."));
    }
  };

  if (state === "connecting") return <Connecting />;
  if (state === "needs_name") return <NameGate onSubmit={live.submitName} error={live.error} />;
  if (state === "not_found") return <Notice tag="Not found" />;
  if (state === "full") return <Notice tag="Session full" />;
  if (state === "error") return <Notice tag="Error" detail={live.error} />;

  if (ended) return <Notice tag="Session ended" />;
  const phase = busy ? "busy" : result ? "done" : "idle";
  const readOnly = !isHost || busy;
  const scene = participants.map((person) => ({
    color: COLORS[person.color_index % COLORS.length],
    filled: person.lat !== null,
  }));

  return (
    <MotionConfig reducedMotion="user">
      <main className="app room">
        <div className="panel-wrap" ref={wrapRef}>
          <FieldBackground containerRef={wrapRef} phase={phase} />

          <section className="panel">
            <div className="room-code">
              <div className="room-head">
                <span className="tag">{isHost ? "Host" : "Guest"}</span>
              </div>
              <div className="code-cells" ref={codeRef} role="img" aria-label={`Session code ${code}`}>
                {code.split("").map((char, index) => (
                  <span key={index} className="code-cell">
                    {char}
                  </span>
                ))}
              </div>
              <div className="room-actions">
                <button
                  type="button"
                  className="room-action"
                  data-done={copied === "code"}
                  onClick={() => void copy("code")}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    {copied === "code" ? (
                      <path d="M5 12l5 5 9-10" />
                    ) : (
                      <path d="M9 9h11v11H9zM5 15V5h10" />
                    )}
                  </svg>
                  {copied === "code" ? "Copied" : "Code"}
                </button>
                <button
                  type="button"
                  className="room-action"
                  data-done={copied === "link"}
                  onClick={() => void copy("link")}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    {copied === "link" ? (
                      <path d="M5 12l5 5 9-10" />
                    ) : (
                      <path d="M10 14l4-4M8.5 11.5l-2 2a3.5 3.5 0 0 0 5 5l2-2M15.5 12.5l2-2a3.5 3.5 0 0 0-5-5l-2 2" />
                    )}
                  </svg>
                  {copied === "link" ? "Copied" : "Link"}
                </button>
                {canShare && (
                  <button type="button" className="room-action" onClick={share}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 15V4M7 9l5-5 5 5M5 14v6h14v-6" />
                    </svg>
                    Share
                  </button>
                )}
                {isHost ? (
                  <button type="button" className="room-action" onClick={() => void endNow()}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                    End
                  </button>
                ) : (
                  <button type="button" className="room-action" onClick={() => void leaveNow()}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M10 5H5v14h5M14 8l4 4-4 4M18 12H9" />
                    </svg>
                    Leave
                  </button>
                )}
              </div>
            </div>

            <div className="share-note hint">
              <p>Everyone in this room can see your shared pin. Choose a nearby landmark or share a rounded area. Editing or clearing your pin removes it from the room.</p>
              {!isHost && <span>Your host will search once two or more people are ready.</span>}
            </div>

            <ul className="stops" data-busy={busy}>
              <AnimatePresence initial={false}>
                {participants.map((person, index) => {
                  const color = COLORS[person.color_index % COLORS.length];
                  const next = COLORS[(person.color_index + 1) % COLORS.length];
                  const located = person.lat !== null && person.lon !== null;
                  const editable = person.user_id === userId;
                  const typing =
                    person.user_id !== userId && !!presence[person.user_id]?.typing;
                  const status = typing ? "typing" : located ? "ready" : "waiting";
                  const rowState = editable
                    ? text.trim() === ""
                      ? "idle"
                      : located && text === person.label
                        ? "set"
                        : "typed"
                    : status === "ready"
                      ? "set"
                      : status === "typing"
                        ? "typed"
                        : "idle";

                  return (
                    <motion.li
                      key={person.user_id}
                      layout="position"
                      className="stop"
                      data-state={rowState}
                      data-level={LEVELS[rowState]}
                      data-color={color}
                      style={{ "--c": color, "--cn": next, "--i": index } as CSSProperties}
                      initial={{ opacity: 0, x: -18 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 18 }}
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    >
                      <span className="dot" aria-hidden="true" />
                      {editable ? (
                        <AddressInput
                          index={index}
                          label={`${person.display_name} (you)`}
                          value={text}
                          selectedLabel={pendingPin?.label ?? (located ? person.label : null)}
                          bias={device.coords}
                          nearbyOrigin={device.coords}
                          region={device.region}
                          onChange={changeText}
                          onSelect={pick}
                          onEnterWithoutSelection={() => void find()}
                          onLocate={locateMe}
                        />
                      ) : (
                        <>
                          <span className="peer-name">{person.display_name}</span>
                          {person.user_id === session?.host_id && <span className="tag">Host</span>}
                          <span
                            className="peer-status"
                            data-ready={status === "ready"}
                            aria-label={status === "ready" ? "Ready" : status === "typing" ? "Typing" : "Waiting"}
                          >
                            {status === "ready" ? (
                              <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M5 12l5 5 9-10" />
                              </svg>
                            ) : status === "typing" ? (
                              <span className="dots" aria-hidden="true">
                                <i />
                                <i />
                                <i />
                              </span>
                            ) : (
                              <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M8 12h8" />
                              </svg>
                            )}
                          </span>
                        </>
                      )}
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>

            <div className="share-note hint">
              {pendingPin && <>
                <label>
                  <input type="checkbox" checked={exact} disabled={live.saving}
                    onChange={(event) => setExact(event.target.checked)} />
                  Share the exact pin and address
                </label>
                {!exact && <span>Rounded to 0.01° before sharing. Travel times will be approximate.</span>}
                <button type="button" className="btn-solid" disabled={live.saving} onClick={() => void sharePin()}>
                  {exact ? "Share exact pin" : "Share approximate area"}
                </button>
              </>}
              <span role="status">{live.saving ? "Saving changes…" : pendingPin ? "Not shared yet" :
                me?.lat != null && text === me.label ? "Shared with the room" :
                text.trim() ? "Choose a suggestion to share a pin." : "No pin selected"}</span>
              {(text || me?.lat != null) && <button type="button" className="text-action"
                disabled={live.saving} onClick={() => changeText("")}>Clear my location</button>}
            </div>

            <OptionsBar
              customAvailable={customAvailable}
              venueType={session?.venue_type ?? "cafe"}
              goal={session?.goal ?? "fair"}
              customQuery={isHost ? draft : (session?.custom_query ?? "")}
              setVenueType={changeVenueType}
              setCustomQuery={changeCustom}
              onSubmitCustom={() => void find()}
              changeGoal={changeGoal}
              readOnly={readOnly}
            />

            {live.timedOut && <p role="status" className="hint">Search interrupted. The host can retry now.</p>}
            {isHost && <FindButton disabled={live.saving} busy={busy} onClick={() => void find()} />}

            <AnimatePresence>
              {shownError && (
                <motion.p
                  ref={alert}
                  key={shownError}
                  className="error"
                  role="alert"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                >
                  {shownError}
                </motion.p>
              )}
            </AnimatePresence>

            {busy && !result && (
              <div className="skeletons" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
            )}

            {result && (
              <ResultsPanel
                ranked={visible}
                hasMore={hasMore}
                onShowMore={showMore}
                people={result.people}
                active={active}
                setActive={setActive}
                goal={session?.goal ?? "fair"}
                routeError={roadRoutes.failed}
                retry={roadRoutes.retry}
                routesPending={roadRoutes.pending}
                onHover={setHovered}
              />
            )}

            <Credits />
          </section>
        </div>

        <MapView
          result={result}
          ranked={visible}
          active={active}
          hovered={hovered}
          busy={busy}
          setActive={setActive}
          routes={roadRoutes.routes}
          scene={scene}
        />

        {result && <MapJump />}
      </main>
    </MotionConfig>
  );
}
