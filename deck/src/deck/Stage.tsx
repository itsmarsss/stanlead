import { useLayoutEffect, useState, type ReactNode } from "react";

export const W = 1920, H = 1080;
// Content must stay inside this margin of the 1920x1080 frame (title-safe area); the QA script
// (scripts/qa.mjs) flags any visible text outside it.
export const SAFE = 64;

const fitScale = () => Math.min(innerWidth / W, innerHeight / H);

// Letterboxes a fixed 16:9, 1920x1080 frame into the window, centred, with the night colour
// around it on screens of any other shape. `under` (the WebGL canvas) is laid out at the real
// on-screen size, so it renders at native resolution; `children` (the slide DOM) is authored at
// 1920x1080 and scaled with a transform, so every slide lays out identically on every screen.
export function Stage({ under, children, background }: { under?: ReactNode; children: ReactNode; background: string }) {
  const [s, setS] = useState(fitScale);
  useLayoutEffect(() => {
    const fit = () => setS(fitScale());
    fit();
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, []);
  return (
    <div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", background: "var(--night)" }}>
      <div data-frame style={{ position: "relative", width: W * s, height: H * s, overflow: "hidden", background,
        transition: "background .6s var(--ease)" }}>
        {under && <div style={{ position: "absolute", inset: 0 }}>{under}</div>}
        <div data-layer style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transform: `scale(${s})`, transformOrigin: "0 0" }}>
          {children}
        </div>
      </div>
    </div>
  );
}
