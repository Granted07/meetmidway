"use client";

import "leaflet/dist/leaflet.css";
import type { CSSProperties } from "react";
import { useState } from "react";
import { useMeetingSearch } from "../hooks/useMeetingSearch";
import { usePointerGlow } from "../hooks/usePointerGlow";
import { useRoadRoutes } from "../hooks/useRoadRoutes";
import ConvergeButton from "./ConvergeButton";
import MapView from "./MapView";
import OptionsBar from "./OptionsBar";
import PeopleForm from "./PeopleForm";
import ResultsPanel from "./ResultsPanel";

export default function MeetApp() {
  const search = useMeetingSearch();
  const [hovered, setHovered] = useState<number | null>(null);
  usePointerGlow();

  const activeVenue = search.ranked[search.active] ?? null;
  const roadRoutes = useRoadRoutes(search.result, activeVenue);

  return (
    <main className="app">
      <section className="panel">
        <header className="intro">
          <h1>
            <span className="hl" style={{ "--i": 0 } as CSSProperties}>
              <span>Somewhere</span>
            </span>
            <span className="hl indent" style={{ "--i": 1 } as CSSProperties}>
              <span>in between</span>
            </span>
          </h1>
          <p className="sr-only">Find a meeting place that is fair to everyone in the group.</p>
          <p className="whisper" aria-hidden="true">
            everyone, then—
          </p>
        </header>

        <PeopleForm
          people={search.people}
          setPerson={search.setPerson}
          selectSuggestion={search.selectSuggestion}
          addPerson={search.addPerson}
          removePerson={search.removePerson}
          findSpot={search.findSpot}
        />

        <OptionsBar
          venueType={search.venueType}
          goal={search.goal}
          setVenueType={search.setVenueType}
          changeGoal={search.changeGoal}
        />

        <ConvergeButton busy={search.busy} onClick={() => void search.findSpot()} />

        {search.error && (
          <p className="error" role="alert" key={search.error}>
            {search.error}
          </p>
        )}

        {search.busy && !search.result && (
          <div className="skeletons" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
        )}

        {search.result && (
          <ResultsPanel
            ranked={search.ranked}
            people={search.result.people}
            active={search.active}
            setActive={search.setActive}
            routesPending={roadRoutes.pending}
            onHover={setHovered}
          />
        )}

        <footer className="credits">
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
            © OpenStreetMap
          </a>
          <a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">
            Geoapify
          </a>
          <a href="https://www.google.com/maps" target="_blank" rel="noopener noreferrer" translate="no">
            Google Maps
          </a>
        </footer>
      </section>

      <MapView
        result={search.result}
        ranked={search.ranked}
        active={search.active}
        hovered={hovered}
        busy={search.busy}
        setActive={search.setActive}
        routes={roadRoutes.routes}
      />
    </main>
  );
}
