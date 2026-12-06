import { useLeafletMap } from "../hooks/useLeafletMap";
import type { RoadRoute, SearchResult, ScoredVenue } from "../lib/types";

type MapViewProps = {
  result: SearchResult | null;
  ranked: ScoredVenue[];
  active: number;
  setActive: (index: number) => void;
  routes: Array<RoadRoute | null>;
  pending?: boolean;
};

export default function MapView({ pending = false, ...props }: MapViewProps) {
  const { mapEl } = useLeafletMap(props);
  return (
    <div className="map-shell">
      {pending && <div className="map-loader" aria-hidden="true" />}
      <div ref={mapEl} className="map" />
    </div>
  );
}
