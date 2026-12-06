"use client";
// The minimal screen's backdrop: a grainy WebGL gradient (Paper shaders) that turns slowly
// and steadily, with a soft light turning with it. Still for reduced motion.
import { useEffect, useState } from "react";
import { GrainGradient } from "@paper-design/shaders-react";

const GLASS = ".run .card, .run .card-raised, .run article[data-path], .fold, .run-dock, .modal, .run [role=tab]";

export function MiniBackdrop() {
  const [still, setStill] = useState(false);
  useEffect(() => { setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  // The glass panels light where the pointer is, through --mx / --my on the panel under it.
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>(GLASS);
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);
  return (
    <div aria-hidden className="mini-bg">
      {/* One steady turn: the gradient and its light rotate together, a full circle a minute. */}
      <div className="mini-spin">
        <GrainGradient style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} colorBack="#101118"
          colors={["#161B45", "#3B32A8", "#1F2238", "#4C58B0"]}
          shape="corners" softness={1} intensity={0.35} noise={0.5} speed={still ? 0 : 0.25} scale={1.1}
          // The square is 150vmax a side: cap the pixels so phones (DPR 3) don't render ~13 MP a frame.
          maxPixelCount={1600 * 1600} />
        <div className="mini-light" />
      </div>
      <div className="mini-veil" />
    </div>
  );
}
