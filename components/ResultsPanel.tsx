"use client";

import { motion } from "framer-motion";
import ResultCard from "./ResultCard";
import type { Goal, LocatedPerson, ScoredVenue } from "../lib/types";

type ResultsPanelProps = {
  ranked: ScoredVenue[];
  people: LocatedPerson[];
  active: number;
  goal: Goal;
  setActive: (index: number) => void;
  routesPending: boolean;
};

const list = {
  hidden: {},
  show: { transition: { staggerChildren: 0.11, delayChildren: 0.05 } },
};

const item = {
  hidden: { opacity: 0, y: 32, filter: "blur(10px)" },
  show: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { type: "spring" as const, stiffness: 240, damping: 26 },
  },
};

export default function ResultsPanel({
  ranked,
  people,
  active,
  goal,
  setActive,
  routesPending,
}: ResultsPanelProps) {
  if (ranked.length === 0) return null;

  const longestOverall = Math.max(1, ...ranked.map((venue) => venue.longest));

  return (
    <motion.div exit={{ opacity: 0, y: 12, transition: { duration: 0.18 } }}>
      <motion.ol className="results" variants={list} initial="hidden" animate="show">
        {ranked.map((venue, index) => (
          <motion.li
            key={`${venue.name}-${venue.lat}-${venue.lon}`}
            variants={item}
            layout="position"
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
          >
            <ResultCard
              venue={venue}
              index={index}
              active={index === active}
              people={people}
              longestOverall={longestOverall}
              goal={goal}
              onSelect={() => setActive(index)}
            />
          </motion.li>
        ))}
      </motion.ol>

      <p className="credits">
        <span>©</span>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
          OpenStreetMap
        </a>
        <a href="https://project-osrm.org/" target="_blank" rel="noopener noreferrer">
          OSRM
        </a>
        <a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">
          Geoapify
        </a>
        <a href="https://www.google.com/maps" target="_blank" rel="noopener noreferrer" translate="no">
          Google Maps
        </a>
        {routesPending && <span className="credits-pulse" aria-label="Loading routes" />}
      </p>
    </motion.div>
  );
}
