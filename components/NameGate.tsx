"use client";

import { useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { motion } from "framer-motion";
import { MAX_NAME_LENGTH, cleanName, storeName } from "../lib/live/api";

type NameGateProps = {
  onSubmit: (name: string) => void | Promise<void>;
  error?: string;
  host?: boolean;
};

// Asks for a display name once and stores it as "mm-name".
export default function NameGate({ onSubmit, error = "", host = false }: NameGateProps) {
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
      <motion.form
        className="join-card"
        style={{ "--c": "var(--ink)" } as CSSProperties}
        onSubmit={(event) => void submit(event)}
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      >
        <h1>{host ? "Start a session" : "Join the group"}</h1>
        <p className="hint">{host ? "Invite friends with a code, then choose where to meet." : "Everyone in this room will see your name."} You’ll choose which starting point to share.</p>
        <label className="field-label" htmlFor="display-name">Your name</label>
        <input
          id="display-name"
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
          {busy ? "Connecting…" : host ? "Create session" : "Join session"}
          <svg viewBox="0 0 24 24" className="btn-icon" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </motion.form>
    </main>
  );
}
