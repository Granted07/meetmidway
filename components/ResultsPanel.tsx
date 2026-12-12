"use client";

import type { CSSProperties } from "react";
import { useEffect, useRef } from "react";
import ResultCard from "./ResultCard";
import { RESULTS_PAGE_SIZE } from "../lib/constants";
import type { Goal, LocatedPerson, ScoredVenue } from "../lib/types";

type ResultsPanelProps = {
  ranked: ScoredVenue[];
  people: LocatedPerson[];
  active: number;
  setActive: (index: number) => void;
  routesPending: boolean;
  goal: Goal;
  routeError: boolean;
  retry: () => void;
  onHover: (index: number | null) => void;
  hasMore: boolean;
  onShowMore: () => void;
};

export default function ResultsPanel({
  ranked,
  people,
  active,
  setActive,
  routesPending, goal, routeError, retry,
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
      <div className="results-info">
        <h2>Estimated drive times</h2>
        <p className="hint">Ranked by {goal === "fair" ? "longest drive" : "combined travel time"} among places found.</p>
      </div>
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
              goal={goal}
              venue={venue}
              index={index}
              active={index === active}
              people={people}
              longestOverall={longestOverall}
              onSelect={() => setActive(index)}
              onHover={onHover}
            />
            {active === index && routeError && (
              <div className="route-warning" role="status">
                Some road routes are unavailable. Dotted lines only show direction.
                <button type="button" disabled={routesPending} onClick={retry}>Retry routes</button>
              </div>
            )}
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
