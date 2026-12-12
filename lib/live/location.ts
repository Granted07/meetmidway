import type { AddressSelection } from "../types";

// Round on the device, including the label, before any room write.
export function sharedLocation(point: AddressSelection, exact: boolean): AddressSelection {
  if (exact) return point;
  const lat = Number(point.lat.toFixed(2));
  const lon = Number(point.lon.toFixed(2));
  return { lat, lon, label: `Approximate area (${lat.toFixed(2)}, ${lon.toFixed(2)})` };
}
