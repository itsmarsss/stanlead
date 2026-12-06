// Small overlays: honesty badges, the lower-third callout with an arrow, click ripples.
import React from "react";
import { interpolate, spring, useVideoConfig } from "remotion";
import { C, EASE_OUT, FONT } from "../theme";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export function Badge({ children, tone = "light", dot, size = 18 }: { children: React.ReactNode; tone?: "light" | "dark" | "mint"; dot?: string; size?: number }) {
  const styles = {
    light: { background: "rgba(99,85,255,.08)", color: C.navy, border: "1px solid rgba(99,85,255,.22)" },
    dark: { background: "rgba(11,19,64,.72)", color: C.white, border: "1px solid rgba(255,255,255,.14)" },
    mint: { background: C.navy, color: C.mint, border: "1px solid rgba(48,255,180,.35)" },
  }[tone];
  return (
    <div style={{
      display: "inline-flex", alignItems: "center", gap: size * 0.45, fontFamily: FONT, fontWeight: 600, fontSize: size,
      lineHeight: 1, padding: `${size * 0.42}px ${size * 0.7}px`, borderRadius: 999, whiteSpace: "nowrap",
      backdropFilter: tone === "dark" ? "blur(8px)" : undefined, ...styles,
    }}>
      {dot && <span style={{ width: size * 0.42, height: size * 0.42, borderRadius: 99, background: dot }} />}
      {children}
    </div>
  );
}

export const MockBadge = ({ tone = "light", size }: { tone?: "light" | "dark"; size?: number }) => (
  <Badge tone={tone} dot={C.purple} size={size}>Mock data</Badge>
);

export function SpeedBadge({ rate, size }: { rate: number; size?: number }) {
  const txt = Number.isInteger(rate) ? `${rate}` : rate.toFixed(rate * 4 % 1 === 0 ? 2 : 1).replace(/0$/, "");
  return (
    <Badge tone="mint" size={size}>
      <svg width={(size ?? 18) * 0.8} height={(size ?? 18) * 0.8} viewBox="0 0 16 16" aria-hidden><path d="M2 3l6 5-6 5zM8 3l6 5-6 5z" fill={C.mint} /></svg>
      {txt}× speed
    </Badge>
  );
}

export const SimBadge = ({ tone = "light", size }: { tone?: "light" | "dark"; size?: number }) => (
  <Badge tone={tone} dot={C.mint} size={size}>Sim</Badge>
);

/**
 * Lower-third callout: a purple pill with a thin arrow pointing at (x, y) in its parent's pixels.
 * `f` is frames since the callout started; `frames` its length.
 */
export function Callout({ text, x, y, f, frames, side = "above", scale = 1, len: lenPx }: { text: string; x: number; y: number; f: number; frames: number; side?: "left" | "right" | "above" | "below"; scale?: number; len?: number }) {
  const { fps } = useVideoConfig();
  if (f < 0 || f > frames) return null;
  const pop = spring({ frame: f, fps, config: { damping: 18, stiffness: 180 } });
  const out = interpolate(f, [frames - 10, frames], [0, 1], { ...clamp, easing: EASE_OUT });
  const draw = interpolate(f, [2, 14], [0, 1], { ...clamp, easing: EASE_OUT });
  const len = (lenPx ?? 92) * scale;
  const dir = { above: [0, -1], below: [0, 1], left: [-1, 0], right: [1, 0] }[side];
  const ex = x + dir[0] * len, ey = y + dir[1] * len; // pill anchor
  const fs = 28 * scale;
  const anchor: React.CSSProperties =
    side === "above" ? { left: ex, top: ey, transform: "translate(-50%, -100%)" }
    : side === "below" ? { left: ex, top: ey, transform: "translate(-50%, 0)" }
    : side === "left" ? { left: ex, top: ey, transform: "translate(-100%, -50%)" }
    : { left: ex, top: ey, transform: "translate(0, -50%)" };
  return (
    <div style={{ position: "absolute", inset: 0, opacity: 1 - out, pointerEvents: "none" }}>
      <svg style={{ position: "absolute", inset: 0, overflow: "visible" }} width="100%" height="100%">
        <line x1={ex} y1={ey} x2={ex + (x - ex) * draw} y2={ey + (y - ey) * draw} stroke={C.purple} strokeWidth={3 * scale} strokeLinecap="round" />
        <circle cx={x} cy={y} r={9 * scale * draw} fill={C.purple} />
        <circle cx={x} cy={y} r={(9 + 10 * draw) * scale} fill="none" stroke={C.purple} strokeOpacity={0.35} strokeWidth={2 * scale} />
      </svg>
      <div style={{ position: "absolute", ...anchor }}>
        <div style={{
          fontFamily: FONT, fontWeight: 700, fontSize: fs, color: C.white, background: C.purple, whiteSpace: "nowrap",
          padding: `${fs * 0.5}px ${fs * 0.85}px`, borderRadius: 999, boxShadow: "0 12px 32px rgba(40,30,160,.35)",
          transform: `scale(${0.8 + 0.2 * pop})`, opacity: Math.min(1, pop * 1.4),
        }}>{text}</div>
      </div>
    </div>
  );
}

export function ClickRipple({ x, y, f, scale = 1 }: { x: number; y: number; f: number; scale?: number }) {
  if (f < 0 || f > 18) return null;
  const p = interpolate(f, [0, 18], [0, 1], { easing: EASE_OUT });
  return (
    <svg style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }} width="100%" height="100%">
      <circle cx={x} cy={y} r={(8 + 34 * p) * scale} fill={C.purple} fillOpacity={0.12 * (1 - p)} stroke={C.purple} strokeOpacity={0.55 * (1 - p)} strokeWidth={3 * scale} />
    </svg>
  );
}
