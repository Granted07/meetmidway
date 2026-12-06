import ResultCard from "./ResultCard";
import type { LocatedPerson, ScoredVenue } from "../lib/types";

type ResultsPanelProps = {
  ranked: ScoredVenue[];
  people: LocatedPerson[];
  active: number;
  setActive: (index: number) => void;
  routesPending: boolean;
};

export default function ResultsPanel({
  ranked,
  people,
  active,
  setActive,
  routesPending,
}: ResultsPanelProps) {
  if (ranked.length === 0) return null;

  const longestOverall = Math.max(
    1,
    ...ranked.map((venue) => venue.longest)
  );

  return (
    <>
      <ol className="results">
        {ranked.map((venue, index) => (
          <li key={`${venue.name}-${venue.lat}-${venue.lon}`}>
            <ResultCard
              venue={venue}
              index={index}
              active={index === active}
              people={people}
              longestOverall={longestOverall}
              onSelect={() => setActive(index)}
            />
          </li>
        ))}
      </ol>
      <p className="note">
        Times and distances are by road (car) using OpenStreetMap data via OSRM.
        Solid lines are road routes; dashed lines are straight-line placeholders
        while routes load or are unavailable. Places and address search by{" "}
        <a
          href="https://www.geoapify.com/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Geoapify
        </a>{" "}
        © OpenStreetMap contributors. Ratings, review counts and some places come from{" "}
        <a
          href="https://www.google.com/maps"
          target="_blank"
          rel="noopener noreferrer"
          translate="no"
        >
          Google Maps
        </a>
        {routesPending && (
          <span className="route-loading"> Loading road routes</span>
        )}
      </p>
    </>
  );
}
