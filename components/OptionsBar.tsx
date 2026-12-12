"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { AmenityValue, Goal } from "../lib/types";

type OptionsBarProps = {
  venueType: AmenityValue;
  goal: Goal;
  customQuery: string;
  setVenueType: (value: AmenityValue) => void;
  setCustomQuery: (value: string) => void;
  onSubmitCustom: () => void;
  changeGoal: (value: Goal) => void;
  readOnly?: boolean;
  customAvailable: boolean;
};

const cup = "M5 9h10v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V9ZM15 10h1.5a2.5 2.5 0 0 1 0 5H15M8 3v2M12 3v2";
const fork = "M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2 1.5-3 4-3 7v3h3";

const VENUES: Array<{ value: AmenityValue; label: string; icon: ReactNode }> = [
  { value: "cafe", label: "Cafés", icon: <path d={cup} /> },
  { value: "restaurant", label: "Restaurants", icon: <path d={fork} /> },
  { value: "park", label: "Parks", icon: <path d="M12 3l5 7h-3l4 6H6l4-6H7l5-7ZM12 16v5" /> },
  {
    value: "pub",
    label: "Pubs",
    icon: <path d="M6 7h9v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7ZM15 10h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2M6 7a2.5 2.5 0 0 1 2.5-3H12a3 3 0 0 1 3 3M9.5 11v6" />,
  },
  {
    value: "club",
    label: "Clubs",
    icon: <path d="M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />,
  },
];

const GOALS: Array<{ value: Goal; label: string }> = [
  { value: "fair", label: "Shortest longest trip" },
  { value: "total", label: "Least total travel" },
];

function navigate(event: KeyboardEvent<HTMLDivElement>) {
  const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
  if (!keys.includes(event.key)) return;
  const radios = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"));
  const index = radios.indexOf(event.target as HTMLButtonElement);
  if (index < 0) return;
  event.preventDefault();
  const step = ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1;
  const next = event.key === "Home" ? 0 : event.key === "End" ? radios.length - 1 :
    (index + step + radios.length) % radios.length;
  radios[next].focus();
  radios[next].click();
}

export default function OptionsBar({
  venueType,
  goal,
  customQuery,
  setVenueType,
  setCustomQuery,
  onSubmitCustom,
  changeGoal,
  readOnly = false,
  customAvailable,
}: OptionsBarProps) {
  const current = VENUES.find((venue) => venue.value === venueType) ?? VENUES[0];
  // A filled custom search replaces the place type.
  const customActive = customQuery.trim().length > 0;

  return (
    <div className="options" data-readonly={readOnly}>
      <div className="seg chips" role="radiogroup" onKeyDown={navigate} aria-label="Place type">
        {VENUES.map((venue) => {
          const checked = !customActive && venue.value === venueType;
          return (
            <motion.button
              key={venue.value}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked || (customActive && venue === VENUES[0]) ? 0 : -1}
              aria-label={venue.label}
              title={venue.label}
              className="chip"
              disabled={readOnly}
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
            key={customActive ? "custom" : current.value}
            initial={{ opacity: 0, y: 6, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -6, filter: "blur(4px)" }}
            transition={{ duration: 0.18 }}
          >
            {customActive ? "Custom search" : current.label}
          </motion.span>
        </AnimatePresence>
      </div>

      {(customAvailable || customActive) && (
        <>
          <label className="field-label" htmlFor="custom-place">Or search by name or type</label>
          <div className="custom-search" data-active={customActive}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="M20 20l-4.2-4.2" />
            </svg>
            <input
              type="text"
              aria-label="Custom place search"
              id="custom-place"
              placeholder="Pizza, bookshop…"
              maxLength={80}
              autoComplete="off"
              spellCheck={false}
              value={customQuery}
              readOnly={readOnly}
              onChange={(event) => setCustomQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") onSubmitCustom();
              }}
            />
            {customQuery && !readOnly && (
              <button
                type="button"
                className="icon"
                aria-label="Clear custom search"
                onClick={() => setCustomQuery("")}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            )}
          </div>
        </>
      )}
      <div className="seg goals" role="radiogroup" onKeyDown={navigate} aria-label="Best means">
        {GOALS.map((option) => {
          const checked = option.value === goal;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              className="goal"
              disabled={readOnly}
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
      <p className="hint">{goal === "fair"
        ? "Keep the longest individual drive as short as possible."
        : "Minimize everyone’s combined driving time."}</p>
    </div>
  );
}
