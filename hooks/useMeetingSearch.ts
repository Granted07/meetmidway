"use client";

import { useMemo, useState } from "react";
import { MAX_PEOPLE, RESULTS_PAGE_SIZE } from "../lib/constants";
import { reverseLabel } from "../lib/client/reverse";
import { formatCoords, parseLatLon } from "../lib/geo/coords";
import { sortVenues } from "../lib/geo/scoring";
import type {
  AmenityValue,
  Goal,
  LocatedPerson,
  PersonInput,
  ScoredVenue,
  SearchResult,
  Suggestion,
} from "../lib/types";

type MeetingApiResponse = {
  people: LocatedPerson[];
  scored: ScoredVenue[];
};

type MeetingApiError = {
  error?: {
    code?: string;
    message?: string;
    requestId?: string;
  };
};

type Row =
  | { query: string }
  | { query: string; lat: number; lon: number; label: string };

export function useMeetingSearch() {
  const [people, setPeople] = useState<PersonInput[]>([
    { text: "", selected: null },
    { text: "", selected: null },
  ]);
  const [venueType, setVenueTypeState] = useState<AmenityValue>("cafe");
  const [customQuery, setCustomQuery] = useState("");
  const [goal, setGoal] = useState<Goal>("fair");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [active, setActive] = useState(0);
  const [visibleCount, setVisibleCount] = useState(RESULTS_PAGE_SIZE);

  // Every candidate, best first. Only the first `visibleCount` are shown.
  const ranked = useMemo(
    () => (result ? sortVenues(result.scored, goal) : []),
    [result, goal]
  );
  const visible = useMemo(() => ranked.slice(0, visibleCount), [ranked, visibleCount]);
  const hasMore = ranked.length > visibleCount;

  const showMore = (): void => setVisibleCount((count) => count + RESULTS_PAGE_SIZE);

  // Picking a place type clears the custom search (a filled custom search replaces the type).
  const setVenueType = (value: AmenityValue): void => {
    setVenueTypeState(value);
    setCustomQuery("");
  };

  const setPerson = (index: number, value: string): void =>
    setPeople((list) =>
      list.map((person, personIndex) =>
        personIndex === index
          ? { text: value, selected: null }
          : person
      )
    );

  const addPerson = (): void => {
    setPeople((list) => (list.length < MAX_PEOPLE ? [...list, { text: "", selected: null }] : list));
  };

  const removePerson = (index: number): void =>
    setPeople((list) => list.filter((_, personIndex) => personIndex !== index));

  const selectSuggestion = (index: number, suggestion: Suggestion): void => {
    setPeople((list) =>
      list.map((person, personIndex) =>
        personIndex === index
          ? {
              text: suggestion.label,
              selected: {
                lat: suggestion.lat,
                lon: suggestion.lon,
                label: suggestion.label,
              },
            }
          : person
      )
    );
  };

  // Runs the search for an explicit list of people (so callers can search
  // right after changing someone without waiting for state to settle).
  async function runSearch(
    list: PersonInput[],
    options: { keepResult?: boolean } = {}
  ): Promise<void> {
    const rows = list
      .map((person): Row | null => {
        const query = person.text.trim();
        if (!query) return null;
        if (person.selected) {
          return {
            query,
            lat: person.selected.lat,
            lon: person.selected.lon,
            label: person.selected.label,
          };
        }
        // Typed "12.9716, 77.5946": search with the coordinates directly.
        const coords = parseLatLon(query);
        if (coords) {
          return { query, lat: coords.lat, lon: coords.lon, label: formatCoords(coords.lat, coords.lon) };
        }
        return { query };
      })
      .filter((row): row is Row => row !== null);

    if (rows.length < 2) {
      setBusy(false);
      setError("Add at least two locations.");
      return;
    }

    setBusy(true);
    setError("");
    if (!options.keepResult) setResult(null);

    try {
      setStatus("Locating everyone and checking travel times");
      const custom = customQuery.trim();
      const response = await fetch("/api/meeting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          people: rows,
          venueType,
          goal,
          ...(custom ? { customQuery: custom } : {}),
        }),
      });

      const payload = (await response.json()) as MeetingApiResponse | MeetingApiError;
      if (!response.ok) {
        const apiError = "error" in payload ? payload.error : undefined;
        throw new Error(apiError?.message || "Something went wrong. Try again.");
      }

      const success = payload as MeetingApiResponse;
      setResult({ people: success.people, scored: success.scored });
      setActive(0);
      setVisibleCount(RESULTS_PAGE_SIZE);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  async function findSpot(): Promise<void> {
    if (busy) return;
    await runSearch(people);
  }

  // A map pin was dropped somewhere new: use its latitude/longitude as that
  // person's location and search again. `resultIndex` is the person's position
  // in the last result, which skips empty form rows.
  async function movePerson(resultIndex: number, lat: number, lon: number): Promise<void> {
    if (busy) return;
    const filled = people.map((person, i) => (person.text.trim() ? i : -1)).filter((i) => i >= 0);
    const formIndex = filled[resultIndex] ?? resultIndex;
    if (formIndex < 0 || formIndex >= people.length) return;

    setBusy(true);
    setError("");
    const label = (await reverseLabel(lat, lon)) ?? `Dropped pin (${formatCoords(lat, lon)})`;
    const next = people.map((person, i) =>
      i === formIndex ? { text: label, selected: { lat, lon, label } } : person
    );
    setPeople(next);
    await runSearch(next, { keepResult: true });
  }

  // Exact-location marker dropped: use its lat/long for this person right away
  // (so nothing waits on the network), then swap in the street address.
  const setPersonLocation = (index: number, lat: number, lon: number): void => {
    const pending = `Dropped pin (${formatCoords(lat, lon)})`;
    setPeople((list) =>
      list.map((person, i) =>
        i === index ? { text: pending, selected: { lat, lon, label: pending } } : person
      )
    );
    void reverseLabel(lat, lon).then((label) => {
      if (!label) return;
      setPeople((list) =>
        list.map((person, i) =>
          i === index && person.selected?.lat === lat && person.selected?.lon === lon
            ? { text: label, selected: { lat, lon, label } }
            : person
        )
      );
    });
  };

  // Re-run the search with the current people, keeping the old result on screen.
  async function refreshSearch(): Promise<void> {
    if (busy) return;
    await runSearch(people, { keepResult: true });
  }

  // Live sessions: search an explicit list of people (the room keeps its own list).
  async function searchPeople(list: PersonInput[]): Promise<void> {
    if (busy) return;
    await runSearch(list);
  }

  const changeGoal = (nextGoal: Goal): void => {
    setGoal(nextGoal);
    setActive(0);
    setVisibleCount(RESULTS_PAGE_SIZE);
  };

  return {
    people,
    venueType,
    customQuery,
    goal,
    busy,
    status,
    error,
    result,
    active,
    ranked,
    visible,
    hasMore,
    showMore,
    setPerson,
    addPerson,
    removePerson,
    setVenueType,
    setCustomQuery,
    changeGoal,
    setActive,
    findSpot,
    searchPeople,
    movePerson,
    setPersonLocation,
    refreshSearch,
    selectSuggestion,
  };
}