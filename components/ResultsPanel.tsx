import ResultCard from "./ResultCard";
import type { LocatedPerson, ScoredVenue } from "../lib/types";

type ResultsPanelProps = {
  ranked: ScoredVenue[];
  people: LocatedPerson[];
  active: number;
  setActive: (index: number) => void;
};

export default function ResultsPanel({
  ranked,
  people,
  active,
  setActive,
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
        Travel times are by car, using OpenStreetMap data. Lines on the map are straight lines, not routes.{" "}
        <a
          href="https://www.geoapify.com/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Places by Geoapify
        </a>
      </p>
    </>
  );
}
