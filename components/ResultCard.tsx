import { COLORS, LETTERS } from "../lib/constants";
import { formatKm, formatMinutes, formatRating, formatCount } from "../lib/format";
import type { LocatedPerson, ScoredVenue } from "../lib/types";

type ResultCardProps = {
  venue: ScoredVenue;
  index: number;
  active: boolean;
  people: LocatedPerson[];
  longestOverall: number;
  onSelect: () => void;
};

export default function ResultCard({
  venue,
  index,
  active,
  people,
  longestOverall,
  onSelect,
}: ResultCardProps) {
  return (
    <button
      type="button"
      className={"card" + (active ? " on" : "")}
      onClick={onSelect}
    >
      <span className="head">
        <span className="badge">{LETTERS[index]}</span>
        <span className="name">
          {venue.googleMapsUri ? (
            <a
              href={venue.googleMapsUri}
              target="_blank"
              rel="noopener noreferrer"
              translate="no"
            >
              {venue.name}
            </a>
          ) : (
            venue.name
          )}
        </span>
      </span>
      {venue.rating !== undefined && venue.ratingCount ? (
        <span className="rating" title="Google Maps rating and number of reviews">
          <span className="star" aria-hidden="true">★</span>
          {formatRating(venue.rating)}
          <span className="rating-count">({formatCount(venue.ratingCount)})</span>
        </span>
      ) : null}
      <span className="meta">
        Longest trip {formatMinutes(venue.longest)} min,{" "}
        {formatMinutes(venue.total)} min combined
      </span>
      <span>
        {venue.times.map((time, personIndex) => {
          const person = people[personIndex];
          if (!person) return null;
          const color = COLORS[person.colorIndex % COLORS.length];
          return (
            <span key={personIndex} className="bar-row">
              <span className="bar-dot" style={{ background: color }} />
              <span
                className="bar"
                style={{
                  width: `${(time / longestOverall) * 100}%`,
                  background: color,
                }}
              />
              <span className="bar-min">
                {formatMinutes(time)} min ·{" "}
                {formatKm(venue.distances[personIndex] ?? 0)}
              </span>
            </span>
          );
        })}
      </span>
    </button>
  );
}
