"use client";

import { useMemo } from "react";
import type { CSSProperties } from "react";
import AnimatedNumber from "./AnimatedNumber";
import { useLeafletMap, type EditPin } from "../hooks/useLeafletMap";
import { geometricMedian } from "../lib/geo/geometry";
import type { RoadRoute, SearchResult, ScoredVenue } from "../lib/types";
import dynamic from "next/dynamic";
import type { SceneNode } from "./MeetScene";

const MeetScene = dynamic(() => import("./MeetScene"), { ssr: false });

type MapViewProps = {
  result: SearchResult | null;
  ranked: ScoredVenue[];
  active: number;
  hovered: number | null;
  busy: boolean;
  setActive: (index: number) => void;
  routes: Array<RoadRoute | null>;
  onMovePerson?: (index: number, lat: number, lon: number) => void;
  edit?: EditPin | null;
  editLabel?: string;
  onEditMove?: (lat: number, lon: number) => void;
  onEditDone?: () => void;
  scene?: SceneNode[];
};

const degrees = (value: number): string => value.toFixed(4);

export default function MapView(props: MapViewProps) {
  const { mapEl, moving } = useLeafletMap(props);
  const { result, busy, edit, editLabel, onEditDone } = props;

  const middle = useMemo(
    () => (result ? geometricMedian(result.people) : null),
    [result]
  );

  
  // Scene only: nothing searched yet, and no pin is being placed on the map.
  const sceneOnly = !result && !edit;

  return (
    <div className={"map-wrap" + (sceneOnly ? " scene-only" : "")}>
      <div ref={mapEl} className="map" />

      {sceneOnly &&
        (props.scene ? (
          <MeetScene nodes={props.scene} busy={busy} />
        ) : (
          <div className={"idle" + (busy ? " busy" : "")} aria-hidden="true">
            <i />
            <i />
            <i />
            <b />
          </div>
        ))}

      {edit && (
        <div
          className={"center-pin xpin" + (moving ? " lifted" : "")}
          style={{ "--glow": edit.color } as CSSProperties}
          aria-hidden="true"
        >
          <i className="xpin-shadow" />
          <i className="xpin-head">
            <b>{edit.index + 1}</b>
          </i>
        </div>
      )}

      {edit && (
        <div
          className="edit-bar"
          role="status"
          style={{ "--glow": edit.color } as CSSProperties}
        >
          <span className="edit-dot" aria-hidden="true" />
          <span className="edit-text">
            <b>Move the map to place the pin</b>
            <span>{editLabel}</span>
          </span>
          <button type="button" onClick={onEditDone}>
            Done
          </button>
        </div>
      )}

      {result && !edit && props.onMovePerson && (
        <div className="map-hint" role="status">
          {busy ? "Searching from the new spot…" : "Drag a pin to try another starting point"}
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
