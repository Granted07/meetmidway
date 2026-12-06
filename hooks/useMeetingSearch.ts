"use client";

import { useMemo, useState } from "react";
import { MAX_PEOPLE } from "../lib/constants";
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

export function useMeetingSearch() {
  const [people, setPeople] = useState<PersonInput[]>([
    { text: "", selected: null },
    { text: "", selected: null },
  ]);
  const [venueType, setVenueType] = useState<AmenityValue>("cafe|restaurant");
  const [goal, setGoal] = useState<Goal>("fair");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [active, setActive] = useState(0);

  const ranked = useMemo(
    () => (result ? sortVenues(result.scored, goal).slice(0, 3) : []),
    [result, goal]
  );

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

  async function findSpot(): Promise<void> {
    if (busy) return;

    const rows = people
      .map((person):
        | { query: string }
        | { query: string; lat: number; lon: number; label: string }
        | null => {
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
        return { query };
      })
      .filter((row): row is
        | { query: string }
        | { query: string; lat: number; lon: number; label: string } => row !== null);

    if (rows.length < 2) {
      setError("Add at least two locations.");
      return;
    }

    setBusy(true);
    setError("");
    setResult(null);

    try {
      setStatus("Locating everyone and checking travel times");
      const response = await fetch("/api/meeting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          people: rows,
          venueType,
          goal,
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
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  const changeGoal = (nextGoal: Goal): void => {
    setGoal(nextGoal);
    setActive(0);
  };

  return {
    people,
    venueType,
    goal,
    busy,
    status,
    error,
    result,
    active,
    ranked,
    setPerson,
    addPerson,
    removePerson,
    setVenueType,
    changeGoal,
    setActive,
    findSpot,
    selectSuggestion,
  };
}
