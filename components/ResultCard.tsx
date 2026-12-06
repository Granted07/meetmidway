"use client";

import { useRef } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { AnimatePresence, motion, useMotionValue, useSpring } from "framer-motion";
import CountUp from "./CountUp";
import { COLORS, LETTERS } from "../lib/constants";
import { formatKm, formatMinutes, formatRating, formatCount } from "../lib/format";
import type { Goal, LocatedPerson, ScoredVenue } from "../lib/types";

type ResultCardProps = {
  venue: ScoredVenue;
  index: number;
  active: boolean;
  people: LocatedPerson[];
  longestOverall: number;
  goal: Goal;
  onSelect: () => void;
};

export default function ResultCard({
  venue,
  index,
  active,
  people,
  longestOverall,
  goal,
  onSelect,
}: ResultCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const tiltX = useSpring(rx, { stiffness: 220, damping: 20 });
  const tiltY = useSpring(ry, { stiffness: 220, damping: 20 });

  const handleMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.pointerType === "touch") return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    el.style.setProperty("--mx", `${x}px`);
    el.style.setProperty("--my", `${y}px`);
    ry.set((x / rect.width - 0.5) * 7);
    rx.set(-(y / rect.height - 0.5) * 7);
  };

  const handleLeave = (): void => {
    rx.set(0);
    ry.set(0);
  };

  const handleKey = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect();
    }
  };

  const primary = goal === "total" ? venue.total : venue.longest;
  const secondary = goal === "total" ? venue.longest : venue.total;
  const primaryCap = goal === "total" ? "combined" : "longest";
  const secondaryCap = goal === "total" ? "longest" : "combined";
  const baseDelay = 0.25 + index * 0.1;

  return (
    <motion.div
      ref={ref}
      role="button"
      tabIndex={0}
      aria-pressed={active}
      className="card"
      data-active={active}
      style={{ rotateX: tiltX, rotateY: tiltY, transformPerspective: 900 }}
      onClick={onSelect}
      onKeyDown={handleKey}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      whileTap={{ scale: 0.985 }}
    >
      {active && (
        <motion.span
          layoutId="active-card"
          className="card-outline"
          transition={{ type: "spring", stiffness: 420, damping: 38 }}
        />
      )}

      <span className="head">
        <span className="badge">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={LETTERS[index]}
              initial={{ y: 12, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -12, opacity: 0 }}
              transition={{ type: "spring", stiffness: 500, damping: 30 }}
            >
              {LETTERS[index]}
            </motion.span>
          </AnimatePresence>
        </span>
        <span className="name">
          {venue.googleMapsUri ? (
            <a
              href={venue.googleMapsUri}
              target="_blank"
              rel="noopener noreferrer"
              translate="no"
              onClick={(event) => event.stopPropagation()}
            >
              {venue.name}
            </a>
          ) : (
            venue.name
          )}
        </span>
        {venue.rating !== undefined && venue.ratingCount ? (
          <span className="rating" title="Google Maps rating and number of reviews">
            <span className="star" aria-hidden="true">★</span>
            {formatRating(venue.rating)}
            <span className="rating-count">({formatCount(venue.ratingCount)})</span>
          </span>
        ) : null}
      </span>

      <span className="stats">
        <span className="stat main">
          <span className="stat-row">
            <CountUp className="num" value={formatMinutes(primary)} delay={baseDelay} />
            <span className="unit">min</span>
          </span>
          <span className="cap">{primaryCap}</span>
        </span>
        <span className="stat side">
          <span className="stat-row">
            <CountUp className="num" value={formatMinutes(secondary)} delay={baseDelay + 0.1} />
            <span className="unit">min</span>
          </span>
          <span className="cap">{secondaryCap}</span>
        </span>
      </span>

      <span className="bars">
        {venue.times.map((time, personIndex) => {
          const person = people[personIndex];
          if (!person) return null;
          const color = COLORS[person.colorIndex % COLORS.length];
          return (
            <span
              key={personIndex}
              className="bar-row"
              style={{ "--c": color } as React.CSSProperties}
            >
              <span className="bar-dot" />
              <span className="bar-track">
                <motion.span
                  className="bar"
                  initial={{ width: "0%" }}
                  animate={{ width: `${(time / longestOverall) * 100}%` }}
                  transition={{
                    type: "spring",
                    stiffness: 90,
                    damping: 20,
                    delay: baseDelay + personIndex * 0.07,
                  }}
                />
              </span>
              <span className="bar-min">
                {formatMinutes(time)} min · {formatKm(venue.distances[personIndex] ?? 0)}
              </span>
            </span>
          );
        })}
      </span>
    </motion.div>
  );
}
