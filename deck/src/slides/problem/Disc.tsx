import type { CSSProperties } from "react";

// A person, drawn as a clean initials disc centred on (x, y) in the 1920x1080 frame.
// "plain" is a white surface with the UI shadow; "accent" is the one purple disc on the slide.
export function Disc({ x, y, size, initials, tone = "plain", className }:
  { x: number; y: number; size: number; initials: string; tone?: "plain" | "accent"; className?: string }) {
  const accent = tone === "accent";
  const style: CSSProperties = {
    position: "absolute", left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: "50%",
    display: "grid", placeItems: "center", background: accent ? "var(--purple)" : "var(--paper)",
    boxShadow: "var(--ui-shadow)", color: accent ? "var(--paper)" : "var(--navy)",
    fontSize: Math.round(size * 0.32), fontWeight: 600, letterSpacing: "-0.01em",
  };
  return <div className={className} style={style} aria-hidden="true">{initials}</div>;
}
