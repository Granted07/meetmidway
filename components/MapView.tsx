import { useLeafletMap } from "../hooks/useLeafletMap";
import type { SearchResult, ScoredVenue } from "../lib/types";

type MapViewProps = {
  result: SearchResult | null;
  ranked: ScoredVenue[];
  active: number;
  setActive: (index: number) => void;
};

export default function MapView(props: MapViewProps) {
  const { mapEl } = useLeafletMap(props);
  return <div ref={mapEl} className="map" />;
}
