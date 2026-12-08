"use client";
// The minimal screen's backdrop: a grainy WebGL gradient (Paper shaders) that turns slowly
// and steadily, with a soft light turning with it. Still for reduced motion.
import { useEffect, useState } from "react";
import { GrainGradient } from "@paper-design/shaders-react";
import { currentTheme, watchTheme } from "@/lib/client/theme";

// The shader takes colour strings, so it reads the palette's tokens off <html> (dev/brand/palette.md).
function tokens() {
  const css = getComputedStyle(document.documentElement);
  const v = (n: string) => css.getPropertyValue(n).trim();
  // The accent at full strength floods the dark page; 60% of it over --bg keeps the glow calm.
  return { back: v("--bg"), colors: [v("--surface"), mix(v("--accent-strong"), v("--bg"), 0.6), v("--soft"), v("--line")] };
}

// a·w + b·(1−w) for two #RRGGBB colours; anything else comes back as a unchanged.
function mix(a: string, b: string, w: number) {
  const hex = /^#[0-9a-f]{6}$/i;
  if (!hex.test(a) || !hex.test(b)) return a;
  const ch = (s: string, i: number) => parseInt(s.slice(1 + 2 * i, 3 + 2 * i), 16);
  return "#" + [0, 1, 2].map(i => Math.round(ch(a, i) * w + ch(b, i) * (1 - w)).toString(16).padStart(2, "0")).join("");
}

export function MiniBackdrop() {
  const [still, setStill] = useState(false);
  useEffect(() => { setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  const [dark, setDark] = useState(false);
  // The theme is set before paint (app/layout.tsx); the gradient mounts only in dark.
  useEffect(() => { setDark(currentTheme() === "dark"); return watchTheme(t => setDark(t === "dark")); }, []);
  return (
    <div aria-hidden className="mini-bg">
      {dark && <Spin still={still} />}
      <div className="mini-veil" />
    </div>
  );
}

// One steady turn: the gradient and its light rotate together, a full circle a minute.
function Spin({ still }: { still: boolean }) {
  const [t] = useState(tokens);
  return (
    <div className="mini-spin">
      <GrainGradient style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} colorBack={t.back}
        colors={t.colors}
        shape="corners" softness={1} intensity={0.35} noise={0.5} speed={still ? 0 : 0.25} scale={1.1}
        // The square is 150vmax a side: cap the pixels so phones (DPR 3) don't render ~13 MP a frame.
        maxPixelCount={1600 * 1600} />
      <div className="mini-light" />
    </div>
  );
}
