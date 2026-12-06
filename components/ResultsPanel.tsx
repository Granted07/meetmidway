"use client";

import type { CSSProperties } from "react";
import { useEffect, useRef } from "react";
import ResultCard from "./ResultCard";
import type { LocatedPerson, ScoredVenue } from "../lib/types";

type ResultsPanelProps = {
  ranked: ScoredVenue[];
  people: LocatedPerson[];
  active: number;
  setActive: (index: number) => void;
  routesPending: boolean;
  onHover: (index: number | null) => void;
};

export default function ResultsPanel({
  ranked,
  people,
  active,
  setActive,
  routesPending,
  onHover,
}: ResultsPanelProps) {
  const items = useRef<Array<HTMLLIElement | null>>([]);

  // Keep the selected card in view (e.g. after clicking a pin on the map).
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    items.current[active]?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "nearest",
    });
  }, [active, ranked]);

  if (ranked.length === 0) return null;

  const longestOverall = Math.max(1, ...ranked.map((venue) => venue.longest));

  return (
    <>
      <div className={"route-progress" + (routesPending ? " on" : "")} aria-hidden="true" />
      <ol className="results">
        {ranked.map((venue, index) => (
          <li
            key={`${venue.name}-${venue.lat}-${venue.lon}`}
            ref={(element) => {
              items.current[index] = element;
            }}
            style={{ "--i": index } as CSSProperties}
          >
            <ResultCard
              venue={venue}
              index={index}
              active={index === active}
              people={people}
              longestOverall={longestOverall}
              onSelect={() => setActive(index)}
              onHover={onHover}
            />
          </li>
        ))}
      </ol>
    </>
  );
}
