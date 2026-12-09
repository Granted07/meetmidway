"use client";

import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { Suggestion } from "../lib/types";
import {
  useAddressSuggestions,
  type SuggestionBias,
} from "../hooks/useAddressSuggestions";
import type { LocateOutcome } from "../hooks/useDeviceLocation";
import type { Region } from "../lib/geo/coords";

type AddressInputProps = {
  index: number;
  value: string;
  selectedLabel: string | null;
  bias: SuggestionBias;
  nearbyOrigin: SuggestionBias;
  region: Region | null;
  onChange: (value: string) => void;
  onSelect: (suggestion: Suggestion) => void;
  onEnterWithoutSelection: () => void;
  onLocate: () => Promise<LocateOutcome>;
};

export default function AddressInput({
  index,
  value,
  selectedLabel,
  bias,
  nearbyOrigin,
  region,
  onChange,
  onSelect,
  onEnterWithoutSelection,
  onLocate,
}: AddressInputProps) {
  const listboxId = useId();
  const focused = useRef(false);
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [locating, setLocating] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [locateError, setLocateError] = useState("");
  const { suggestions, mode, resolveSuggestion } = useAddressSuggestions(
    value,
    bias,
    selectedLabel,
    nearbyOrigin,
    region
  );

  useEffect(() => {
    setHighlightedIndex(-1);
  }, [value]);

  useEffect(() => {
    if (suggestions.length === 0) setOpen(false);
    // Nearby places arrive after focus: open them when the field is still focused.
    else if (mode === "nearby" && focused.current) setOpen(true);
  }, [suggestions, mode]);

  const selectSuggestion = (suggestion: Suggestion): void => {
    setOpen(false);
    setHighlightedIndex(-1);

    // Suggestions without a place id already carry coordinates.
    if (!suggestion.placeId) {
      onSelect(suggestion);
      return;
    }

    // Google suggestions: fetch the coordinates for the picked place first.
    void (async () => {
      setResolving(true);
      setLocateError("");
      const resolved = await resolveSuggestion(suggestion);
      setResolving(false);
      if (resolved) onSelect(resolved);
      else setLocateError("Couldn't load that place. Try another suggestion.");
    })();
  };

  const locate = async (): Promise<void> => {
    if (locating) return;
    setLocating(true);
    setLocateError("");
    const outcome = await onLocate();
    setLocating(false);
    if ("error" in outcome) setLocateError(outcome.error.message);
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
  const locateState = locating || resolving ? "busy" : locateError ? "error" : "idle";

  return (
    <div className="address-input">
      <div className="input-shell has-locate" onPointerMove={trackPointer}>
        <input
          role="combobox"
          aria-label={`Person ${index + 1} location`}
          aria-expanded={showList}
          aria-controls={open ? listboxId : undefined}
          aria-autocomplete="list"
          aria-busy={resolving}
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
            setLocateError("");
            setOpen(true);
          }}
          onFocus={() => {
            focused.current = true;
            if (suggestions.length > 0) setOpen(true);
          }}
          onBlur={() => {
            focused.current = false;
            setOpen(false);
          }}
          onKeyDown={handleKeyDown}
        />

        <button
          type="button"
          className="locate"
          data-state={locateState}
          aria-label={`Use my current location for person ${index + 1}`}
          title={locating ? "Finding you…" : "Use my current location"}
          aria-busy={locating}
          onClick={() => void locate()}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="3.2" />
            <circle cx="12" cy="12" r="7.2" />
            <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
          </svg>
        </button>
      </div>

      <AnimatePresence>
        {locateError && (
          <motion.p
            className="locate-error"
            role="alert"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            {locateError}
          </motion.p>
        )}
      </AnimatePresence>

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
            {mode === "nearby" && (
              <div className="suggestions-title" role="presentation">
                Near you
              </div>
            )}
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
