"use client";

import "leaflet/dist/leaflet.css";
import "../app/exact-pin.css";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useMeetingSearch } from "../hooks/useMeetingSearch";
import { useRoadRoutes } from "../hooks/useRoadRoutes";
import { COLORS } from "../lib/constants";
import FieldBackground from "./FieldBackground";
import FindButton from "./FindButton";
import Heading from "./Heading";
import MapView from "./MapView";
import OptionsBar from "./OptionsBar";
import PeopleForm from "./PeopleForm";
import ResultsPanel from "./ResultsPanel";

export default function MeetApp() {
  const search = useMeetingSearch();
  const [hovered, setHovered] = useState<number | null>(null);
  const activeVenue = search.ranked[search.active] ?? null;
  const roadRoutes = useRoadRoutes(search.result, activeVenue);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Exact-location marker: which person's pin is being fine-tuned on the map.
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const moved = useRef(false);
  const editSelected = editIndex !== null ? search.people[editIndex]?.selected : null;
  const edit =
    editIndex !== null && editSelected
      ? {
          index: editIndex,
          lat: editSelected.lat,
          lon: editSelected.lon,
          color: COLORS[editIndex % COLORS.length],
        }
      : null;

  // Close the marker if its person is removed or their address is edited by hand.
  useEffect(() => {
    if (editIndex !== null && !search.people[editIndex]?.selected) setEditIndex(null);
  }, [editIndex, search.people]);

  useEffect(() => {
    if (editIndex === null) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setEditIndex(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editIndex]);

  const toggleEdit = (index: number): void => {
    moved.current = false;
    setEditIndex((current) => (current === index ? null : index));
  };

  // Done: if results are already showing and the pin moved, search again.
  const finishEdit = (): void => {
    setEditIndex(null);
    if (moved.current && search.result) void search.refreshSearch();
    moved.current = false;
  };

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
              removePerson={(index) => {
                setEditIndex(null);
                search.removePerson(index);
              }}
              editIndex={editIndex}
              onToggleEdit={toggleEdit}
              findSpot={search.findSpot}
              busy={search.busy}
            />

            <OptionsBar
              venueType={search.venueType}
              goal={search.goal}
              customQuery={search.customQuery}
              setVenueType={search.setVenueType}
              setCustomQuery={search.setCustomQuery}
              onSubmitCustom={() => void search.findSpot()}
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

            {search.busy && !search.result && (
              <div className="skeletons" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
            )}

            {search.result && (
              <ResultsPanel
                ranked={search.visible}
                hasMore={search.hasMore}
                onShowMore={search.showMore}
                people={search.result.people}
                active={search.active}
                setActive={search.setActive}
                routesPending={roadRoutes.pending}
                onHover={setHovered}
              />
            )}

            <footer className="credits">
              <span>©</span>
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
                OpenStreetMap
              </a>
              <a href="https://project-osrm.org/" target="_blank" rel="noopener noreferrer">
                OSRM
              </a>
              <a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">
                Geoapify
              </a>
              <a href="https://www.google.com/maps" target="_blank" rel="noopener noreferrer" translate="no">
                Google Maps
              </a>
            </footer>
          </section>
        </div>

        <MapView
          result={search.result}
          ranked={search.visible}
          active={search.active}
          hovered={hovered}
          busy={search.busy}
          setActive={search.setActive}
          routes={roadRoutes.routes}
          onMovePerson={(index, lat, lon) => void search.movePerson(index, lat, lon)}
          edit={edit}
          editLabel={editSelected?.label}
          onEditMove={(lat, lon) => {
            if (editIndex === null) return;
            moved.current = true;
            search.setPersonLocation(editIndex, lat, lon);
          }}
          onEditDone={finishEdit}
        />
      </main>
    </MotionConfig>
  );
}
