"use client";

import { useEffect, useRef, useState } from "react";
import type { Suggestion } from "../lib/types";

export type SuggestionBias = { lat: number; lon: number } | null;

const moduleCache = new Map<string, Suggestion[]>();
const MODULE_CACHE_MAX = 200;

function normalizeQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, " ");
}

function cacheKey(query: string, bias: SuggestionBias): string {
  return `${normalizeQuery(query)}|${bias ? `${bias.lat.toFixed(1)},${bias.lon.toFixed(1)}` : "none"}`;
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

export function useAddressSuggestions(
  query: string,
  bias: SuggestionBias,
  selectedLabel: string | null
) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const text = normalizeQuery(query);
    if (text.length < 3 || text === normalizeQuery(selectedLabel ?? "")) {
      controllerRef.current?.abort();
      requestIdRef.current += 1;
      setLoading(false);
      setSuggestions([]);
      return;
    }

    const key = cacheKey(query, bias);
    const cached = moduleCache.get(key);
    if (cached) {
      controllerRef.current?.abort();
      requestIdRef.current += 1;
      setLoading(false);
      setSuggestions(cached);
      return;
    }

    const requestId = ++requestIdRef.current;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    const timeout = window.setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ q: query.trim() });
        if (bias) {
          params.set("lat", String(bias.lat));
          params.set("lon", String(bias.lon));
        }

        const response = await fetch(`/api/suggest?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          if (requestId === requestIdRef.current) setSuggestions([]);
          return;
        }

        const payload = (await response.json()) as {
          suggestions?: Suggestion[];
        };
        const next = Array.isArray(payload.suggestions)
          ? payload.suggestions.slice(0, 5)
          : [];

        if (requestId === requestIdRef.current) {
          setModuleCache(key, next);
          setSuggestions(next);
        }
      } catch {
        if (requestId === requestIdRef.current) setSuggestions([]);
      } finally {
        if (requestId === requestIdRef.current) setLoading(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [query, bias?.lat, bias?.lon, selectedLabel]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  return { suggestions, loading };
}
