import type { Goal, ScoredVenue, Venue } from "../types";

// Bayesian average: a 5.0 from 3 reviews should not beat a 4.7 from 2,000.
const PRIOR_MEAN = 4.2;
const PRIOR_WEIGHT = 30;

// Venues this close to the best travel result are "close enough" and get
// ranked by rating instead of by raw travel time.
const TRAVEL_TOLERANCE_RATIO = 0.25;
const TRAVEL_TOLERANCE_SECONDS = 300;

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
  const byTravel = (a: ScoredVenue, b: ScoredVenue): number =>
    a[key] - b[key] || a.total - b.total;

  const sorted = [...scored].sort(byTravel);
  if (sorted.length === 0) return sorted;

  // For "total" the slack scales with group size (one slack per person).
  const slack = TRAVEL_TOLERANCE_SECONDS * (key === "total" ? sorted[0].times.length : 1);
  const limit = sorted[0][key] * (1 + TRAVEL_TOLERANCE_RATIO) + slack;

  const close = sorted.filter((venue) => venue[key] <= limit);
  const far = sorted.filter((venue) => venue[key] > limit);

  // Close enough: best-reviewed first, unrated last, ties broken by travel.
  close.sort(
    (a, b) =>
      (qualityScore(b) ?? -1) - (qualityScore(a) ?? -1) || byTravel(a, b)
  );

  return [...close, ...far];
}