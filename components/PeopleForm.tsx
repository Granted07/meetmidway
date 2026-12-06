import AddressInput from "./AddressInput";
import { COLORS, MAX_PEOPLE } from "../lib/constants";
import type { PersonInput, Suggestion } from "../lib/types";

type PeopleFormProps = {
  people: PersonInput[];
  setPerson: (index: number, value: string) => void;
  selectSuggestion: (index: number, suggestion: Suggestion) => void;
  addPerson: () => void;
  removePerson: (index: number) => void;
  findSpot: () => Promise<void>;
};

export default function PeopleForm({
  people,
  setPerson,
  selectSuggestion,
  addPerson,
  removePerson,
  findSpot,
}: PeopleFormProps) {
  const firstSelected = people[0]?.selected;

  const bias = firstSelected
    ? { lat: firstSelected.lat, lon: firstSelected.lon }
    : null;

  return (
    <>
      <ul className="stops">
        {people.map((person, index) => (
          <li
            key={index}
            className="stop"
            style={{ "--c": COLORS[index % COLORS.length] } as React.CSSProperties}
          >
            <span className="dot" aria-hidden="true" />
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
