"use client";

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import gsap from "gsap";

type MagneticProps = {
  children: ReactNode;
  strengthX?: number;
  strengthY?: number;
  className?: string;
};

export default function Magnetic({
  children,
  strengthX = 0.3,
  strengthY = 0.3,
  className,
}: MagneticProps) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = outer.current;
    const target = inner.current;
    if (!host || !target) return;
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !window.matchMedia("(pointer: fine)").matches
    ) {
      return;
    }

    const moveX = gsap.quickTo(target, "x", { duration: 0.9, ease: "elastic.out(1, 0.45)" });
    const moveY = gsap.quickTo(target, "y", { duration: 0.9, ease: "elastic.out(1, 0.45)" });

    const onMove = (event: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      moveX((event.clientX - (rect.left + rect.width / 2)) * strengthX);
      moveY((event.clientY - (rect.top + rect.height / 2)) * strengthY);
    };
    const onLeave = () => {
      moveX(0);
      moveY(0);
    };

    host.addEventListener("pointermove", onMove);
    host.addEventListener("pointerleave", onLeave);
    return () => {
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
      gsap.killTweensOf(target);
      gsap.set(target, { x: 0, y: 0 });
    };
  }, [strengthX, strengthY]);

  return (
    <div ref={outer} className={className}>
      <div ref={inner}>{children}</div>
    </div>
  );
}
