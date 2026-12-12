import assert from "node:assert/strict";
import { test } from "node:test";
import { scoreVenues, sortVenues } from "../lib/geo/scoring";
import { searchCenters } from "../lib/geo/geometry";
import { sharedLocation } from "../lib/live/location";
import { POST } from "../app/api/meeting/route";
import { NextRequest } from "next/server";
import { geocode } from "../lib/services/nominatim";
import { errorResponse } from "../lib/server/errors";

const venues = [4.2, 4.8].map((rating, i) => ({
  name: String(i), away: 0, lat: 10, lon: i, ratingCount: 500, rating,
}));
const distances = [[1, 2], [3, 4]];
test("ratings only break travel ties", () => {
  const scores = scoreVenues(venues, [[600, 1020], [600, 1020]], distances);
  for (const goal of ["fair", "total"] as const) {
    assert.equal(sortVenues(scores, goal)[0].name, "0");
    const tied = scoreVenues(venues, [[600, 600], [600, 600]], distances);
    assert.equal(sortVenues(tied, goal)[0].name, "1");
  }
});
test("both goals use their own metric and reject unreachable venues", () => {
  const scores = scoreVenues(venues, [[600, 100], [600, 800]], distances);
  assert.equal(sortVenues(scores, "fair")[0].name, "0");
  assert.equal(sortVenues(scores, "total")[0].name, "1");
  assert.equal(scoreVenues(venues, [[600, null], [600, 800]], distances).length, 1);
});
test("a clustered group also searches near its extremes' midpoint", () => {
  const centers = searchCenters([0, 0, 0.3].map((lon) => ({ lat: 0, lon })));
  assert.equal(centers.length, 2);
  assert.ok(Math.abs(centers[1].lon - 0.15) < 0.0001);
});
test("approximate sharing strips the source address and precise coordinates", () => {
  const pin = { lat: 12.97123, lon: 77.596, label: "private" };
  assert.deepEqual(sharedLocation(pin, false), { lat: 12.97, lon: 77.6, label: "Approximate area (12.97, 77.60)" });
  assert.equal(sharedLocation(pin, true), pin);
});
test("missing addresses carry actionable guidance", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json([]));
  await assert.rejects(geocode("example"), (error) => {
    const response = errorResponse(error, "example");
    assert.equal(response.status, 422);
    assert.match(response.body.error.message, /city or a landmark/);
    return true;
  });
});

test("the solo API keeps sparse identities and finds parks without provider keys", async (t) => {
  const original = process.env;
  process.env = { ...original, GOOGLE_MAPS_API_KEY: "", GEOAPIFY_API_KEY: "" };
  t.after(() => { process.env = original; });
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    requests.push(url);
    if (url.includes("/table/")) {
      return Response.json({ code: "Ok", durations: [[60],[120]], distances: [[300],[600]] });
    }
    return Response.json({ elements: [{ tags: { name: "Example park" }, center: { lat: 10, lon: 20 } }] });
  });
  const people = [
    { id: 42, colorIndex: 0, query: "a", lat: 10, lon: 19.99 },
    { id: 99, colorIndex: 2, query: "b", lat: 10, lon: 20.01 },
  ];
  const response = await POST(new NextRequest("http://localhost/api/meeting", {
    method: "POST", body: JSON.stringify({ people, venueType: "park", goal: "fair" }),
  }));
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.match(decodeURIComponent(requests[0]), /"leisure"="park"/);
  assert.deepEqual(data.people.map((p: typeof people[number]) => [p.id,p.colorIndex]), [[42,0],[99,2]]);
  assert.equal(data.scored[0].name, "Example park");
  assert.equal(data.scored[0].total, 180);
});
