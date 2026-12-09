import { geometricMedian } from "../geo/geometry";
import { scoreVenues } from "../geo/scoring";
import { AppError } from "../server/errors";
import type { AmenityValue, LocatedPerson, ScoredVenue } from "../types";
import { fetchVenues } from "./geoapify";
import { travelTimes } from "./osrm";

type PipelineInput = {
  people: LocatedPerson[];
  venueType: AmenityValue;
  customQuery: string;
  ip: string;
};

// Middle point -> venues -> road travel times -> scored venues. Shared by the solo and live routes.
export const runMeetingPipeline = async ({
  people,
  venueType,
  customQuery,
  ip,
}: PipelineInput): Promise<ScoredVenue[]> => {
  const seed = geometricMedian(people);
  const venues = (await fetchVenues(seed, venueType, ip, customQuery)).slice(
    0,
    Math.max(0, 100 - people.length)
  );
  if (!venues.length) {
    throw new AppError(
      customQuery
        ? `No places found for "${customQuery}" near the middle. Try different wording or pick a place type.`
        : "No places found near the middle. Try a different place type.",
      "NO_VENUES",
      404
    );
  }

  const travel = await travelTimes(people, venues);
  const scored = scoreVenues(venues, travel.durations, travel.distances);
  if (!scored.length) {
    throw new AppError(
      "None of the places nearby could be reached by road.",
      "NO_REACHABLE_VENUES",
      404
    );
  }

  return scored;
};