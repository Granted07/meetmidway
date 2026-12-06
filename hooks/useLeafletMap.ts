"use client";

import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import gsap from "gsap";
import { COLORS, LETTERS } from "../lib/constants";
import type { RoadRoute, SearchResult, ScoredVenue } from "../lib/types";

type UseLeafletMapOptions = {
  result: SearchResult | null;
  ranked: ScoredVenue[];
  active: number;
  setActive: (index: number) => void;
  routes: Array<RoadRoute | null>;
};

type DrawnLine = { sig: string; layers: Leaflet.Layer[] };

const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useLeafletMap({
  result,
  ranked,
  active,
  setActive,
  routes,
}: UseLeafletMapOptions) {
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const peopleLayer = useRef<Leaflet.LayerGroup | null>(null);
  const venueLayer = useRef<Leaflet.LayerGroup | null>(null);
  const routeLayer = useRef<Leaflet.LayerGroup | null>(null);
  const venueMarkers = useRef<Leaflet.Marker[]>([]);
  const lines = useRef<Array<DrawnLine | undefined>>([]);
  const scene = useRef("");
  const fitted = useRef<SearchResult | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const [ready, setReady] = useState(false);

  // Map setup
  useEffect(() => {
    let cancelled = false;

    void import("leaflet").then((module) => {
      if (cancelled || mapRef.current || !mapEl.current) return;
      const leaflet = module.default;
      leafletRef.current = leaflet;

      const map = leaflet
        .map(mapEl.current, { zoomControl: false, zoomSnap: 0.25, worldCopyJump: true })
        .setView([20, 0], 2);
      map.attributionControl.setPrefix(false);
      leaflet.control.zoom({ position: "bottomright" }).addTo(map);

      leaflet
        .tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: "&copy; OpenStreetMap contributors",
        })
        .addTo(map);

      routeLayer.current = leaflet.layerGroup().addTo(map);
      peopleLayer.current = leaflet.layerGroup().addTo(map);
      venueLayer.current = leaflet.layerGroup().addTo(map);
      mapRef.current = map;
      setReady(true);
    });

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        routeLayer.current = null;
        peopleLayer.current = null;
        venueLayer.current = null;
        leafletRef.current = null;
        venueMarkers.current = [];
        lines.current = [];
        scene.current = "";
        fitted.current = null;
      }
      setReady(false);
    };
  }, []);

  // People and venue markers: rebuilt only when results or ranking change
  useEffect(() => {
    const leaflet = leafletRef.current;
    const people = peopleLayer.current;
    const venues = venueLayer.current;
    if (!ready || !leaflet || !people || !venues) return;

    people.clearLayers();
    venues.clearLayers();
    venueMarkers.current = [];
    if (!result) return;

    const tip = (text: string): HTMLSpanElement => {
      const element = document.createElement("span");
      element.textContent = text;
      return element;
    };

    result.people.forEach((person, index) => {
      const color = COLORS[person.colorIndex % COLORS.length];
      leaflet
        .marker([person.lat, person.lon], {
          icon: leaflet.divIcon({
            className: "",
            iconSize: [34, 34],
            iconAnchor: [17, 17],
            html: `<div class="pin-wrap" style="--d:${index * 90}ms"><div class="pin person" style="--c:${color}">${person.colorIndex + 1}</div></div>`,
          }),
        })
        .bindTooltip(tip(person.label.split(",").slice(0, 2).join(",")), {
          className: "tip",
          direction: "top",
          offset: [0, -14],
        })
        .addTo(people);
    });

    ranked.forEach((venue, index) => {
      const isActive = index === activeRef.current;
      const marker = leaflet
        .marker([venue.lat, venue.lon], {
          icon: leaflet.divIcon({
            className: "",
            iconSize: [48, 48],
            iconAnchor: [24, 24],
            html: `<div class="pin-wrap" style="--d:${350 + index * 140}ms"><div class="pin venue${isActive ? " active" : ""}">${LETTERS[index]}</div></div>`,
          }),
          zIndexOffset: isActive ? 1000 : 0,
        })
        .bindTooltip(tip(venue.name), { className: "tip", direction: "top", offset: [0, -18] })
        .on("click", () => setActive(index))
        .addTo(venues);
      venueMarkers.current.push(marker);
    });
  }, [ready, result, ranked, setActive]);

  // Active venue highlight: toggles a class so CSS can transition it
  useEffect(() => {
    venueMarkers.current.forEach((marker, index) => {
      marker.getElement()?.querySelector(".pin")?.classList.toggle("active", index === active);
      marker.setZIndexOffset(index === active ? 1000 : 0);
    });
  }, [ready, ranked, active, result]);

  // Routes: each person's line is drawn once, then left alone
  useEffect(() => {
    const leaflet = leafletRef.current;
    const layer = routeLayer.current;
    if (!ready || !leaflet || !layer) return;

    const target = ranked[active];
    if (!result || !target) {
      layer.clearLayers();
      lines.current = [];
      scene.current = "";
      return;
    }

    const sceneKey = [
      active,
      target.lat,
      target.lon,
      result.people.map((person) => `${person.lat},${person.lon}`).join("|"),
    ].join(":");
    if (scene.current !== sceneKey) {
      layer.clearLayers();
      lines.current = [];
      scene.current = sceneKey;
    }

    const reduce = prefersReducedMotion();

    result.people.forEach((person, personIndex) => {
      const roadRoute = routes[personIndex];
      const sig = roadRoute
        ? `road:${roadRoute.distanceM}:${roadRoute.coordinates.length}`
        : "dashed";
      const existing = lines.current[personIndex];
      if (existing && existing.sig === sig) return;
      existing?.layers.forEach((item) => layer.removeLayer(item));

      const color = COLORS[person.colorIndex % COLORS.length];
      const created: Leaflet.Layer[] = [];

      if (roadRoute) {
        const glow = leaflet
          .polyline(roadRoute.coordinates, {
            color,
            weight: 14,
            opacity: 0.16,
            interactive: false,
            className: "route-glow",
          })
          .addTo(layer);
        const line = leaflet
          .polyline(roadRoute.coordinates, {
            color,
            weight: 4,
            opacity: 0.95,
            interactive: false,
            className: "route-line",
          })
          .addTo(layer);
        created.push(glow, line);

        const path = line.getElement() as SVGPathElement | undefined;
        if (path && !reduce) {
          path.setAttribute("pathLength", "1");
          path.style.strokeDasharray = "1";
          gsap.fromTo(
            path,
            { strokeDashoffset: 1 },
            {
              strokeDashoffset: 0,
              duration: 1.3,
              delay: personIndex * 0.08,
              ease: "power2.inOut",
              onComplete: () => {
                path.style.strokeDasharray = "";
                path.style.strokeDashoffset = "";
              },
            }
          );
        }
      } else {
        const dashed = leaflet
          .polyline(
            [
              [person.lat, person.lon],
              [target.lat, target.lon],
            ],
            {
              color,
              weight: 3,
              opacity: 0.55,
              dashArray: "6 8",
              interactive: false,
              className: "route-pending",
            }
          )
          .addTo(layer);
        created.push(dashed);
      }

      lines.current[personIndex] = { sig, layers: created };
    });
  }, [ready, result, ranked, active, routes]);

  // Camera: fly out to everyone on a new result, then focus on the chosen venue
  useEffect(() => {
    const leaflet = leafletRef.current;
    const map = mapRef.current;
    if (!ready || !leaflet || !map || !result) return;

    const peoplePoints = result.people.map((person): [number, number] => [person.lat, person.lon]);
    const duration = prefersReducedMotion() ? 0 : undefined;

    if (fitted.current !== result) {
      fitted.current = result;
      const all: Array<[number, number]> = [
        ...peoplePoints,
        ...ranked.map((venue): [number, number] => [venue.lat, venue.lon]),
      ];
      map.flyToBounds(all, {
        padding: [60, 60],
        maxZoom: 16,
        duration: duration ?? 1.8,
        animate: duration !== 0,
      });
      return;
    }

    const target = ranked[active];
    if (!target) return;
    map.flyToBounds([...peoplePoints, [target.lat, target.lon]], {
      padding: [80, 80],
      maxZoom: 16,
      duration: duration ?? 0.9,
      animate: duration !== 0,
    });
  }, [ready, result, ranked, active]);

  return { mapEl };
}
