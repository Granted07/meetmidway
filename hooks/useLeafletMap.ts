"use client";

import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";
import { COLORS, LETTERS } from "../lib/constants";
import type { RoadRoute, SearchResult, ScoredVenue } from "../lib/types";

type UseLeafletMapOptions = {
  result: SearchResult | null;
  ranked: ScoredVenue[];
  active: number;
  setActive: (index: number) => void;
  routes: Array<RoadRoute | null>;
};

export function useLeafletMap({
  result,
  ranked,
  active,
  setActive,
  routes,
}: UseLeafletMapOptions) {
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const layerRef = useRef<Leaflet.LayerGroup | null>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);

  useEffect(() => {
    let cancelled = false;

    void import("leaflet").then((module) => {
      if (cancelled || mapRef.current || !mapEl.current) return;
      const leaflet = module.default;
      leafletRef.current = leaflet;
      const map = leaflet.map(mapEl.current).setView([20, 0], 2);
      leaflet
        .tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: "&copy; OpenStreetMap contributors",
        })
        .addTo(map);
      layerRef.current = leaflet.layerGroup().addTo(map);
      mapRef.current = map;
    });

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerRef.current = null;
        leafletRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const leaflet = leafletRef.current;
    const layer = layerRef.current;
    if (!leaflet || !layer || !result) return;

    layer.clearLayers();

    const pin = (className: string, color: string, label: string, size: number) =>
      leaflet.divIcon({
        className: "",
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: `<div class="pin ${className}" style="background:${color};width:${size}px;height:${size}px">${label}</div>`,
      });

    const tooltip = (text: string): HTMLSpanElement => {
      const element = document.createElement("span");
      element.textContent = text;
      return element;
    };

    const target = ranked[active];
    if (target) {
      result.people.forEach((person, personIndex) => {
        const roadRoute = routes[personIndex];
        if (roadRoute) {
          leaflet
            .polyline(roadRoute.coordinates, {
              color: COLORS[person.colorIndex % COLORS.length],
              weight: 5,
              opacity: 0.9,
            })
            .addTo(layer);
        } else {
          leaflet
            .polyline(
              [[person.lat, person.lon], [target.lat, target.lon]],
              {
                color: COLORS[person.colorIndex % COLORS.length],
                weight: 4,
                opacity: 0.6,
                dashArray: "6 8",
              }
            )
            .addTo(layer);
        }
      });
    }

    result.people.forEach((person) => {
      leaflet
        .marker([person.lat, person.lon], {
          icon: pin(
            "person",
            COLORS[person.colorIndex % COLORS.length],
            String(person.colorIndex + 1),
            28
          ),
        })
        .bindTooltip(tooltip(person.label.split(",").slice(0, 2).join(",")))
        .addTo(layer);
    });

    ranked.forEach((venue, index) => {
      leaflet
        .marker([venue.lat, venue.lon], {
          icon: pin(
            "venue",
            "#161B33",
            LETTERS[index],
            index === active ? 38 : 30
          ),
          zIndexOffset: index === active ? 1000 : 0,
        })
        .bindTooltip(tooltip(venue.name))
        .on("click", () => setActive(index))
        .addTo(layer);
    });
  }, [result, ranked, active, setActive, routes]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !result) return;

    const points: Array<[number, number]> = [
      ...result.people.map((person): [number, number] => [person.lat, person.lon]),
      ...ranked.map((venue): [number, number] => [venue.lat, venue.lon]),
    ];
    map.fitBounds(points, { padding: [50, 50], maxZoom: 16 });
  }, [result]);

  return { mapEl };
}
