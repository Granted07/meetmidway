"use client";

import { useEffect, useRef, useState } from "react";
import { formatCoords, parseLatLon, type Region } from "../lib/geo/coords";
import type { Suggestion } from "../lib/types";

export type SuggestionBias = { lat: number; lon: number } | null;
export type SuggestionMode = "search" | "nearby" | "coords";

const moduleCache = new Map<string, Suggestion[]>();
const MODULE_CACHE_MAX = 200;

function normalizeQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, " ");
}

function cacheKey(query: string, bias: SuggestionBias, region: Region | null): string {
  const where = bias ? `${bias.lat.toFixed(1)},${bias.lon.toFixed(1)}` : "none";
  const area = region?.countryCode ? `${region.countryCode}/${(region.state ?? "").toLowerCase()}` : "any";
  return `${normalizeQuery(query)}|${where}|${area}`;
}

function setModuleCache(key: string, value: Suggestion[]): void {
  moduleCache.delete(key);
  moduleCache.set(key, value);
  while (moduleCache.size > MODULE_CACHE_MAX) {
    const oldest = moduleCache.keys().next().value as string | undefined;
    if (!oldest) break;
    moduleCache.delete(oldest);
  }
}

/**
 * - typed text (3+ chars): address search, biased toward `bias` and ranked by
 *   `region` (same state, then same country, then foreign)
 * - typed "lat, lon": a single "use these coordinates" suggestion
 * - empty field + `nearbyOrigin` (set only after the user shared their location):
 *   places near the device
 */
export function useAddressSuggestions(
  query: string,
  bias: SuggestionBias,
  selectedLabel: string | null,
  nearbyOrigin: SuggestionBias = null,
  region: Region | null = null
) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [mode, setMode] = useState<SuggestionMode>("search");
  const [loading, setLoading] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const text = normalizeQuery(query);
    controllerRef.current?.abort();
    const requestId = ++requestIdRef.current;
    const clear = (): void => {
      setLoading(false);
      setSuggestions([]);
    };

    if (text && text === normalizeQuery(selectedLabel ?? "")) {
      clear();
      return;
    }

    const coords = parseLatLon(query);
    if (coords) {
      setLoading(false);
      setMode("coords");
      setSuggestions([
        {
          id: `coords-${coords.lat}-${coords.lon}`,
          primary: formatCoords(coords.lat, coords.lon),
          secondary: "Use these coordinates",
          label: formatCoords(coords.lat, coords.lon),
          lat: coords.lat,
          lon: coords.lon,
        },
      ]);
      return;
    }

    const controller = new AbortController();
    controllerRef.current = controller;

    const load = async (url: string, key: string, nextMode: SuggestionMode): Promise<void> => {
      setLoading(true);
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
          if (requestId === requestIdRef.current) setSuggestions([]);
          return;
        }
        const payload = (await response.json()) as { suggestions?: Suggestion[] };
        const next = Array.isArray(payload.suggestions) ? payload.suggestions.slice(0, 5) : [];
        if (requestId === requestIdRef.current) {
          setModuleCache(key, next);
          setMode(nextMode);
          setSuggestions(next);
        }
      } catch {
        if (requestId === requestIdRef.current) setSuggestions([]);
      } finally {
        if (requestId === requestIdRef.current) setLoading(false);
      }
    };

    // Empty field: offer places near the device, if the user already shared it.
    if (text.length === 0) {
      if (!nearbyOrigin) {
        clear();
        return;
      }
      const key = `nearby|${nearbyOrigin.lat.toFixed(2)},${nearbyOrigin.lon.toFixed(2)}`;
      const cached = moduleCache.get(key);
      if (cached) {
        setLoading(false);
        setMode("nearby");
        setSuggestions(cached);
        return;
      }
      void load(`/api/nearby?lat=${nearbyOrigin.lat}&lon=${nearbyOrigin.lon}`, key, "nearby");
      return () => controller.abort();
    }

    if (text.length < 3) {
      clear();
      return;
    }

    const key = cacheKey(query, bias, region);
    const cached = moduleCache.get(key);
    if (cached) {
      setLoading(false);
      setMode("search");
      setSuggestions(cached);
      return;
    }

    const timeout = window.setTimeout(() => {
      const params = new URLSearchParams({ q: query.trim() });
      if (bias) {
        params.set("lat", String(bias.lat));
        params.set("lon", String(bias.lon));
      }
      if (region?.countryCode) {
        params.set("cc", region.countryCode);
        if (region.state) params.set("state", region.state);
      }
      void load(`/api/suggest?${params.toString()}`, key, "search");
    }, 350);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [
    query,
    bias?.lat,
    bias?.lon,
    selectedLabel,
    nearbyOrigin?.lat,
    nearbyOrigin?.lon,
    region?.countryCode,
    region?.state,
  ]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  return { suggestions, loading, mode };
}
