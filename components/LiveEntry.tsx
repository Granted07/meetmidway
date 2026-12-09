"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import type { PointerEvent } from "react";
import CodeInput from "./CodeInput";
import { CODE_LENGTH, cleanCode, generateCode, sessionPath } from "../lib/session";

const spring = { stiffness: 220, damping: 22 };

// Start a live session or join one. Tilts toward the pointer.
export default function LiveEntry() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const ready = cleanCode(code).length === CODE_LENGTH;

  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const rotateX = useSpring(useTransform(py, [-0.5, 0.5], [7, -7]), spring);
  const rotateY = useSpring(useTransform(px, [-0.5, 0.5], [-9, 9]), spring);

  const tilt = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.pointerType !== "mouse") return;
    const rect = event.currentTarget.getBoundingClientRect();
    px.set((event.clientX - rect.left) / rect.width - 0.5);
    py.set((event.clientY - rect.top) / rect.height - 0.5);
  };
  const settle = (): void => {
    px.set(0);
    py.set(0);
  };

  const join = (): void => {
    if (ready) router.push(sessionPath(cleanCode(code)));
  };

  return (
    <motion.div
      className="live"
      style={{ rotateX, rotateY, transformPerspective: 900 }}
      onPointerMove={tilt}
      onPointerLeave={settle}
    >
      <div className="live-tag">
        <i className="live-dot" aria-hidden="true" />
        Live
      </div>

      <div className="live-row">
        <button
          type="button"
          className="btn-solid"
          onClick={() => router.push(sessionPath(generateCode(), true))}
        >
          <svg viewBox="0 0 24 24" className="btn-icon" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          New session
        </button>

        <div className="live-join">
          <CodeInput compact value={code} onChange={setCode} onSubmit={join} />
          <button
            type="button"
            className="live-go"
            disabled={!ready}
            aria-label="Join session"
            onClick={join}
          >
            <svg viewBox="0 0 24 24" className="btn-icon" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
    </motion.div>
  );
}