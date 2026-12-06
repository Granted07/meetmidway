"use client";

import { useMemo } from "react";
import AnimatedNumber from "./AnimatedNumber";
import { useLeafletMap } from "../hooks/useLeafletMap";
import { geometricMedian } from "../lib/geo/geometry";
import type { RoadRoute, SearchResult, ScoredVenue } from "../lib/types";

type MapViewProps = {
  result: SearchResult | null;
  ranked: ScoredVenue[];
  active: number;
  hovered: number | null;
  busy: boolean;
  setActive: (index: number) => void;
  routes: Array<RoadRoute | null>;
};

const degrees = (value: number): string => value.toFixed(4);

export default function MapView(props: MapViewProps) {
  const { mapEl } = useLeafletMap(props);
  const { result, busy } = props;

  const middle = useMemo(
    () => (result ? geometricMedian(result.people) : null),
    [result]
  );

  return (
    <div className="map-wrap">
      <div ref={mapEl} className="map" />

      {!result && (
        <div className={"idle" + (busy ? " busy" : "")} aria-hidden="true">
          <i />
          <i />
          <i />
          <b />
        </div>
      )}

      {middle && (
        <div className="hud" key={`${middle.lat}-${middle.lon}`}>
          <span className="hud-dot" aria-hidden="true" />
          <span>
            <AnimatedNumber value={Math.abs(middle.lat)} format={degrees} delay={500} duration={1400} />
            °{middle.lat >= 0 ? "N" : "S"}
          </span>
          <span>
            <AnimatedNumber value={Math.abs(middle.lon)} format={degrees} delay={600} duration={1400} />
            °{middle.lon >= 0 ? "E" : "W"}
          </span>
        </div>
      )}
    </div>
  );
}
