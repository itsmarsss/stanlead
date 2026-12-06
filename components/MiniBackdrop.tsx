"use client";
// The minimal screen's backdrop: a grainy WebGL gradient (Paper shaders) that turns slowly
// and steadily, with a soft light turning with it. Still for reduced motion.
import { useEffect, useState } from "react";
import { GrainGradient } from "@paper-design/shaders-react";
import { currentTheme, watchTheme } from "@/lib/client/theme";


export function MiniBackdrop() {
  const [still, setStill] = useState(false);
  useEffect(() => { setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  const [dark, setDark] = useState(false);
  // The theme is set before paint (app/layout.tsx); the gradient takes its colours from it.
  useEffect(() => { setDark(currentTheme() === "dark"); return watchTheme(t => setDark(t === "dark")); }, []);
  return (
    <div aria-hidden className="mini-bg">
      {/* One steady turn: the gradient and its light rotate together, a full circle a minute. */}
      {/* Both themes: violet grain turning on graphite in dark, on pale lavender in light. */}
      <div className="mini-spin">
        <GrainGradient style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} colorBack={dark ? "#101118" : "#F6F5FB"}
          colors={dark ? ["#161B45", "#3B32A8", "#1F2238", "#4C58B0"] : ["#ECE8FF", "#A996F2", "#F4F2FA", "#C4B6F7"]}
          shape="corners" softness={1} intensity={0.35} noise={0.5} speed={still ? 0 : 0.25} scale={1.1}
          // The square is 150vmax a side: cap the pixels so phones (DPR 3) don't render ~13 MP a frame.
          maxPixelCount={1600 * 1600} />
        <div className="mini-light" />
      </div>
      <div className="mini-veil" />
    </div>
  );
}
