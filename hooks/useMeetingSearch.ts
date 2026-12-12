"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_PEOPLE } from "../lib/constants";
import { reverseLabel } from "../lib/client/reverse";
import { formatCoords, parseLatLon } from "../lib/geo/coords";
import { useRankedResults } from "./useRankedResults";
import type { AddressSelection, AmenityValue, Goal, PersonInput, SearchResult } from "../lib/types";

const empty = (id: number, colorIndex: number): PersonInput => ({ id, colorIndex, text: "", selected: null });

export function useMeetingSearch() {
  const [people, setPeople] = useState([empty(0, 0), empty(1, 1)]);
  const nextId = useRef(2);
  const [venueType, setVenue] = useState<AmenityValue>("cafe");
  const [customQuery, setQuery] = useState("");
  const [goal, changeGoal] = useState<Goal>("fair");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [invalidId, setInvalidId] = useState<number | null>(null);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [stale, setStale] = useState(false);
  const current = useRef<AbortController | null>(null);
  const ranking = useRankedResults(result?.scored ?? null, goal);

  useEffect(() => () => current.current?.abort(), []);

  function invalidate() {
    current.current?.abort();
    current.current = null;
    setBusy(false);
    setError("");
    setInvalidId(null);
    if (result) setStale(true);
    setResult(null);
  }

  function setVenueType(value: AmenityValue) {
    if (value !== venueType || customQuery) invalidate();
    setVenue(value);
    setQuery("");
  }

  function setCustomQuery(value: string) {
    invalidate();
    setQuery(value);
  }

  function updatePerson(id: number, text: string, selected: AddressSelection | null) {
    if (!people.some((p) => p.id === id)) return;
    invalidate();
    setPeople((list) => list.map((p) => p.id === id ? { ...p, text, selected } : p));
  }

  function addPerson() {
    if (people.length >= MAX_PEOPLE) return;
    const color = Array.from({ length: MAX_PEOPLE }, (_, i) => i)
      .find((i) => !people.some((p) => p.colorIndex === i));
    if (color === undefined) return;
    const person = empty(nextId.current++, color);
    setPeople((list) => [...list, person]);
  }

  function removePerson(id: number) {
    invalidate();
    setPeople((list) => list.filter((p) => p.id !== id));
  }

  async function runSearch(list: PersonInput[]) {
    current.current?.abort();
    const rows = list.filter((person) => person.text.trim()).map(({ id, colorIndex, text, selected }) => {
      const query = text.trim();
      const coords = selected ?? parseLatLon(query);
      return { id, colorIndex, query, ...coords, label: selected?.label ?? query };
    });
    if (rows.length < 2) {
      setBusy(false);
      const missing = list.find((p) => !p.text.trim());
      setInvalidId(missing?.id ?? null);
      setError("Enter at least two starting locations.");
      return;
    }
    const request = new AbortController();
    current.current = request;
    setBusy(true);
    setInvalidId(null);
    setError("");
    setResult(null);
    setStale(false);
    try {
      const response = await fetch("/api/meeting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ people: rows, venueType, goal, customQuery: customQuery.trim() }),
        signal: request.signal,
      });
      const payload = await response.json().catch(() => null);
      if (request.signal.aborted) return;
      if (!response.ok || !payload?.scored) {
        setInvalidId(payload?.error?.personId ?? null);
        setError(payload?.error?.message ?? "Search failed. Please try again.");
        return;
      }
      setResult({ people: payload.people, scored: payload.scored });
    } catch {
      if (!request.signal.aborted) setError("Couldn’t reach the search service. Check your connection and retry.");
    } finally {
      if (request === current.current) {
        setBusy(false);
        current.current = null;
      }
    }
  }

  // The coordinates are authoritative. A late street name may only update the same pin.
  function putPin(id: number, lat: number, lon: number) {
    const label = `Dropped pin (${formatCoords(lat, lon)})`;
    const next = people.map((p) => p.id === id ? { ...p, text: label, selected: { lat, lon, label } } : p);
    invalidate();
    setPeople(next);
    void reverseLabel(lat, lon).then((name) => {
      if (!name) return;
      setPeople((list) => list.map((p) =>
        p.id === id && p.selected?.lat === lat && p.selected.lon === lon
          ? { ...p, text: name, selected: { lat, lon, label: name } } : p));
    });
    return next;
  }

  async function movePerson(index: number, lat: number, lon: number) {
    const id = result?.people[index]?.id;
    if (busy || id == null || !people.some((p) => p.id === id)) return;
    await runSearch(putPin(id, lat, lon));
  }

  return {
    people, venueType, customQuery, goal, busy, error, invalidId, result, stale,
    ...ranking, addPerson, removePerson, setVenueType, setCustomQuery, changeGoal, movePerson,
    setPerson: (id: number, value: string) => updatePerson(id, value, null),
    selectSuggestion: (id: number, s: AddressSelection) => updatePerson(id, s.label, s),
    setPersonLocation: putPin,
    findSpot: async () => { if (!busy) await runSearch(people); },
  };
}
