"use client";

import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { COLORS } from "../lib/constants";
import { formatRating } from "../lib/format";
import { distanceMeters, geometricMedian } from "../lib/geo/geometry";
import type { RoadRoute, SearchResult, ScoredVenue } from "../lib/types";

/** The "exact location" marker: one draggable pin for the person being adjusted. */
export type EditPin = { index: number; lat: number; lon: number; color: string };

type UseLeafletMapOptions = {
  result: SearchResult | null;
  ranked: ScoredVenue[];
  active: number;
  hovered: number | null;
  busy: boolean;
  setActive: (index: number) => void;
  routes: Array<RoadRoute | null>;
  /** Called when a person's pin is dropped somewhere new (index in result.people). */
  onMovePerson?: (index: number, lat: number, lon: number) => void;
  edit?: EditPin | null;
  /** Called when the exact-location marker is dropped. */
  onEditMove?: (lat: number, lon: number) => void;
};

const prefersReducedMotion = (): boolean =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// A route only counts if it ends at the venue that is currently selected
// (the routes array briefly holds the previous venue's routes after a switch).
function routeMatchesTarget(
  route: RoadRoute | null | undefined,
  target: ScoredVenue
): route is RoadRoute {
  if (!route || route.coordinates.length === 0) return false;
  const end = route.coordinates[route.coordinates.length - 1];
  return distanceMeters({ lat: end[0], lon: end[1] }, target) < 400;
}

export function useLeafletMap({
  result,
  ranked,
  active,
  hovered,
  busy,
  setActive,
  routes,
  onMovePerson,
  edit = null,
  onEditMove,
}: UseLeafletMapOptions) {
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const layerRef = useRef<Leaflet.LayerGroup | null>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const venueMarkers = useRef<Array<Leaflet.Marker | null>>([]);
  const personMarkers = useRef<Array<Leaflet.Marker | null>>([]);
  // Latest callback, so changing it never forces the map to redraw.
  const onMoveRef = useRef(onMovePerson);
  onMoveRef.current = onMovePerson;
  const [ready, setReady] = useState(false);
  const [moving, setMoving] = useState(false);
  const editRef = useRef<EditPin | null>(edit);
  editRef.current = edit;
  const positioning = useRef(false);
  const onEditMoveRef = useRef(onEditMove);
  onEditMoveRef.current = onEditMove;

  // What was drawn last, so entrance animations play once per change and not
  // on every redraw (routes arrive one at a time and trigger redraws).
  const lastResult = useRef<SearchResult | null>(null);
  const lastRanked = useRef<ScoredVenue[] | null>(null);
  const lastActive = useRef(-1);
  const animatedRoutes = useRef<Set<number>>(new Set());

  const enabled = !!result || !!edit;
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    void import("leaflet").then((module) => {
      if (cancelled || mapRef.current || !mapEl.current) return;
      const leaflet = module.default;
      leafletRef.current = leaflet;

      const map = leaflet
        .map(mapEl.current, { zoomControl: false, zoomSnap: 0.5 })
        .setView([20, 0], 2);
      leaflet.control.zoom({ position: "topright" }).addTo(map);
      leaflet
        .tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: "&copy; OpenStreetMap contributors",
        })
        .addTo(map);
      layerRef.current = leaflet.layerGroup().addTo(map);
      mapRef.current = map;
      setReady(true);
    });

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerRef.current = null;
        setReady(false);
        leafletRef.current = null;
      }
    };
  }, [enabled]);

  useEffect(() => {
    const leaflet = leafletRef.current;
    const layer = layerRef.current;
    if (!leaflet || !layer) return;

    layer.clearLayers();
    venueMarkers.current = [];
    personMarkers.current = [];
    if (!result) {
      lastResult.current = null;
      return;
    }

    const newResult = lastResult.current !== result;
    const newRanked = lastRanked.current !== ranked;
    if (newResult || lastActive.current !== active) animatedRoutes.current.clear();
    lastResult.current = result;
    lastRanked.current = ranked;
    lastActive.current = active;

    const pin = (
      className: string,
      color: string,
      label: string,
      size: number,
      delay: number,
      pop: boolean
    ) =>
      leaflet.divIcon({
        className: "",
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: `<div class="pin ${className}${pop ? " pop" : ""}" style="--glow:${color};--d:${delay}ms;width:${size}px;height:${size}px">${label}</div>`,
      });

    // Tooltip text is set as textContent so place names can never inject HTML.
    const tooltip = (text: string): HTMLSpanElement => {
      const element = document.createElement("span");
      element.textContent = text;
      return element;
    };

    const decorate = (line: Leaflet.Polyline, color: string, normalize: boolean): void => {
      const element = line.getElement() as SVGPathElement | undefined;
      if (!element) return;
      element.style.setProperty("--glow", color);
      if (normalize) element.setAttribute("pathLength", "1");
    };

    const target = ranked[active];
    if (target) {
      result.people.forEach((person, personIndex) => {
        const color = COLORS[person.colorIndex % COLORS.length];
        const route = routes[personIndex];

        if (routeMatchesTarget(route, target)) {
          const animate = !animatedRoutes.current.has(personIndex);
          animatedRoutes.current.add(personIndex);
          const line = leaflet
            .polyline(route.coordinates, {
              color,
              weight: 4,
              opacity: 0.95,
              lineCap: "round",
              lineJoin: "round",
              interactive: false,
              className: "route" + (animate ? " route-draw" : ""),
            })
            .addTo(layer);
          decorate(line, color, animate);
        } else {
          const line = leaflet
            .polyline(
              [[person.lat, person.lon], [target.lat, target.lon]],
              {
                color,
                weight: 2,
                opacity: 0.55,
                dashArray: "2 9",
                lineCap: "round",
                interactive: false,
                className: "route-ghost",
              }
            )
            .addTo(layer);
          decorate(line, color, false);
        }
      });
    }

    // The theoretical middle: where everyone's straight-line distances balance.
    const middle = geometricMedian(result.people);
    leaflet
      .marker([middle.lat, middle.lon], {
        icon: leaflet.divIcon({
          className: "",
          iconSize: [36, 36],
          iconAnchor: [18, 18],
          html: '<div class="mid"></div>',
        }),
        interactive: false,
        keyboard: false,
        zIndexOffset: -500,
      })
      .addTo(layer);

    result.people.forEach((person, personIndex) => {
      const marker = leaflet
        .marker([person.lat, person.lon], {
          icon: pin(
            "person",
            COLORS[person.colorIndex % COLORS.length],
            String(person.colorIndex + 1),
            28,
            personIndex * 90,
            newResult
          ),
          draggable: !!onMoveRef.current,
          zIndexOffset: 500,
          title: onMoveRef.current ? "Drag to move this starting point" : person.label,
        })
        .bindTooltip(tooltip(person.label.split(",").slice(0, 2).join(",")))
        .addTo(layer);

      let origin = marker.getLatLng();
      marker.on("dragstart", () => {
        origin = marker.getLatLng();
        marker.closeTooltip();
      });
      marker.on("dragend", () => {
        const dropped = marker.getLatLng().wrap();
        const move = onMoveRef.current;
        if (!move) {
          marker.setLatLng(origin);
          return;
        }
        move(personIndex, dropped.lat, dropped.lng);
      });
      personMarkers.current[personIndex] = marker;
    });

    ranked.forEach((venue, index) => {
      const isActive = index === active;
      const marker = leaflet
        .marker([venue.lat, venue.lon], {
          icon: pin(
            "venue" + (isActive ? " on" : ""),
            "#F4F1EA",
            String(index + 1),
            isActive ? 40 : 32,
            400 + index * 120,
            newResult || newRanked
          ),
          zIndexOffset: isActive ? 1000 : 0,
        })
        .bindTooltip(
          tooltip(
            venue.rating !== undefined
              ? `${venue.name}  ★ ${formatRating(venue.rating)}`
              : venue.name
          )
        )
        .on("click", () => setActive(index))
        .addTo(layer);
      venueMarkers.current[index] = marker;
    });
  }, [ready, result, ranked, active, setActive, routes]);

  // Card hover lights up the matching pin (class toggle, no redraw).
  useEffect(() => {
    venueMarkers.current.forEach((marker, index) => {
      marker?.getElement()?.firstElementChild?.classList.toggle("hover", hovered === index);
    });
  }, [hovered, result, ranked, active, routes]);

  // Exact-location mode: the pin stays fixed in the middle of the map (drawn by
  // MapView) and the MAP moves under it. When the map stops, its centre becomes
  // the person's location.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;

    const onStart = (): void => {
      if (editRef.current) setMoving(true);
    };
    const onEnd = (): void => {
      setMoving(false);
      const current = editRef.current;
      // Ignore the map's own fly-to when a marker opens or its point changes.
      if (!current || positioning.current) return;
      const centre = map.getCenter().wrap();
      if (Math.abs(centre.lat - current.lat) < 2e-6 && Math.abs(centre.lng - current.lon) < 2e-6) return;
      onEditMoveRef.current?.(centre.lat, centre.lng);
    };

    map.on("movestart", onStart);
    map.on("moveend", onEnd);
    return () => {
      map.off("movestart", onStart);
      map.off("moveend", onEnd);
    };
  }, [ready]);

  // Bring the map to the person's point when the marker opens (or the point
  // changes from outside, e.g. a new address is picked). Moves caused by the
  // user panning already match the point, so nothing happens for them.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !edit) return;
    const centre = map.getCenter();
    if (Math.abs(centre.lat - edit.lat) < 1e-5 && Math.abs(centre.lng - edit.lon) < 1e-5) return;

    positioning.current = true;
    map.setView([edit.lat, edit.lon], Math.max(map.getZoom(), 16), { animate: false });
    positioning.current = false;
  }, [ready, edit?.index, edit?.lat, edit?.lon]);

  // Pins can be dragged only while no search is running (and a handler exists).
  useEffect(() => {
    const canDrag = !busy && !!onMovePerson;
    personMarkers.current.forEach((marker) => {
      if (!marker?.dragging) return;
      if (canDrag) marker.dragging.enable();
      else marker.dragging.disable();
    });
  }, [ready, busy, onMovePerson, result, ranked, active, routes]);

  // Fly the camera to frame everyone when a new result arrives.
  useEffect(() => {
    const map = mapRef.current;
    // Don't re-frame the map while a pin is being placed.
    if (!map || !result || editRef.current) return;

    const points: Array<[number, number]> = [
      ...result.people.map((person): [number, number] => [person.lat, person.lon]),
      ...ranked.map((venue): [number, number] => [venue.lat, venue.lon]),
    ];
    const options = { padding: [80, 80] as [number, number], maxZoom: 15 };
    if (prefersReducedMotion()) {
      map.fitBounds(points, options);
    } else {
      map.flyToBounds(points, { ...options, duration: 1.6 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, ready]);

  return { mapEl, moving };
}
