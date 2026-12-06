import type { Point } from "../types";

export function distanceMeters(a: Point, b: Point): number {
  const R = 6371000;
  const rad = (d: number): number => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function geometricMedian(points: Point[], iterations = 100): Point {
  const meanLat = points.reduce((sum, point) => sum + point.lat, 0) / points.length;
  const k = Math.cos((meanLat * Math.PI) / 180);
  const projected = points.map((point) => ({ x: point.lat, y: point.lon * k }));
  let x = projected.reduce((sum, point) => sum + point.x, 0) / projected.length;
  let y = projected.reduce((sum, point) => sum + point.y, 0) / projected.length;

  for (let iteration = 0; iteration < iterations; iteration++) {
    let sx = 0;
    let sy = 0;
    let sw = 0;
    for (const point of projected) {
      const distance = Math.max(Math.hypot(point.x - x, point.y - y), 1e-9);
      sx += point.x / distance;
      sy += point.y / distance;
      sw += 1 / distance;
    }
    x = sx / sw;
    y = sy / sw;
  }

  return { lat: x, lon: y / k };
}
