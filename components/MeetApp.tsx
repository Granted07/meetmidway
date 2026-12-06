"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useMeetingSearch } from "../hooks/useMeetingSearch";
import { useRoadRoutes } from "../hooks/useRoadRoutes";
import FieldBackground from "./FieldBackground";
import FindButton from "./FindButton";
import Heading from "./Heading";
import MapView from "./MapView";
import OptionsBar from "./OptionsBar";
import PeopleForm from "./PeopleForm";
import ResultsPanel from "./ResultsPanel";

export default function MeetApp() {
  const search = useMeetingSearch();
  const activeVenue = search.ranked[search.active] ?? null;
  const roadRoutes = useRoadRoutes(search.result, activeVenue);
  const wrapRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!search.result) return;
    const id = window.setTimeout(() => {
      resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 450);
    return () => window.clearTimeout(id);
  }, [search.result]);

  const phase = search.busy ? "busy" : search.result ? "done" : "idle";

  return (
    <MotionConfig reducedMotion="user">
      <main className="app">
        <div className="panel-wrap" ref={wrapRef}>
          <FieldBackground containerRef={wrapRef} phase={phase} />

          <section className="panel">
            <Heading />

            <PeopleForm
              people={search.people}
              setPerson={search.setPerson}
              selectSuggestion={search.selectSuggestion}
              addPerson={search.addPerson}
              removePerson={search.removePerson}
              findSpot={search.findSpot}
              busy={search.busy}
            />

            <OptionsBar
              venueType={search.venueType}
              goal={search.goal}
              setVenueType={search.setVenueType}
              changeGoal={search.changeGoal}
            />

            <FindButton busy={search.busy} onClick={() => void search.findSpot()} />

            <AnimatePresence>
              {search.error && (
                <motion.p
                  key={search.error}
                  className="error"
                  role="alert"
                  initial={{ opacity: 0, y: -8, x: 0 }}
                  animate={{ opacity: 1, y: 0, x: [0, -7, 6, -4, 2, 0] }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.45 }}
                >
                  {search.error}
                </motion.p>
              )}
            </AnimatePresence>

            <div ref={resultsRef} className="results-anchor">
            <AnimatePresence>
              {search.result && (
                <ResultsPanel
                  key="results"
                  ranked={search.ranked}
                  people={search.result.people}
                  active={search.active}
                  goal={search.goal}
                  setActive={search.setActive}
                  routesPending={roadRoutes.pending}
                />
              )}
            </AnimatePresence>
            </div>
          </section>
        </div>

        <MapView
          result={search.result}
          ranked={search.ranked}
          active={search.active}
          setActive={search.setActive}
          routes={roadRoutes.routes}
          pending={roadRoutes.pending}
        />
      </main>
    </MotionConfig>
  );
}
