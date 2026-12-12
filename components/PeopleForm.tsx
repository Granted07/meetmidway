"use client";

import "../app/tweaks.css";
import { useRef, useState } from "react";
import type { CSSProperties } from "react";
import { AnimatePresence, motion } from "framer-motion";
import AddressInput from "./AddressInput";
import { useDeviceLocation, type LocateOutcome } from "../hooks/useDeviceLocation";
import { COLORS, MAX_PEOPLE } from "../lib/constants";
import { formatCoords } from "../lib/geo/coords";
import type { PersonInput, Suggestion } from "../lib/types";

type PeopleFormProps = {
  people: PersonInput[];
  setPerson: (index: number, value: string) => void;
  selectSuggestion: (index: number, suggestion: Suggestion) => void;
  addPerson: () => void;
  removePerson: (index: number) => void;
  findSpot: () => Promise<void>;
  busy?: boolean;
  invalidId: number | null;
  validationMessage: string;
  /** Index of the person whose exact-location marker is active on the map. */
  editIndex?: number | null;
  onToggleEdit?: (index: number) => void;
};

export default function PeopleForm({
  people,
  setPerson,
  selectSuggestion,
  addPerson,
  removePerson,
  findSpot,
  busy = false, invalidId, validationMessage,
  editIndex = null,
  onToggleEdit,
}: PeopleFormProps) {
  const latest = useRef(people);
  latest.current = people;
  // Device position is only requested when a locate button is clicked.
  const device = useDeviceLocation();
  const [pinBusy, setPinBusy] = useState<number | null>(null);
  const [pinError, setPinError] = useState("");

  const firstSelected = people[0]?.selected;
  const bias = firstSelected
    ? { lat: firstSelected.lat, lon: firstSelected.lon }
    : null;

  const locateFor = async (index: number): Promise<LocateOutcome> => {
    const original = people[index];
    const outcome = await device.locate();
    if (latest.current[index] !== original) return outcome;
    if (!outcome.ok) return outcome;

    const { lat, lon } = outcome.coords;
    const label = outcome.label ?? `My location (${formatCoords(lat, lon)})`;
    selectSuggestion(original.id, {
      id: `device-${lat}-${lon}`,
      primary: label,
      secondary: "",
      label,
      lat,
      lon,
    });
    return outcome;
  };

  // With an address: open the exact-location pin. Without one: use the
  // device's current location as the starting point, then open the pin there.
  const pressPin = async (index: number): Promise<void> => {
    if (!onToggleEdit) return;
    setPinError("");
    if (people[index]?.selected) {
      onToggleEdit(index);
      return;
    }
    if (pinBusy !== null) return;
    setPinBusy(index);
    const outcome = await locateFor(index);
    setPinBusy(null);
    if (latest.current[index]?.id !== people[index]?.id) return;
    if ("error" in outcome) {
      setPinError(`Person ${index + 1}: ${outcome.error.message}`);
      return;
    }
    onToggleEdit(index);
  };

  return (
    <>
      <ul className="stops" data-busy={busy}>
        <AnimatePresence initial={false} mode="popLayout">
          {people.map((person, index) => {
            const color = COLORS[person.colorIndex];
            const next = COLORS[(index + 1) % COLORS.length];
            const state = person.selected ? "set" : person.text.trim() ? "typed" : "idle";
            const level = person.selected ? 2 : person.text.trim() ? 1 : 0;
            // Search near the first person; before that, near the device (if shared).
            const rowBias = (index === 0 ? null : bias) ?? device.coords;

            return (
              <motion.li
                key={person.id}
                layout="position"
                className="stop"
                data-state={state}
                data-level={level}
                data-color={color}
                style={
                  { "--c": color, "--cn": next, "--i": index } as CSSProperties
                }
                initial={{ opacity: 0, x: -18, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 18, scale: 0.96 }}
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
              >
                <span className="dot" aria-hidden="true">
                  {person.selected && (
                    <motion.i
                      key={person.selected.label}
                      className="dot-ring"
                      initial={{ scale: 1, opacity: 0.9 }}
                      animate={{ scale: 3.4, opacity: 0 }}
                      transition={{ duration: 0.85, ease: "easeOut" }}
                    />
                  )}
                </span>

                <AddressInput
                  index={index}
                  value={person.text}
                  label={`Person ${person.colorIndex + 1}`}
                  validationMessage={invalidId === person.id ? validationMessage : ""}
                  selectedLabel={person.selected?.label ?? null}
                  bias={rowBias}
                  nearbyOrigin={device.coords}
                  region={device.region}
                  onChange={(value) => setPerson(person.id, value)}
                  onSelect={(suggestion) => selectSuggestion(person.id, suggestion)}
                  onEnterWithoutSelection={() => void findSpot()}
                  onLocate={() => locateFor(index)}
                />

                {onToggleEdit && (
                  <button
                    type="button"
                    className="pin-btn"
                    data-pin={index}
                    aria-pressed={editIndex === index}
                    data-state={pinBusy === index ? "busy" : "idle"}
                    aria-busy={pinBusy === index}
                    aria-label={`Fine-tune person ${person.colorIndex + 1}'s exact location on the map`}
                    title={
                      pinBusy === index
                        ? "Finding you…"
                        : !person.selected
                          ? "Use my current location, then fine-tune on the map"
                          : editIndex === index
                            ? "Done adjusting"
                            : "Set exact location on the map"
                    }
                    onClick={() => void pressPin(index)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z" />
                      <circle cx="12" cy="9.5" r="2.4" />
                    </svg>
                  </button>
                )}

                {people.length > 2 && (
                  <motion.button
                    type="button"
                    className="icon"
                    aria-label={`Remove person ${person.colorIndex + 1}`}
                    onClick={() => removePerson(person.id)}
                    whileHover={{ rotate: 90 }}
                    whileTap={{ scale: 0.8 }}
                    transition={{ type: "spring", stiffness: 500, damping: 22 }}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </motion.button>
                )}
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>

      {pinError && (
        <p className="locate-error" role="alert">
          {pinError}
        </p>
      )}

      {/* Plain wrapper: the magnetic hover pull was removed from this button. */}
      <div className="add-host">
        <button
          type="button"
          className="add"
          onClick={addPerson}
          disabled={people.length >= MAX_PEOPLE}
        >
          <span className="add-dot" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M12 6v12M6 12h12" />
            </svg>
          </span>
          Add person
        </button>
      </div>
    </>
  );
}
