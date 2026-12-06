"use client";
// The minimal screen's backdrop: a slow WebGL gradient behind the question (Paper shaders).
// Two samples while we choose: ?bg=grain (grainy gradient, the default) and ?bg=stipple
// (a stippled, dithered sphere). Still for reduced motion.
import { useEffect, useState } from "react";
import { Dithering, GrainGradient } from "@paper-design/shaders-react";

const BASE = "#101118";

export function MiniBackdrop() {
  const [kind, setKind] = useState<"grain" | "stipple">("grain");
  const [still, setStill] = useState(false);
  useEffect(() => {
    setKind(new URLSearchParams(window.location.search).get("bg") === "stipple" ? "stipple" : "grain");
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);
  const fill = { position: "absolute", inset: 0, width: "100%", height: "100%" } as const;
  return (
    <div aria-hidden className="mini-bg">
      {kind === "grain" ? (
        <GrainGradient style={fill} colorBack={BASE} colors={["#161B45", "#3B32A8", "#1F2238", "#4C58B0"]}
          shape="corners" softness={1} intensity={0.2} noise={0.5} speed={still ? 0 : 0.25} scale={1.1} />
      ) : (
        <Dithering style={fill} colorBack={BASE} colorFront="#3A33A0" shape="sphere" type="random" size={1.5}
          speed={still ? 0 : 0.2} scale={1.5} offsetY={0.85} />
      )}
      <div className="mini-veil" />
    </div>
  );
}
