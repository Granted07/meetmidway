"use client";

import { useRef, useState } from "react";
import type { CSSProperties } from "react";
import { AnimatePresence, motion } from "framer-motion";
import AddressInput from "./AddressInput";
import Magnetic from "./Magnetic";
import { COLORS, MAX_PEOPLE } from "../lib/constants";
import type { PersonInput, Suggestion } from "../lib/types";

type PeopleFormProps = {
  people: PersonInput[];
  setPerson: (index: number, value: string) => void;
  selectSuggestion: (index: number, suggestion: Suggestion) => void;
  addPerson: () => void;
  removePerson: (index: number) => void;
  findSpot: () => Promise<void>;
  busy?: boolean;
};

export default function PeopleForm({
  people,
  setPerson,
  selectSuggestion,
  addPerson,
  removePerson,
  findSpot,
  busy = false,
}: PeopleFormProps) {
  // Stable ids so rows animate in/out instead of morphing into each other.
  const [ids, setIds] = useState<number[]>([0, 1]);
  const nextId = useRef(2);

  const firstSelected = people[0]?.selected;
  const bias = firstSelected
    ? { lat: firstSelected.lat, lon: firstSelected.lon }
    : null;

  const add = (): void => {
    if (people.length >= MAX_PEOPLE) return;
    const id = nextId.current++;
    setIds((list) => [...list, id]);
    addPerson();
  };

  const remove = (index: number): void => {
    setIds((list) => list.filter((_, position) => position !== index));
    removePerson(index);
  };

  return (
    <>
      <ul className="stops" data-busy={busy}>
        <AnimatePresence initial={false} mode="popLayout">
          {people.map((person, index) => {
            const color = COLORS[index % COLORS.length];
            const next = COLORS[(index + 1) % COLORS.length];
            const state = person.selected ? "set" : person.text.trim() ? "typed" : "idle";
            const level = person.selected ? 2 : person.text.trim() ? 1 : 0;

            return (
              <motion.li
                key={ids[index] ?? `row-${index}`}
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
                  selectedLabel={person.selected?.label ?? null}
                  bias={index === 0 ? null : bias}
                  onChange={(value) => setPerson(index, value)}
                  onSelect={(suggestion) => selectSuggestion(index, suggestion)}
                  onEnterWithoutSelection={() => void findSpot()}
                />

                {people.length > 2 && (
                  <motion.button
                    type="button"
                    className="icon"
                    aria-label={`Remove person ${index + 1}`}
                    onClick={() => remove(index)}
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

      <Magnetic className="add-host" strengthX={0.2} strengthY={0.5}>
        <button
          type="button"
          className="add"
          onClick={add}
          disabled={people.length >= MAX_PEOPLE}
        >
          <span className="add-dot" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M12 6v12M6 12h12" />
            </svg>
          </span>
          Add
        </button>
      </Magnetic>
    </>
  );
}
