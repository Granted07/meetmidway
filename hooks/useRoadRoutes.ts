"use client";

import { useEffect, useRef, useState } from "react";
import type { RoadRoute, SearchResult, ScoredVenue } from "../lib/types";

type RouteCacheValue = RoadRoute | "failed";

const routeSessionCache = new Map<string, RouteCacheValue>();
const ROUTE_SESSION_CACHE_MAX = 500;

function roundCoordinate(value: number): string {
  return value.toFixed(5);
}

function routeKey(fromLat: number, fromLon: number, toLat: number, toLon: number): string {
  return [
    roundCoordinate(fromLat),
    roundCoordinate(fromLon),
    roundCoordinate(toLat),
    roundCoordinate(toLon),
  ].join(",");
}

function setCachedRoute(key: string, value: RouteCacheValue): void {
  routeSessionCache.delete(key);
  routeSessionCache.set(key, value);
  while (routeSessionCache.size > ROUTE_SESSION_CACHE_MAX) {
    const oldest = routeSessionCache.keys().next().value as string | undefined;
    if (!oldest) break;
    routeSessionCache.delete(oldest);
  }
}

export function useRoadRoutes(
  result: SearchResult | null,
  target: ScoredVenue | null
) {
  const [routes, setRoutes] = useState<Array<RoadRoute | null>>([]);
  const [pending, setPending] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const requestVersionRef = useRef(0);

  useEffect(() => {
    controllerRef.current?.abort();
    const version = ++requestVersionRef.current;
    const controller = new AbortController();
    controllerRef.current = controller;

    if (!result || !target) {
      setRoutes([]);
      setPending(false);
      return;
    }

    setRoutes(new Array<RoadRoute | null>(result.people.length).fill(null));

    let cancelled = false;
    setPending(true);

    void (async () => {
      for (let personIndex = 0; personIndex < result.people.length; personIndex++) {
        if (cancelled || version !== requestVersionRef.current) break;

        const person = result.people[personIndex];
        const key = routeKey(person.lat, person.lon, target.lat, target.lon);
        const cached = routeSessionCache.get(key);

        if (cached === "failed") continue;
        if (cached) {
          setRoutes((current) => {
            const next = [...current];
            next[personIndex] = cached;
            return next;
          });
          continue;
        }

        try {
          const params = new URLSearchParams({
            fromLat: String(person.lat),
            fromLon: String(person.lon),
            toLat: String(target.lat),
            toLon: String(target.lon),
          });
          const response = await fetch(`/api/route?${params.toString()}`, {
            signal: controller.signal,
          });

          if (!response.ok) throw new Error("Road route unavailable");
          const route = (await response.json()) as RoadRoute;
          if (!cancelled && version === requestVersionRef.current) {
            setCachedRoute(key, route);
            setRoutes((current) => {
              const next = [...current];
              next[personIndex] = route;
              return next;
            });
          }
        } catch {
          if (!cancelled && version === requestVersionRef.current) {
            setCachedRoute(key, "failed");
          }
        }
      }

      if (!cancelled && version === requestVersionRef.current) {
        setPending(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [result, target?.lat, target?.lon]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  return { routes, pending };
}
