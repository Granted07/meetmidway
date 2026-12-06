"use client";

import type { CSSProperties, KeyboardEvent, MouseEvent } from "react";
import { useEffect, useId, useState } from "react";
import type { Suggestion } from "../lib/types";
import {
  useAddressSuggestions,
  type SuggestionBias,
} from "../hooks/useAddressSuggestions";

type AddressInputProps = {
  index: number;
  value: string;
  selectedLabel: string | null;
  bias: SuggestionBias;
  onChange: (value: string) => void;
  onSelect: (suggestion: Suggestion) => void;
  onEnterWithoutSelection: () => void;
};

export default function AddressInput({
  index,
  value,
  selectedLabel,
  bias,
  onChange,
  onSelect,
  onEnterWithoutSelection,
}: AddressInputProps) {
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const { suggestions } = useAddressSuggestions(value, bias, selectedLabel);

  useEffect(() => {
    setHighlightedIndex(-1);
  }, [value]);

  useEffect(() => {
    if (suggestions.length === 0) setOpen(false);
  }, [suggestions]);

  const selectSuggestion = (suggestion: Suggestion): void => {
    onSelect(suggestion);
    setOpen(false);
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "ArrowDown") {
      if (suggestions.length === 0) return;
      event.preventDefault();
      setOpen(true);
      setHighlightedIndex((current) =>
        current >= suggestions.length - 1 ? 0 : current + 1
      );
      return;
    }

    if (event.key === "ArrowUp") {
      if (suggestions.length === 0) return;
      event.preventDefault();
      setOpen(true);
      setHighlightedIndex((current) =>
        current <= 0 ? suggestions.length - 1 : current - 1
      );
      return;
    }

    if (event.key === "Enter") {
      if (open && highlightedIndex >= 0 && suggestions[highlightedIndex]) {
        event.preventDefault();
        selectSuggestion(suggestions[highlightedIndex]);
      } else {
        onEnterWithoutSelection();
      }
      return;
    }

    if (event.key === "Escape") {
      setOpen(false);
      setHighlightedIndex(-1);
    }
  };

  const handleMouseDown = (
    event: MouseEvent<HTMLButtonElement>,
    suggestion: Suggestion
  ): void => {
    event.preventDefault();
    selectSuggestion(suggestion);
  };

  return (
    <div className="address-input">
      <input
        role="combobox"
        aria-label={`Person ${index + 1} location`}
        aria-expanded={open && suggestions.length > 0}
        aria-controls={open ? listboxId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={
          open && highlightedIndex >= 0
            ? `${listboxId}-option-${highlightedIndex}`
            : undefined
        }
        autoComplete="off"
        spellCheck={false}
        placeholder={index === 0 ? "from…" : "and from…"}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          if (suggestions.length > 0) setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
      />

      {open && suggestions.length > 0 && (
        <div id={listboxId} role="listbox" className="address-suggestions">
          {suggestions.map((suggestion, suggestionIndex) => (
            <button
              key={`${suggestion.id}-${suggestionIndex}`}
              id={`${listboxId}-option-${suggestionIndex}`}
              type="button"
              role="option"
              aria-selected={suggestionIndex === highlightedIndex}
              className={`address-suggestion${suggestionIndex === highlightedIndex ? " highlighted" : ""}`}
              style={{ "--i": suggestionIndex } as CSSProperties}
              onMouseDown={(event) => handleMouseDown(event, suggestion)}
              onClick={() => selectSuggestion(suggestion)}
            >
              <span className="suggestion-primary">{suggestion.primary}</span>
              {suggestion.secondary && (
                <span className="suggestion-secondary">{suggestion.secondary}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
