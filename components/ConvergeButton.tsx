"use client";

import type { PointerEvent } from "react";
import { useRef } from "react";

type ConvergeButtonProps = {
  busy: boolean;
  onClick: () => void;
};

// Magnetic button: leans toward the cursor and lights up under it.
export default function ConvergeButton({ busy, onClick }: ConvergeButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);

  const onMove = (event: PointerEvent<HTMLButtonElement>): void => {
    const el = ref.current;
    if (!el || busy) return;
    const rect = el.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    el.style.setProperty("--px", `${x}px`);
    el.style.setProperty("--py", `${y}px`);
    el.style.setProperty("--tx", `${(x - rect.width / 2) * 0.05}px`);
    el.style.setProperty("--ty", `${(y - rect.height / 2) * 0.2}px`);
  };

  const onLeave = (): void => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--tx", "0px");
    el.style.setProperty("--ty", "0px");
  };

  return (
    <button
      ref={ref}
      type="button"
      className={"go" + (busy ? " busy" : "")}
      onClick={onClick}
      disabled={busy}
      aria-busy={busy}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      <span className="go-label">{busy ? "Converging" : "Converge"}</span>
      <span className="go-dots" aria-hidden="true">
        <i />
        <i />
      </span>
    </button>
  );
}
