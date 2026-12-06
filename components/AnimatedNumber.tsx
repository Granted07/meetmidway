"use client";

import { useEffect, useRef, useState } from "react";

type AnimatedNumberProps = {
  value: number;
  delay?: number;
  duration?: number;
  format?: (value: number) => string;
};

const defaultFormat = (value: number): string => String(Math.round(value));

// Counts up (or between values) with an ease-out curve.
export default function AnimatedNumber({
  value,
  delay = 0,
  duration = 1000,
  format = defaultFormat,
}: AnimatedNumberProps) {
  const [display, setDisplay] = useState(0);
  const current = useRef(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      current.current = value;
      setDisplay(value);
      return;
    }

    const from = current.current;
    let frame = 0;
    let startedAt = 0;

    const step = (now: number): void => {
      if (!startedAt) startedAt = now;
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 4);
      current.current = from + (value - from) * eased;
      setDisplay(current.current);
      if (progress < 1) frame = requestAnimationFrame(step);
    };

    const timer = window.setTimeout(() => {
      frame = requestAnimationFrame(step);
    }, delay);

    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [value, delay, duration]);

  return <span className="num">{format(display)}</span>;
}
