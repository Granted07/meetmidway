"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import CodeInput from "./CodeInput";
import { COLORS } from "../lib/constants";
import { CODE_LENGTH, cleanCode, sessionPath } from "../lib/session";

const MeetScene = dynamic(() => import("./MeetScene"), { ssr: false });

// Each typed character lights up one cube; a full code pulls them together.
export default function JoinForm({ initialCode }: { initialCode: string }) {
  const router = useRouter();
  const [code, setCode] = useState(initialCode);
  const [joining, setJoining] = useState(false);
  const ready = cleanCode(code).length === CODE_LENGTH;

  const nodes = COLORS.slice(0, CODE_LENGTH).map((color, index) => ({
    color,
    filled: !!code[index]?.trim(),
  }));

  const submit = (): void => {
    if (!ready || joining) return;
    setJoining(true);
    window.setTimeout(() => router.push(sessionPath(cleanCode(code))), 700);
  };

  return (
    <main className="join">
      <h1 className="sr-only">Join a session</h1>
      <div className="join-scene">
        <MeetScene nodes={nodes} busy={joining} />
      </div>

      <motion.div
        className="join-card"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      >
        <CodeInput autoFocus value={code} onChange={setCode} onSubmit={submit} />
        <button type="button" className="btn-solid" disabled={!ready || joining} onClick={submit}>
          Join
          <svg viewBox="0 0 24 24" className="btn-icon" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </motion.div>
    </main>
  );
}