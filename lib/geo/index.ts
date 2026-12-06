// @ts-nocheck
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Address -> coordinates (OpenStreetMap Nominatim, free, max 1 request/second)
export async function geocode(query) {
  const url =
    "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" +
    encodeURIComponent(query);
  const res = await fetch(url);
  if (!res.ok) throw new Error("The address lookup is busy. Try again in a moment.");
  const data = await res.json();
  if (!data.length) {
    throw new Error(`Couldn't find "${query}". Try adding the city or a landmark.`);
  }
  return {
    lat: parseFloat(data[0].lat),
    lon: parseFloat(data[0].lon),
    label: data[0].display_name,
  };
}

export function distanceMeters(a, b) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Weiszfeld's algorithm: the point with the smallest total distance to everyone.
// Longitude is scaled by cos(latitude) so distances are roughly even in both axes.
export function geometricMedian(points, iterations = 100) {
  const meanLat = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const k = Math.cos((meanLat * Math.PI) / 180);
  const pts = points.map((p) => ({ x: p.lat, y: p.lon * k }));
  let x = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  let y = pts.reduce((s, p) => s + p.y, 0) / pts.length;

  for (let it = 0; it < iterations; it++) {
    let sx = 0;
    let sy = 0;
    let sw = 0;
    for (const p of pts) {
      const d = Math.max(Math.hypot(p.x - x, p.y - y), 1e-9);
      sx += p.x / d;
      sy += p.y / d;
      sw += 1 / d;
    }
    x = sx / sw;
    y = sy / sw;
  }
  return { lat: x, lon: y / k };
}

// Named places of the chosen type around the middle point (OpenStreetMap Overpass)
export async function fetchVenues(seed, amenities) {
  for (const radius of [1500, 4000, 10000]) {
    const query =
      `[out:json][timeout:20];` +
      `nwr["amenity"~"^(${amenities})$"]["name"](around:${radius},${seed.lat},${seed.lon});` +
      `out center 80;`;
    const res = await fetch(
      "https://overpass-api.de/api/interpreter?data=" + encodeURIComponent(query)
    );
    if (!res.ok) throw new Error("The venue search is busy. Try again in a moment.");
    const data = await res.json();

    const venues = data.elements
      .map((e) => ({
        name: e.tags.name,
        lat: e.lat ?? e.center?.lat,
        lon: e.lon ?? e.center?.lon,
      }))
      .filter((v) => v.lat != null && v.lon != null)
      .map((v) => ({ ...v, away: distanceMeters(seed, v) }))
      .sort((a, b) => a.away - b.away);

    if (venues.length >= 6 || radius === 10000) return venues.slice(0, 12);
  }
  return [];
}

// Real driving times in seconds: durations[person][venue] (OSRM public demo server)
export async function travelTimes(people, venues) {
  const all = [...people, ...venues];
  const coords = all.map((p) => `${p.lon},${p.lat}`).join(";");
  const sources = people.map((_, i) => i).join(";");
  const destinations = venues.map((_, j) => people.length + j).join(";");
  const url =
    `https://router.project-osrm.org/table/v1/driving/${coords}` +
    `?sources=${sources}&destinations=${destinations}&annotations=duration`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("The routing service is busy. Try again in a moment.");
  const data = await res.json();
  if (data.code !== "Ok") {
    throw new Error("Couldn't work out travel times between these places.");
  }
  return data.durations;
}

export function scoreVenues(venues, durations) {
  return venues
    .map((v, j) => {
      const times = durations.map((row) => row[j]);
      if (times.some((t) => t == null)) return null;
      return {
        ...v,
        times,
        total: times.reduce((s, t) => s + t, 0),
        longest: Math.max(...times),
      };
    })
    .filter(Boolean);
}

// goal "fair": shortest worst trip. goal "total": shortest combined travel.
export function sortVenues(scored, goal) {
  const key = goal === "total" ? "total" : "longest";
  return [...scored].sort((a, b) => a[key] - b[key] || a.total - b.total);
}

export { sleep, geocode } from "../services/nominatim";
export { fetchVenues } from "../services/overpass";
export { travelTimes } from "../services/osrm";
export { distanceMeters, geometricMedian } from "./geometry";
export { scoreVenues, sortVenues } from "./scoring";
