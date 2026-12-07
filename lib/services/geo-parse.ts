import type { Suggestion } from "../types";

type Raw = Record<string, unknown>;
type Root = {
  results?: Raw[];
  features?: Array<{ geometry?: { coordinates?: unknown }; properties?: Raw }>;
};

// A suggestion plus the region it belongs to (used for ranking, ignored by the UI).
export type PlaceSuggestion = Suggestion & { state?: string; countryCode?: string };

const str = (value: unknown): string => (typeof value === "string" ? value : "");
const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

// Reads Geoapify (results[] or GeoJSON features) and Photon (GeoJSON features) responses.
export function parsePlaces(data: unknown, limit = 6): PlaceSuggestion[] {
  const root = (data ?? {}) as Root;
  const out: PlaceSuggestion[] = [];
  const seen = new Set<string>();

  const add = (
    id: string,
    primary: string,
    secondary: string,
    label: string,
    lat: number,
    lon: number,
    state: string,
    countryCode: string
  ) => {
    if (!primary) return;
    const key = `${primary}|${secondary}`.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      id,
      primary,
      secondary,
      label: label || [primary, secondary].filter(Boolean).join(", "),
      lat,
      lon,
      ...(state ? { state } : {}),
      ...(countryCode ? { countryCode: countryCode.toLowerCase() } : {}),
    });
  };

  (root.results ?? []).forEach((r, index) => {
    const lat = num(r.lat);
    const lon = num(r.lon);
    if (lat === null || lon === null) return;
    const primary = str(r.name) || str(r.address_line1) || str(r.formatted);
    add(
      str(r.place_id) || `geo-${index}-${lat}-${lon}`,
      primary,
      str(r.address_line2),
      str(r.formatted),
      lat,
      lon,
      str(r.state),
      str(r.country_code)
    );
  });

  (root.features ?? []).forEach((feature, index) => {
    const p = feature.properties ?? {};
    let lat = num(p.lat);
    let lon = num(p.lon);
    const geoapify = lat !== null && lon !== null;
    const coordinates = feature.geometry?.coordinates;
    if (!geoapify && Array.isArray(coordinates)) {
      lon = num(coordinates[0]);
      lat = num(coordinates[1]);
    }
    if (lat === null || lon === null) return;

    if (geoapify) {
      add(
        str(p.place_id) || `geo-${index}-${lat}-${lon}`,
        str(p.name) || str(p.address_line1),
        str(p.address_line2),
        str(p.formatted),
        lat,
        lon,
        str(p.state),
        str(p.country_code)
      );
      return;
    }

    const name = str(p.name);
    const primary = [str(p.housenumber), str(p.street)].filter(Boolean).join(" ") || name;
    const parts = [str(p.city) || name, str(p.state), str(p.postcode), str(p.country)].filter(
      (part, i, all) => part && all.indexOf(part) === i && part !== primary
    );
    add(
      `photon-${num(p.osm_id) ?? index}-${lat}-${lon}`,
      primary,
      parts.join(", "),
      [primary, ...parts].join(", "),
      lat,
      lon,
      str(p.state),
      str(p.countrycode)
    );
  });

  return out.slice(0, limit);
}
