import type { Region } from "../geo/coords";

export type ReverseInfo = { label: string; region: Region | null };

// Turns coordinates into a readable address plus the state/country they are in.
// Returns null on any failure so callers can fall back to raw coordinates.
export async function reverseLookup(
  lat: number,
  lon: number,
  timeoutMs = 4000
): Promise<ReverseInfo | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`/api/reverse?lat=${lat}&lon=${lon}`, {
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      place?: { label?: string; state?: string; countryCode?: string } | null;
    };
    const label = data.place?.label?.trim();
    if (!label) return null;
    const countryCode = data.place?.countryCode?.trim().toLowerCase();
    return {
      label,
      region: countryCode ? { countryCode, state: data.place?.state?.trim() || undefined } : null,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function reverseLabel(lat: number, lon: number, timeoutMs = 4000): Promise<string | null> {
  return (await reverseLookup(lat, lon, timeoutMs))?.label ?? null;
}
