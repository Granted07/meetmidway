"use client";

import { useState } from "react";
import type { MouseEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import Magnetic from "./Magnetic";

type FindButtonProps = {
  busy: boolean;
  disabled?: boolean;
  onClick: () => void;
};

type Ripple = { id: number; x: number; y: number };

export default function FindButton({ busy, disabled, onClick }: FindButtonProps) {
  const [ripples, setRipples] = useState<Ripple[]>([]);

  const handleClick = (event: MouseEvent<HTMLButtonElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    const keyboard = event.detail === 0;
    const id = Date.now() + Math.random();
    setRipples((list) => [
      ...list,
      {
        id,
        x: keyboard ? rect.width / 2 : event.clientX - rect.left,
        y: keyboard ? rect.height / 2 : event.clientY - rect.top,
      },
    ]);
    onClick();
  };

  return (
    <Magnetic className="go-host" strengthX={0.05} strengthY={0.22}>
      <div className="go-shell" data-busy={busy}>
        <motion.button
          type="button"
          className="go"
          data-busy={busy}
          onClick={handleClick}
          disabled={busy || disabled}
          aria-busy={busy}
          whileTap={{ scale: 0.97 }}
          transition={{ type: "spring", stiffness: 500, damping: 26 }}
        >
          {ripples.map((ripple) => (
            <motion.span
              key={ripple.id}
              className="ripple"
              style={{ left: ripple.x, top: ripple.y }}
              initial={{ scale: 0, opacity: 0.5 }}
              animate={{ scale: 22, opacity: 0 }}
              transition={{ duration: 0.8, ease: "easeOut" }}
              onAnimationComplete={() =>
                setRipples((list) => list.filter((item) => item.id !== ripple.id))
              }
            />
          ))}

          <AnimatePresence mode="wait" initial={false}>
            {busy ? (
              <motion.span
                key="busy"
                className="go-label"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -14 }}
                transition={{ duration: 0.2 }}
              >
                Finding
                <span className="dots" aria-hidden="true">
                  <i /><i /><i />
                </span>
              </motion.span>
            ) : (
              <motion.span
                key="idle"
                className="go-label"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -14 }}
                transition={{ duration: 0.2 }}
              >
                Find a spot
              </motion.span>
            )}
          </AnimatePresence>
        </motion.button>
      </div>
    </Magnetic>
  );
}
