"use client";

import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import { useEffect, useId, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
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

  const trackPointer = (event: PointerEvent<HTMLDivElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty("--my", `${event.clientY - rect.top}px`);
  };

  const showList = open && suggestions.length > 0;

  return (
    <div className="address-input">
      <div className="input-shell" onPointerMove={trackPointer}>
        <input
          role="combobox"
          aria-label={`Person ${index + 1} location`}
          aria-expanded={showList}
          aria-controls={open ? listboxId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={
            open && highlightedIndex >= 0
              ? `${listboxId}-option-${highlightedIndex}`
              : undefined
          }
          autoComplete="off"
          spellCheck={false}
          placeholder="Starting from…"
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
      </div>

      <AnimatePresence>
        {showList && (
          <motion.div
            id={listboxId}
            role="listbox"
            className="address-suggestions"
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.12 } }}
            transition={{ type: "spring", stiffness: 520, damping: 34 }}
          >
            {suggestions.map((suggestion, suggestionIndex) => {
              const highlighted = suggestionIndex === highlightedIndex;
              return (
                <motion.button
                  key={suggestion.id}
                  id={`${listboxId}-option-${suggestionIndex}`}
                  type="button"
                  role="option"
                  aria-selected={highlighted}
                  className="address-suggestion"
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: suggestionIndex * 0.04, duration: 0.25 }}
                  onMouseEnter={() => setHighlightedIndex(suggestionIndex)}
                  onMouseDown={(event) => handleMouseDown(event, suggestion)}
                  onClick={() => selectSuggestion(suggestion)}
                >
                  {highlighted && (
                    <motion.span
                      layoutId={`${listboxId}-hl`}
                      className="suggestion-hl"
                      transition={{ type: "spring", stiffness: 650, damping: 42 }}
                    />
                  )}
                  <svg className="suggestion-pin" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z" />
                    <circle cx="12" cy="9.5" r="2.4" />
                  </svg>
                  <span className="suggestion-text">
                    <span className="suggestion-primary">{suggestion.primary}</span>
                    {suggestion.secondary && (
                      <span className="suggestion-secondary">{suggestion.secondary}</span>
                    )}
                  </span>
                </motion.button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
