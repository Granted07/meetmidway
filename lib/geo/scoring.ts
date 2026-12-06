import type { Goal, ScoredVenue, Venue } from "../types";

export function scoreVenues(venues: Venue[], durations: Array<Array<number | null>>): ScoredVenue[] {
  return venues
    .map((venue, venueIndex) => {
      const times = durations.map((row) => row[venueIndex]);
      if (times.some((time) => time == null)) return null;

      const validTimes = times as number[];
      return {
        name: venue.name,
        lat: venue.lat,
        lon: venue.lon,
        times: validTimes,
        total: validTimes.reduce((sum, time) => sum + time, 0),
        longest: Math.max(...validTimes),
      } satisfies ScoredVenue;
    })
    .filter((venue): venue is ScoredVenue => venue !== null);
}

export function sortVenues(scored: ScoredVenue[], goal: Goal): ScoredVenue[] {
  const key = goal === "total" ? "total" : "longest";
  return [...scored].sort((a, b) => a[key] - b[key] || a.total - b.total);
}
