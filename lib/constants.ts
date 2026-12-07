export const COLORS = [
  "#2D5BFF",
  "#E4375B",
  "#E09A00",
  "#1FA37A",
  "#8A4FFF",
  "#F2672A",
  "#00A6C8",
  "#7A8B00",
] as const;

export const MAX_PEOPLE = 8;
// Cards shown first, and added by each "Show more" click.
export const RESULTS_PAGE_SIZE = 8;
// Candidate venues kept per search (OSRM allows 100 coordinates in total).
export const VENUE_POOL_SIZE = 30;