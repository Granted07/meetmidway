import { useLeafletMap } from "../hooks/useLeafletMap";
import type { RoadRoute, SearchResult, ScoredVenue } from "../lib/types";

type MapViewProps = {
  result: SearchResult | null;
  ranked: ScoredVenue[];
  active: number;
  setActive: (index: number) => void;
  routes: Array<RoadRoute | null>;
};

export default function MapView(props: MapViewProps) {
  const { mapEl } = useLeafletMap(props);
  return <div ref={mapEl} className="map" />;
}
