import { searchCenters } from "../geo/geometry";
import { scoreVenues } from "../geo/scoring";
import { AppError } from "../server/errors";
import type { AmenityValue, LocatedPerson, ScoredVenue, Venue } from "../types";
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
  const pools = await Promise.allSettled(
    searchCenters(people).map((center) => fetchVenues(center, venueType, ip, customQuery))
  );
  const unique = new Map<string, Venue>();
  for (const pool of pools) {
    if (pool.status === "rejected") continue;
    for (const venue of pool.value) {
      unique.set(venue.googlePlaceId ?? [venue.name, venue.lat, venue.lon].join("|"), venue);
    }
  }
  const venues = Array.from(unique.values()).slice(0, 100 - people.length);
  if (!venues.length) {
    const failed = pools.find((pool) => pool.status === "rejected");
    if (failed) throw failed.reason;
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
