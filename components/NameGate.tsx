"use client";

import { useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { motion } from "framer-motion";
import { MAX_NAME_LENGTH, cleanName, storeName } from "../lib/live/api";

type NameGateProps = {
  onSubmit: (name: string) => void | Promise<void>;
  error?: string;
};

// Asks for a display name once and stores it as "mm-name".
export default function NameGate({ onSubmit, error = "" }: NameGateProps) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = cleanName(name).length > 0;

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!ready || busy) return;
    const clean = cleanName(name);
    storeName(clean);
    setBusy(true);
    try {
      await onSubmit(clean);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="join">
      <h1 className="sr-only">Your name</h1>
      <motion.form
        className="join-card"
        style={{ "--c": "var(--ink)" } as CSSProperties}
        onSubmit={(event) => void submit(event)}
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      >
        <input
          aria-label="Your name"
          placeholder="Your name"
          maxLength={MAX_NAME_LENGTH}
          autoComplete="given-name"
          autoFocus
          spellCheck={false}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        {error && <p className="error">{error}</p>}
        <button type="submit" className="btn-solid" disabled={!ready || busy}>
          Continue
          <svg viewBox="0 0 24 24" className="btn-icon" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </motion.form>
    </main>
  );
}