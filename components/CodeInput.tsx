"use client";

import { useRef } from "react";
import type { ClipboardEvent, KeyboardEvent } from "react";
import { CODE_LENGTH, cleanCode, extractCode } from "../lib/session";

type CodeInputProps = {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  autoFocus?: boolean;
  compact?: boolean;
};

// Five boxes, one character each. Accepts a pasted code or a pasted invite link.
export default function CodeInput({
  value,
  onChange,
  onSubmit,
  autoFocus = false,
  compact = false,
}: CodeInputProps) {
  const boxes = useRef<Array<HTMLInputElement | null>>([]);

  const focusBox = (index: number): void =>
    boxes.current[Math.max(0, Math.min(CODE_LENGTH - 1, index))]?.focus();

  const setChar = (index: number, char: string): void => {
    const chars = value.padEnd(CODE_LENGTH, " ").split("");
    chars[index] = char || " ";
    onChange(chars.join("").trimEnd());
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>, index: number): void => {
    if (event.key === "Backspace" && !value[index]?.trim() && index > 0) {
      event.preventDefault();
      setChar(index - 1, "");
      focusBox(index - 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusBox(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      focusBox(index + 1);
    } else if (event.key === "Enter") {
      onSubmit?.();
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>): void => {
    event.preventDefault();
    const text = extractCode(event.clipboardData.getData("text"));
    onChange(text);
    focusBox(text.length);
  };

  return (
    <div className={"code-input" + (compact ? " compact" : "")} role="group" aria-label="Session code">
      {Array.from({ length: CODE_LENGTH }, (_, index) => (
        <input
          key={index}
          ref={(element) => {
            boxes.current[index] = element;
          }}
          className="code-box"
          aria-label={`Code character ${index + 1}`}
          placeholder="·"
          inputMode="text"
          autoCapitalize="characters"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          autoFocus={autoFocus && index === 0}
          spellCheck={false}
          value={value[index]?.trim() ?? ""}
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            const char = cleanCode(event.target.value).slice(-1);
            setChar(index, char);
            if (char) focusBox(index + 1);
          }}
          onKeyDown={(event) => handleKeyDown(event, index)}
          onPaste={handlePaste}
        />
      ))}
    </div>
  );
}