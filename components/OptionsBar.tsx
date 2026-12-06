"use client";

import type { ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { AmenityValue, Goal } from "../lib/types";

type OptionsBarProps = {
  venueType: AmenityValue;
  goal: Goal;
  setVenueType: (value: AmenityValue) => void;
  changeGoal: (value: Goal) => void;
};

const cup = "M5 9h10v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V9ZM15 10h1.5a2.5 2.5 0 0 1 0 5H15M8 3v2M12 3v2";
const fork = "M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2 1.5-3 4-3 7v3h3";

const VENUES: Array<{ value: AmenityValue; label: string; icon: ReactNode }> = [
  {
    value: "cafe|restaurant",
    label: "Cafés and restaurants",
    icon: (
      <>
        <g transform="translate(-6 3) scale(.8)"><path d={cup} /></g>
        <g transform="translate(9.5 1.5) scale(.85)"><path d={fork} /></g>
      </>
    ),
  },
  { value: "cafe", label: "Cafés", icon: <path d={cup} /> },
  { value: "restaurant", label: "Restaurants", icon: <path d={fork} /> },
  { value: "pub|bar", label: "Pubs and bars", icon: <path d="M5 4h14l-7 8-7-8ZM12 12v8M8 20h8" /> },
  {
    value: "library|community_centre",
    label: "Libraries and community centres",
    icon: <path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4ZM5 17a3 3 0 0 1 3-3h10" />,
  },
];

const GOALS: Array<{ value: Goal; label: string }> = [
  { value: "fair", label: "Nobody far" },
  { value: "total", label: "Least total" },
];

export default function OptionsBar({
  venueType,
  goal,
  setVenueType,
  changeGoal,
}: OptionsBarProps) {
  const current = VENUES.find((venue) => venue.value === venueType) ?? VENUES[0];

  return (
    <div className="options">
      <div className="seg chips" role="radiogroup" aria-label="Place type">
        {VENUES.map((venue) => {
          const checked = venue.value === venueType;
          return (
            <motion.button
              key={venue.value}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={venue.label}
              title={venue.label}
              className="chip"
              onClick={() => setVenueType(venue.value)}
              whileTap={{ scale: 0.88 }}
            >
              {checked && (
                <motion.span
                  layoutId="venue-hl"
                  className="seg-hl"
                  transition={{ type: "spring", stiffness: 520, damping: 36 }}
                />
              )}
              <motion.svg
                viewBox="0 0 24 24"
                className="chip-icon"
                aria-hidden="true"
                whileHover={{ y: -2, rotate: -6 }}
                transition={{ type: "spring", stiffness: 500, damping: 18 }}
              >
                {venue.icon}
              </motion.svg>
            </motion.button>
          );
        })}
      </div>

      <div className="chip-label" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={current.value}
            initial={{ opacity: 0, y: 6, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -6, filter: "blur(4px)" }}
            transition={{ duration: 0.18 }}
          >
            {current.label}
          </motion.span>
        </AnimatePresence>
      </div>

      <div className="seg goals" role="radiogroup" aria-label="Best means">
        {GOALS.map((option) => {
          const checked = option.value === goal;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={checked}
              className="goal"
              onClick={() => changeGoal(option.value)}
            >
              {checked && (
                <motion.span
                  layoutId="goal-hl"
                  className="seg-hl"
                  transition={{ type: "spring", stiffness: 520, damping: 38 }}
                />
              )}
              <span className="goal-text">{option.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
