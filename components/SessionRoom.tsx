"use client";

import "leaflet/dist/leaflet.css";
import "../app/exact-pin.css";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import gsap from "gsap";
import AddressInput from "./AddressInput";
import Credits from "./Credits";
import FieldBackground from "./FieldBackground";
import FindButton from "./FindButton";
import MapJump from "./MapJump";
import MapView from "./MapView";
import OptionsBar from "./OptionsBar";
import ResultsPanel from "./ResultsPanel";
import { useDeviceLocation, type LocateOutcome } from "../hooks/useDeviceLocation";
import { useMeetingSearch } from "../hooks/useMeetingSearch";
import { useRoadRoutes } from "../hooks/useRoadRoutes";
import { COLORS } from "../lib/constants";
import { formatCoords } from "../lib/geo/coords";
import { inviteUrl } from "../lib/session";
import type { AddressSelection, PersonInput } from "../lib/types";

type SessionRoomProps = { code: string; host: boolean };
type Me = { text: string; selected: AddressSelection | null };
type Peer = { name: string; status: "typing" | "ready"; angle: number; radius: number };

// DUMMY: stands in for the live session backend. These people "join" on a timer
// and get a location near yours when you search. Replace with the real connection.
const SIMULATED = [
  { name: "Maya", joinAt: 1800, readyAt: 4200, angle: 0.6, radius: 0.035 },
  { name: "Dev", joinAt: 3600, readyAt: 7000, angle: 2.4, radius: 0.05 },
  { name: "Sam", joinAt: 6200, readyAt: 9000, angle: 4.1, radius: 0.04 },
];

const GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export default function SessionRoom({ code, host }: SessionRoomProps) {
  const search = useMeetingSearch();
  const device = useDeviceLocation();
  const [me, setMe] = useState<Me>({ text: "", selected: null });
  const [peers, setPeers] = useState<Peer[]>([]);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLDivElement>(null);
  const activeVenue = search.ranked[search.active] ?? null;
  const roadRoutes = useRoadRoutes(search.result, activeVenue);

  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && "share" in navigator);
  }, []);

  // Simulated people joining.
  useEffect(() => {
    const timers = SIMULATED.flatMap((peer) => [
      window.setTimeout(
        () => setPeers((list) => [...list, { ...peer, status: "typing" }]),
        peer.joinAt
      ),
      window.setTimeout(
        () =>
          setPeers((list) =>
            list.map((entry) => (entry.name === peer.name ? { ...entry, status: "ready" } : entry))
          ),
        peer.readyAt
      ),
    ]);
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []);

  // The code scrambles into place, one character at a time.
  useEffect(() => {
    const cells = Array.from(codeRef.current?.querySelectorAll<HTMLElement>(".code-cell") ?? []);
    if (!cells.length || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = gsap.context(() => {
      cells.forEach((cell, index) => {
        const state = { p: 0 };
        let step = -1;
        gsap.fromTo(
          cell,
          { yPercent: 40, opacity: 0 },
          { yPercent: 0, opacity: 1, duration: 0.5, delay: index * 0.08, ease: "expo.out" }
        );
        gsap.to(state, {
          p: 1,
          duration: 0.9 + index * 0.12,
          delay: index * 0.08,
          ease: "none",
          onUpdate: () => {
            const next = Math.floor(state.p * 14);
            if (next === step) return;
            step = next;
            cell.textContent = state.p < 1 ? GLYPHS[Math.floor(Math.random() * GLYPHS.length)] : code[index];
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
  }, [code]);

  const copy = async (kind: "code" | "link"): Promise<void> => {
    try {
      await navigator.clipboard.writeText(kind === "code" ? code : inviteUrl(code));
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1400);
    } catch {
      // Clipboard blocked: nothing to do.
    }
  };

  const share = (): void => {
    void navigator.share({ url: inviteUrl(code) }).catch(() => undefined);
  };

  const locateMe = async (): Promise<LocateOutcome> => {
    const outcome = await device.locate();
    if (!outcome.ok) return outcome;
    const { lat, lon } = outcome.coords;
    const label = outcome.label ?? `My location (${formatCoords(lat, lon)})`;
    setMe({ text: label, selected: { lat, lon, label } });
    return outcome;
  };

  const find = async (): Promise<void> => {
    if (search.busy) return;
    const origin = me.selected;
    const ready = peers.filter((peer) => peer.status === "ready");
    if (!origin) {
      setNote("Pick your address first.");
      return;
    }
    if (!ready.length) {
      setNote("Nobody else is ready yet.");
      return;
    }
    setNote("");

    const others: PersonInput[] = ready.map((peer) => {
      const lat = origin.lat + Math.cos(peer.angle) * peer.radius;
      const lon =
        origin.lon +
        (Math.sin(peer.angle) * peer.radius) / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
      return { text: peer.name, selected: { lat, lon, label: peer.name } };
    });
    await search.searchPeople([{ text: me.text, selected: origin }, ...others]);
  };

  const phase = search.busy ? "busy" : search.result ? "done" : "idle";
  const meColor = COLORS[0];
  const meState = me.selected ? "set" : me.text.trim() ? "typed" : "idle";
  const meLevel = me.selected ? 2 : me.text.trim() ? 1 : 0;

  const scene = [
    { color: meColor, filled: !!me.selected },
    ...peers.map((peer, index) => ({
      color: COLORS[(index + 1) % COLORS.length],
      filled: peer.status === "ready",
    })),
  ];

  return (
    <MotionConfig reducedMotion="user">
      <main className="app room">
        <div className="panel-wrap" ref={wrapRef}>
          <FieldBackground containerRef={wrapRef} phase={phase} />

          <section className="panel">
            <div className="room-code">
              {host && (
                <div className="room-head">
                  <span className="tag">Host</span>
                </div>
              )}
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
              </div>
            </div>

            <ul className="stops" data-busy={search.busy}>
              <li
                className="stop"
                data-state={meState}
                data-level={meLevel}
                data-color={meColor}
                style={{ "--c": meColor, "--cn": COLORS[1], "--i": 0 } as CSSProperties}
              >
                <span className="dot" aria-hidden="true" />
                <AddressInput
                  index={0}
                  value={me.text}
                  selectedLabel={me.selected?.label ?? null}
                  bias={device.coords}
                  nearbyOrigin={device.coords}
                  region={device.region}
                  onChange={(value) => {
                    setNote("");
                    setMe({ text: value, selected: null });
                  }}
                  onSelect={(suggestion) =>
                    setMe({
                      text: suggestion.label,
                      selected: { lat: suggestion.lat, lon: suggestion.lon, label: suggestion.label },
                    })
                  }
                  onEnterWithoutSelection={() => void find()}
                  onLocate={locateMe}
                />
              </li>

              <AnimatePresence initial={false}>
                {peers.map((peer, index) => {
                  const color = COLORS[(index + 1) % COLORS.length];
                  const ready = peer.status === "ready";
                  return (
                    <motion.li
                      key={peer.name}
                      layout="position"
                      className="stop"
                      data-state={ready ? "set" : "typed"}
                      data-level={ready ? 2 : 1}
                      data-color={color}
                      style={
                        {
                          "--c": color,
                          "--cn": COLORS[(index + 2) % COLORS.length],
                          "--i": index + 1,
                        } as CSSProperties
                      }
                      initial={{ opacity: 0, x: -18 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    >
                      <span className="dot" aria-hidden="true" />
                      <span className="peer-name">{peer.name}</span>
                      <span
                        className="peer-status"
                        data-ready={ready}
                        aria-label={ready ? "Ready" : "Typing"}
                      >
                        {ready ? (
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M5 12l5 5 9-10" />
                          </svg>
                        ) : (
                          <span className="dots" aria-hidden="true">
                            <i />
                            <i />
                            <i />
                          </span>
                        )}
                      </span>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>

            <OptionsBar
              venueType={search.venueType}
              goal={search.goal}
              customQuery={search.customQuery}
              setVenueType={search.setVenueType}
              setCustomQuery={search.setCustomQuery}
              onSubmitCustom={() => void find()}
              changeGoal={search.changeGoal}
            />

            <FindButton busy={search.busy} onClick={() => void find()} />

            <AnimatePresence>
              {(search.error || note) && (
                <motion.p
                  key={search.error || note}
                  className="error"
                  role="alert"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                >
                  {search.error || note}
                </motion.p>
              )}
            </AnimatePresence>

            {search.busy && !search.result && (
              <div className="skeletons" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
            )}

            {search.result && (
              <ResultsPanel
                ranked={search.visible}
                hasMore={search.hasMore}
                onShowMore={search.showMore}
                people={search.result.people}
                active={search.active}
                setActive={search.setActive}
                routesPending={roadRoutes.pending}
                onHover={setHovered}
              />
            )}

            <Credits />
          </section>
        </div>

        <MapView
          result={search.result}
          ranked={search.visible}
          active={search.active}
          hovered={hovered}
          busy={search.busy}
          setActive={search.setActive}
          routes={roadRoutes.routes}
          scene={scene}
        />

        {search.result && <MapJump />}
      </main>
    </MotionConfig>
  );
}