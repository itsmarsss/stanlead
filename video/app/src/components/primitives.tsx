import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, EASE_OUT } from "../theme";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** 0→1 eased progress starting at `delay` frames. */
export function useProgress(delay: number, dur = 18, easing = EASE_OUT) {
  const f = useCurrentFrame();
  return interpolate(f - delay, [0, dur], [0, 1], { ...clamp, easing });
}

/** cards.html's "rise": fade in + 0.6em lift, eased out. */
export function useRise(delay: number, dur = 18, dist = 28): React.CSSProperties {
  const p = useProgress(delay, dur);
  return { opacity: p, transform: `translateY(${(1 - p) * dist}px)` };
}

/** Fade + lift out, for a beat that hands off to the next within one shot. */
export function useLeave(at: number, dur = 10, dist = 18): React.CSSProperties {
  const f = useCurrentFrame();
  const p = interpolate(f - at, [0, dur], [0, 1], { ...clamp, easing: EASE_OUT });
  return { opacity: 1 - p, transform: `translateY(${-p * dist}px)`, filter: p > 0 ? `blur(${p * 6}px)` : undefined };
}

export function Rise({ delay, dur, dist, style, children }: { delay: number; dur?: number; dist?: number; style?: React.CSSProperties; children: React.ReactNode }) {
  const r = useRise(delay, dur, dist);
  return <div style={{ ...style, ...r }}>{children}</div>;
}

/** The soft orbit rings from cards.html (mint, 18 %). Slow breathing scale, never spinning. */
export function Rings({ size = 1344, right = -346, top = "50%", opacity = 0.18, style }: { size?: number; right?: number; top?: number | string; opacity?: number; style?: React.CSSProperties }) {
  const f = useCurrentFrame();
  const s = 1 + 0.02 * Math.sin(f / 70);
  return (
    <svg viewBox="0 0 100 100" aria-hidden
      style={{ position: "absolute", right, top, width: size, height: size, transform: `translateY(-50%) scale(${s})`, opacity, pointerEvents: "none", ...style }}>
      {[16, 30, 46].map((r) => <circle key={r} cx="50" cy="50" r={r} fill="none" stroke={C.mint} strokeWidth={0.25} />)}
    </svg>
  );
}

/** Navy card background: flat navy, a faint purple glow low-left, the rings right. */
export function NavyBackdrop({ rings = true, vertical = false }: { rings?: boolean; vertical?: boolean }) {
  return (
    <AbsoluteFill style={{ background: C.navy }}>
      <AbsoluteFill style={{ background: `radial-gradient(1200px 800px at ${vertical ? "10% 80%" : "8% 110%"}, rgba(99,85,255,.28), transparent 70%)` }} />
      {rings && (vertical
        ? <Rings size={1500} right={-700} top="34%" />
        : <Rings />)}
    </AbsoluteFill>
  );
}

/**
 * Bridge's mark from cards.html: a mint node (you), a purple node (who can say yes), and the white
 * curve through the friend in between. `draw` animates the nodes popping and the curve drawing.
 */
export function BridgeMark({ size, draw = false, delay = 0 }: { size: number; draw?: boolean; delay?: number }) {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const a = draw ? spring({ frame: f - delay, fps, config: { damping: 14, stiffness: 160 } }) : 1;
  const line = draw ? interpolate(f - delay - 4, [0, 18], [0, 1], { ...clamp, easing: EASE_OUT }) : 1;
  const b = draw ? spring({ frame: f - delay - 16, fps, config: { damping: 14, stiffness: 160 } }) : 1;
  const len = 26; // approx path length in viewBox units
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden style={{ overflow: "visible", flexShrink: 0 }}>
      <path d="M5 17 C 9 6, 15 18, 19 7" stroke="#fff" strokeWidth={2} fill="none" strokeLinecap="round"
        strokeDasharray={len} strokeDashoffset={len * (1 - line)} />
      <circle cx="5" cy="17" r={3 * a} fill={C.mint} />
      <circle cx="19" cy="7" r={3 * b} fill={C.purple} />
    </svg>
  );
}

/** Navy → purple backdrop for browser footage, with two slow parallax glows. */
export function GradientBackdrop() {
  const f = useCurrentFrame();
  const dx = Math.sin(f / 90) * 40, dy = Math.cos(f / 110) * 30;
  return (
    <AbsoluteFill style={{ background: `linear-gradient(135deg, ${C.navyDeep} 0%, ${C.navy} 38%, #2B2A9C 72%, ${C.purple} 120%)` }}>
      <AbsoluteFill style={{ background: `radial-gradient(900px 700px at ${78 + dx / 30}% ${12 + dy / 30}%, rgba(99,85,255,.45), transparent 70%)` }} />
      <AbsoluteFill style={{ background: `radial-gradient(800px 600px at ${10 - dx / 40}% ${100 - dy / 40}%, rgba(48,255,180,.10), transparent 70%)` }} />
    </AbsoluteFill>
  );
}

/** Soft light backdrop for phone shots: mist with drifting purple and mint glows. */
export function SoftBackdrop() {
  const f = useCurrentFrame();
  const t = f / 30;
  return (
    <AbsoluteFill style={{ background: `linear-gradient(160deg, #F7F8FC 0%, ${C.mist} 50%, #E7E9F6 100%)` }}>
      <AbsoluteFill style={{ background: `radial-gradient(900px 900px at ${30 + Math.sin(t / 3) * 3}% ${30 + Math.cos(t / 4) * 3}%, rgba(99,85,255,.20), transparent 65%)` }} />
      <AbsoluteFill style={{ background: `radial-gradient(800px 800px at ${75 - Math.sin(t / 4) * 3}% ${80 - Math.cos(t / 3) * 3}%, rgba(48,255,180,.20), transparent 65%)` }} />
    </AbsoluteFill>
  );
}

export const Kicker = ({ children, size = 35, color = C.mint, style }: { children: React.ReactNode; size?: number; color?: string; style?: React.CSSProperties }) => (
  <div style={{ fontWeight: 600, fontSize: size, letterSpacing: "0.14em", textTransform: "uppercase", color, ...style }}>{children}</div>
);
