"use client";

import { useEffect, useState } from "react";

// Mobile only: the map sits below the results, so this jumps between the two.
export default function MapJump() {
  const [mapInView, setMapInView] = useState(false);

  useEffect(() => {
    const map = document.querySelector(".map-wrap");
    if (!map) return;
    const observer = new IntersectionObserver(
      ([entry]) => setMapInView(entry.intersectionRatio > 0.5),
      { threshold: [0, 0.5, 1] }
    );
    observer.observe(map);
    return () => observer.disconnect();
  }, []);

  const jump = (): void => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document
      .querySelector(mapInView ? ".results" : ".map-wrap")
      ?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  return (
    <button type="button" className="map-jump" data-up={mapInView} onClick={jump}>
      {mapInView ? "List" : "Map"}
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 5v14M6 13l6 6 6-6" />
      </svg>
    </button>
  );
}