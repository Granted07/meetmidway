import type { KeyboardEvent } from "react";
import { COLORS, MAX_PEOPLE } from "../lib/constants";

type PeopleFormProps = {
  people: string[];
  busy: boolean;
  setPerson: (index: number, value: string) => void;
  addPerson: () => void;
  removePerson: (index: number) => void;
  findSpot: () => Promise<void>;
};

export default function PeopleForm({
  people,
  busy,
  setPerson,
  addPerson,
  removePerson,
  findSpot,
}: PeopleFormProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Enter") void findSpot();
  };

  return (
    <>
      <ul className="stops">
        {people.map((value, index) => (
          <li
            key={index}
            className="stop"
            style={{ "--c": COLORS[index % COLORS.length] } as React.CSSProperties}
          >
            <span className="dot" aria-hidden="true" />
            <input
              aria-label={`Person ${index + 1} location`}
              placeholder={index === 0 ? "Your address or area" : "Their address or area"}
              value={value}
              onChange={(event) => setPerson(index, event.target.value)}
              onKeyDown={onKeyDown}
            />
            {people.length > 2 && (
              <button
                type="button"
                className="icon"
                aria-label={`Remove person ${index + 1}`}
                onClick={() => removePerson(index)}
              >
                ✕
              </button>
            )}
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="link"
        onClick={addPerson}
        disabled={people.length >= MAX_PEOPLE}
      >
        Add person
      </button>
    </>
  );
}
