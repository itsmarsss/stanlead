"use client";
// The minimal screen's backdrop: a grainy WebGL gradient (Paper shaders) that drifts like a
// light breeze, with a soft light slowly circling over it. Still for reduced motion.
import { useEffect, useState } from "react";
import { GrainGradient } from "@paper-design/shaders-react";

export function MiniBackdrop() {
  const [still, setStill] = useState(false);
  useEffect(() => { setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  return (
    <div aria-hidden className="mini-bg">
      <div className="mini-breeze">
        <GrainGradient style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} colorBack="#101118"
          colors={["#161B45", "#3B32A8", "#1F2238", "#4C58B0"]}
          shape="corners" softness={1} intensity={0.35} noise={0.5} speed={still ? 0 : 0.7} scale={1.1} />
      </div>
      <div className="mini-light" />
      <div className="mini-veil" />
    </div>
  );
}
