import type { CSSProperties, PointerEvent } from "react";
import AnimatedNumber from "./AnimatedNumber";
import { COLORS, RESULTS_PAGE_SIZE } from "../lib/constants";
import { formatCount, formatKm, formatMinutes, formatRating } from "../lib/format";
import type { Goal, LocatedPerson, ScoredVenue } from "../lib/types";

type ResultCardProps = {
  goal: Goal;
  venue: ScoredVenue;
  index: number;
  active: boolean;
  people: LocatedPerson[];
  longestOverall: number;
  onSelect: () => void;
  onHover: (index: number | null) => void;
};

export default function ResultCard({
  goal,
  venue,
  index,
  active,
  people,
  longestOverall,
  onSelect,
  onHover,
}: ResultCardProps) {
  // New cards from "Show more" animate from 0 again instead of waiting for their index.
  const stagger = index % RESULTS_PAGE_SIZE;
  const onMove = (event: PointerEvent<HTMLDivElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--cx", `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty("--cy", `${event.clientY - rect.top}px`);
  };

  const hasRating = venue.rating !== undefined && !!venue.ratingCount;

  return (
    <div
      className={"card" + (active ? " on" : "")}
      onPointerMove={onMove}
      onPointerEnter={() => onHover(index)}
      onPointerLeave={() => onHover(null)}
    >
      <button
        type="button"
        className="card-hit"
        aria-pressed={active}
        aria-label={`Show ${venue.name}`}
        onClick={onSelect}
        onFocus={() => onHover(index)}
        onBlur={() => onHover(null)}
      />

      <div className="card-body">
        <div className="card-head">
          <span className="badge">{index + 1}</span>
          <span className="card-title">
            <span className="name">{venue.name}</span>
            {(hasRating || venue.googleMapsUri) && (
              <span className="card-sub">
                {hasRating && (
                  <span className="rating" title="Google Maps rating and reviews">
                    <svg className="star" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
                      <path
                        d="M6 .8l1.5 3.2 3.5.4-2.6 2.4.7 3.5L6 8.5 2.9 10.3l.7-3.5L1 4.4l3.5-.4z"
                        fill="currentColor"
                      />
                    </svg>
                    {formatRating(venue.rating as number)}
                    <span className="rating-count">{formatCount(venue.ratingCount as number)}</span>
                  </span>
                )}
                {venue.googleMapsUri && (
                  <a
                    className="card-out"
                    href={venue.googleMapsUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${venue.name} in Google Maps`}
                  >
                    <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
                      <path d="M3 9l6-6M4 3h5v5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </a>
                )}
              </span>
            )}
          </span>
          <span className="peak">
            <AnimatedNumber
              value={formatMinutes(goal === "total" ? venue.total : venue.longest)}
              delay={stagger * 120 + 250}
            />
            <span> min</span>
            <small>{goal === "total" ? "combined" : "longest"}</small>
          </span>
        </div>

        <div className="rows">
          {venue.times.map((time, personIndex) => {
            const person = people[personIndex];
            if (!person) return null;
            return (
              <div
                key={personIndex}
                className="row"
                style={
                  {
                    "--c": COLORS[person.colorIndex % COLORS.length],
                    "--w": Math.max(0.04, time / longestOverall),
                    "--r": personIndex,
                  } as CSSProperties
                }
              >
                <span className="row-dot" />
                <span className="traveller">{person.id == null ? person.label : `Person ${person.colorIndex + 1}`}</span>
                <span className="row-bar">
                  <span className="row-fill" />
                </span>
                <span className="row-val">
                  <AnimatedNumber
                    value={formatMinutes(time)}
                    delay={stagger * 120 + personIndex * 70 + 250}
                  />
                  {" min"}
                  <span className="row-km">{formatKm(venue.distances[personIndex] ?? 0)}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
