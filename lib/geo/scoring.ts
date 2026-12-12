import type { Goal, ScoredVenue, Venue } from "../types";

// Bayesian average: a 5.0 from 3 reviews should not beat a 4.7 from 2,000.
const PRIOR_MEAN = 4.2;
const PRIOR_WEIGHT = 30;

export function qualityScore(venue: { rating?: number; ratingCount?: number }): number | null {
  if (typeof venue.rating !== "number" || !venue.ratingCount) return null;
  const count = venue.ratingCount;
  return (
    (count / (count + PRIOR_WEIGHT)) * venue.rating +
    (PRIOR_WEIGHT / (count + PRIOR_WEIGHT)) * PRIOR_MEAN
  );
}

export function scoreVenues(
  venues: Venue[],
  durations: Array<Array<number | null>>,
  distances: Array<Array<number | null>>
): ScoredVenue[] {
  return venues
    .map((venue, venueIndex) => {
      const times = durations.map((row) => row[venueIndex]);
      const venueDistances = distances.map((row) => row[venueIndex]);
      if (times.some((time) => time == null) || venueDistances.some((distance) => distance == null)) {
        return null;
      }

      const validTimes = times as number[];
      const validDistances = venueDistances as number[];
      const scoredVenue: ScoredVenue = {
        name: venue.name,
        lat: venue.lat,
        lon: venue.lon,
        ...(venue.googlePlaceId ? { googlePlaceId: venue.googlePlaceId } : {}),
        ...(venue.googleMapsUri ? { googleMapsUri: venue.googleMapsUri } : {}),
        ...(typeof venue.rating === "number" ? { rating: venue.rating } : {}),
        ...(typeof venue.ratingCount === "number" ? { ratingCount: venue.ratingCount } : {}),
        times: validTimes,
        distances: validDistances,
        total: validTimes.reduce((sum, time) => sum + time, 0),
        longest: Math.max(...validTimes),
      };
      return scoredVenue;
    })
    .filter((venue): venue is ScoredVenue => venue !== null);
}

export function sortVenues(scored: ScoredVenue[], goal: Goal): ScoredVenue[] {
  const key = goal === "total" ? "total" : "longest";
  const secondary = goal === "total" ? "longest" : "total";
  // A rating may break a tie, but cannot make a slower trip win.
  return [...scored].sort((a, b) =>
    a[key] - b[key] ||
    a[secondary] - b[secondary] ||
    (qualityScore(b) ?? -1) - (qualityScore(a) ?? -1)
  );
}
