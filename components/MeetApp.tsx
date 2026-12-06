"use client";

import "leaflet/dist/leaflet.css";
import { useMeetingSearch } from "../hooks/useMeetingSearch";
import { useRoadRoutes } from "../hooks/useRoadRoutes";
import MapView from "./MapView";
import OptionsBar from "./OptionsBar";
import PeopleForm from "./PeopleForm";
import ResultsPanel from "./ResultsPanel";

export default function MeetApp() {
  const search = useMeetingSearch();
  const activeVenue = search.ranked[search.active] ?? null;
  const roadRoutes = useRoadRoutes(search.result, activeVenue);

  return (
    <main className="app">
      <section className="panel">
        <h1>Where should we meet?</h1>
        <p className="lede">
          Add everyone&apos;s starting point. We&apos;ll find a spot that&apos;s fair to all of you.
        </p>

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

        <button
          type="button"
          className="go"
          onClick={() => void search.findSpot()}
          disabled={search.busy}
        >
          {search.busy ? search.status || "Working" : "Find a spot"}
        </button>

        {search.error && (
          <p className="error" role="alert">
            {search.error}
          </p>
        )}

        {search.result && (
          <ResultsPanel
            ranked={search.ranked}
            people={search.result.people}
            active={search.active}
            setActive={search.setActive}
            routesPending={roadRoutes.pending}
          />
        )}
      </section>

      <MapView
        result={search.result}
        ranked={search.ranked}
        active={search.active}
        setActive={search.setActive}
        routes={roadRoutes.routes}
      />
    </main>
  );
}
