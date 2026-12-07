export type Coords = { lat: number; lon: number };

export function formatCoords(lat: number, lon: number): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

// Accepts "12.9716, 77.5946", "12.9716 77.5946", "(12.9716; 77.5946)" and degree signs.
// A bare space is only treated as a separator when both numbers have decimals,
// so house numbers like "221 15" are not mistaken for coordinates.
const PATTERN =
  /^\(?\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([,;]|\s)\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*\)?$/;

export function parseLatLon(text: string): Coords | null {
  const match = PATTERN.exec(text.trim());
  if (!match) return null;
  const [, latText, separator, lonText] = match;
  if (/\s/.test(separator) && !(latText.includes(".") && lonText.includes("."))) return null;
  const lat = Number(latText);
  const lon = Number(lonText);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

// Where the user is, used to rank search results: same state, then same
// country, then everything else. countryCode is lower-case ISO 3166-1 alpha-2.
export type Region = { state?: string; countryCode?: string };
