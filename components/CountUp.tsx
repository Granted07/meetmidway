"use client";

import { useEffect, useRef } from "react";
import { animate, useReducedMotion } from "framer-motion";

type CountUpProps = {
  value: number;
  delay?: number;
  duration?: number;
  className?: string;
};

export default function CountUp({ value, delay = 0, duration = 1.2, className }: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const current = useRef(0);
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (reduce) {
      current.current = value;
      el.textContent = String(value);
      return;
    }

    const controls = animate(current.current, value, {
      duration,
      delay,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => {
        current.current = latest;
        el.textContent = String(Math.round(latest));
      },
    });
    return () => controls.stop();
  }, [value, delay, duration, reduce]);

  return (
    <span ref={ref} className={className}>
      0
    </span>
  );
}
