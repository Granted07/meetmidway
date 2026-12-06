export type Point = {
  lat: number;
  lon: number;
};

export type LocatedPerson = Point & {
  label: string;
  colorIndex: number;
};

export type Venue = Point & {
  name: string;
  away: number;
};

export type ScoredVenue = Omit<Venue, "away"> & {
  times: number[];
  total: number;
  longest: number;
};

export type SearchResult = {
  people: LocatedPerson[];
  scored: ScoredVenue[];
};

export type Goal = "fair" | "total";

export type AmenityValue =
  | "cafe|restaurant"
  | "cafe"
  | "restaurant"
  | "pub|bar"
  | "library|community_centre";
