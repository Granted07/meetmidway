"use client";

import type { CSSProperties } from "react";
import { useEffect, useRef } from "react";
import ResultCard from "./ResultCard";
import { RESULTS_PAGE_SIZE } from "../lib/constants";
import type { LocatedPerson, ScoredVenue } from "../lib/types";

type ResultsPanelProps = {
  ranked: ScoredVenue[];
  people: LocatedPerson[];
  active: number;
  setActive: (index: number) => void;
  routesPending: boolean;
  onHover: (index: number | null) => void;
  hasMore: boolean;
  onShowMore: () => void;
};

export default function ResultsPanel({
  ranked,
  people,
  active,
  setActive,
  routesPending,
  onHover,
  hasMore,
  onShowMore,
}: ResultsPanelProps) {
  const items = useRef<Array<HTMLLIElement | null>>([]);
  const first = ranked[0];

  // Keep the selected card in view (e.g. after clicking a pin on the map).
  // Keyed on the top venue, not the whole list, so "Show more" doesn't scroll.
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    items.current[active]?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "nearest",
    });
  }, [active, first?.lat, first?.lon]);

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
            style={{ "--i": index % RESULTS_PAGE_SIZE } as CSSProperties}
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
      {hasMore && (
        <button type="button" className="show-more" onClick={onShowMore}>
          Show more places
        </button>
      )}
    </>
  );
}