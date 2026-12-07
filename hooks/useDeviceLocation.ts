"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { reverseLookup } from "../lib/client/reverse";
import type { Coords, Region } from "../lib/geo/coords";

export type LocateErrorCode =
  | "unsupported"
  | "insecure"
  | "denied"
  | "unavailable"
  | "timeout"
  | "unknown";

export type LocateOutcome =
  | { ok: true; coords: Coords; accuracy: number; label: string | null }
  | { ok: false; error: { code: LocateErrorCode; message: string } };

const MESSAGES: Record<LocateErrorCode, string> = {
  unsupported: "This browser can't share your location. Type an address instead.",
  insecure: "Location only works on a secure (https) page.",
  denied:
    "Location access is blocked. Allow it for this site in your browser settings, then try again.",
  unavailable: "Couldn't work out where you are. Check that location services are on, then retry.",
  timeout: "Finding your location took too long. Try again.",
  unknown: "Something went wrong while getting your location. Try again.",
};

const fail = (code: LocateErrorCode): LocateOutcome => ({
  ok: false,
  error: { code, message: MESSAGES[code] },
});

// Gets the device position when locate() is called (from a click). The only
// other time it reads the position is silently on load, and only if the
// browser has ALREADY been granted permission, so nobody gets a surprise prompt.
// `region` (state + country) is what search results are ranked by.
export function useDeviceLocation() {
  const [coords, setCoords] = useState<Coords | null>(null);
  const [region, setRegion] = useState<Region | null>(null);
  const [locating, setLocating] = useState(false);
  const inflight = useRef<Promise<LocateOutcome> | null>(null);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) return;
    if (!window.isSecureContext || !navigator.permissions?.query) return;
    let cancelled = false;

    navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((status) => {
        if (cancelled || status.state !== "granted") return;
        navigator.geolocation.getCurrentPosition(
          (position) => {
            if (cancelled) return;
            const next = { lat: position.coords.latitude, lon: position.coords.longitude };
            setCoords(next);
            void reverseLookup(next.lat, next.lon).then((info) => {
              if (!cancelled && info?.region) setRegion(info.region);
            });
          },
          () => undefined,
          { timeout: 8000, maximumAge: 300000 }
        );
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  const locate = useCallback((): Promise<LocateOutcome> => {
    if (inflight.current) return inflight.current;
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      return Promise.resolve(fail("unsupported"));
    }
    if (!window.isSecureContext) return Promise.resolve(fail("insecure"));

    setLocating(true);
    const request = new Promise<LocateOutcome>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const next = { lat: position.coords.latitude, lon: position.coords.longitude };
          setCoords(next);
          const info = await reverseLookup(next.lat, next.lon);
          if (info?.region) setRegion(info.region);
          resolve({ ok: true, coords: next, accuracy: position.coords.accuracy, label: info?.label ?? null });
        },
        (failure) => {
          resolve(
            fail(
              failure.code === failure.PERMISSION_DENIED
                ? "denied"
                : failure.code === failure.POSITION_UNAVAILABLE
                  ? "unavailable"
                  : failure.code === failure.TIMEOUT
                    ? "timeout"
                    : "unknown"
            )
          );
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    }).finally(() => {
      inflight.current = null;
      setLocating(false);
    });

    inflight.current = request;
    return request;
  }, []);

  return { coords, region, locating, locate };
}
