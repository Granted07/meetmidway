export type Suggestion = {
  id: string;
  primary: string;
  secondary: string;
  label: string;
  lat: number;
  lon: number;
  /**
   * Set on Google address suggestions. Google's autocomplete returns no
   * coordinates, so lat/lon are 0 until the pick is resolved via /api/place.
   */
  placeId?: string;
};

export type AddressSelection = {
  lat: number;
  lon: number;
  label: string;
};

export type PersonInput = {
  id: number;
  colorIndex: number;
  text: string;
  selected: AddressSelection | null;
};

export type Point = {
  lat: number;
  lon: number;
};

export type LocatedPerson = Point & {
  id?: number;
  label: string;
  colorIndex: number;
};

export type Venue = Point & {
  name: string;
  away: number;
  googlePlaceId?: string;
  googleMapsUri?: string;
  rating?: number;
  ratingCount?: number;
};

export type ScoredVenue = Omit<Venue, "away"> & {
  times: number[];
  distances: number[];
  total: number;
  longest: number;
};

export type SearchResult = {
  people: LocatedPerson[];
  scored: ScoredVenue[];
};

export type Goal = "fair" | "total";

export type AmenityValue = "cafe" | "restaurant" | "park" | "pub" | "club";

export type RoadRoute = {
  coordinates: Array<[number, number]>;
  durationSec: number;
  distanceM: number;
};
