"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";

const LINES = ["Meet in", "the middle"];
const BASE = 300;
const PEAK = 800;

export default function Heading() {
  const ref = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    const letters = Array.from(root.querySelectorAll<HTMLElement>(".ch"));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(pointer: fine)").matches;

    let setters: Array<(value: number) => unknown> = [];

    const ctx = gsap.context(() => {
      gsap.set(letters, { "--w": BASE });

      if (reduce) {
        gsap.set(letters, { opacity: 1 });
        return;
      }

      gsap.fromTo(
        letters,
        { yPercent: 115, rotate: 9, opacity: 0, transformOrigin: "0% 100%" },
        {
          yPercent: 0,
          rotate: 0,
          opacity: 1,
          duration: 1.25,
          ease: "expo.out",
          stagger: 0.04,
          delay: 0.1,
        }
      );

      if (fine) {
        setters = letters.map((el) =>
          gsap.quickTo(el, "--w", { duration: 0.45, ease: "power3.out" })
        );
      }
    }, root);

    if (reduce || !fine) return () => ctx.revert();

    const reset = () => setters.forEach((set) => set(BASE));

    const onMove = (event: PointerEvent) => {
      const box = root.getBoundingClientRect();
      const near =
        event.clientX > box.left - 160 &&
        event.clientX < box.right + 160 &&
        event.clientY > box.top - 160 &&
        event.clientY < box.bottom + 160;

      if (!near) {
        reset();
        return;
      }

      letters.forEach((el, index) => {
        const rect = el.getBoundingClientRect();
        const distance = Math.hypot(
          event.clientX - (rect.left + rect.width / 2),
          event.clientY - (rect.top + rect.height / 2)
        );
        const t = Math.max(0, 1 - distance / 130);
        setters[index](BASE + (PEAK - BASE) * t * t);
      });
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", reset);

    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", reset);
      ctx.revert();
    };
  }, []);

  return (
    <h1 className="title" ref={ref} aria-label={LINES.join(" ")}>
      {LINES.map((line) => (
        <span className="line" key={line} aria-hidden="true">
          {Array.from(line).map((char, index) => (
            <span className="ch" key={index}>
              {char === " " ? "\u00A0" : char}
            </span>
          ))}
        </span>
      ))}
    </h1>
  );
}
