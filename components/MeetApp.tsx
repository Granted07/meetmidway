"use client";

import "leaflet/dist/leaflet.css";
import "../app/exact-pin.css";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useMeetingSearch } from "../hooks/useMeetingSearch";
import { useRoadRoutes } from "../hooks/useRoadRoutes";
import { COLORS } from "../lib/constants";
import Credits from "./Credits";
import FieldBackground from "./FieldBackground";
import FindButton from "./FindButton";
import Heading from "./Heading";
import LiveEntry from "./LiveEntry";
import MapJump from "./MapJump";
import MapView from "./MapView";
import OptionsBar from "./OptionsBar";
import PeopleForm from "./PeopleForm";
import ResultsPanel from "./ResultsPanel";

export default function MeetApp({ customAvailable }: { customAvailable: boolean }) {
  const search = useMeetingSearch();
  const [hovered, setHovered] = useState<number | null>(null);
  const activeVenue = search.ranked[search.active] ?? null;
  const roadRoutes = useRoadRoutes(search.result, activeVenue);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Exact-location marker: which person's pin is being fine-tuned on the map.
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const moved = useRef(false);
  const hadResults = useRef(false);
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (search.error && search.invalidId === null) alert.current?.scrollIntoView({ block: "center" });
  }, [search.error, search.invalidId]);
  useEffect(() => {
    if (editIndex !== null && window.matchMedia("(max-width: 860px)").matches) {
      document.querySelector(".map-wrap")?.scrollIntoView({ block: "start" });
    }
  }, [editIndex]);
  const editSelected = editIndex !== null ? search.people[editIndex]?.selected : null;
  const edit =
    editIndex !== null && editSelected
      ? {
          index: search.people[editIndex].colorIndex,
          lat: editSelected.lat,
          lon: editSelected.lon,
          color: COLORS[search.people[editIndex].colorIndex],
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
    hadResults.current = !!search.result;
    moved.current = false;
    setEditIndex((current) => (current === index ? null : index));
  };

  // Done: if results are already showing and the pin moved, search again.
  const finishEdit = (): void => {
    setEditIndex(null);
    const trigger = wrapRef.current?.querySelector<HTMLButtonElement>(`[data-pin="${editIndex}"]`);
    trigger?.focus({ preventScroll: true });
    trigger?.scrollIntoView({ block: "center" });
    if (moved.current && hadResults.current) void search.findSpot();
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
              invalidId={search.invalidId}
              validationMessage={search.error}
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
              customAvailable={customAvailable}
              venueType={search.venueType}
              goal={search.goal}
              customQuery={search.customQuery}
              setVenueType={search.setVenueType}
              setCustomQuery={search.setCustomQuery}
              onSubmitCustom={() => void search.findSpot()}
              changeGoal={search.changeGoal}
            />

            {search.stale && !search.busy && <p className="hint" role="status">Starting points or preferences changed. Search again to update the map.</p>}
            <FindButton busy={search.busy} onClick={() => void search.findSpot()} />

            <AnimatePresence>
              {search.error && search.invalidId === null && (
                <motion.p
                  ref={alert}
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
                goal={search.goal}
                routeError={roadRoutes.failed}
                retry={roadRoutes.retry}
                routesPending={roadRoutes.pending}
                onHover={setHovered}
              />
            )}

            <div className="live-slot">
              <LiveEntry />
            </div>

            <Credits />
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
          scene={search.people.map((person) => ({
            color: COLORS[person.colorIndex],
            filled: !!person.selected || !!person.text.trim(),
          }))}
          onMovePerson={(index, lat, lon) => void search.movePerson(index, lat, lon)}
          edit={edit}
          editLabel={editSelected?.label}
          onEditMove={(lat, lon) => {
            if (editIndex === null) return;
            moved.current = true;
            search.setPersonLocation(search.people[editIndex].id, lat, lon);
          }}
          onEditDone={finishEdit}
        />

        {search.result && !edit && <MapJump />}
      </main>
    </MotionConfig>
  );
}
