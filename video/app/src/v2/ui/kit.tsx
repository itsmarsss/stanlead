// Shared pieces for the v2 product shots: the app's tokens (app/globals.css on main), spring
// helpers, a floating lit "product" wrapper, and small recreations of app atoms (Avatar,
// SourceChip, checks). Everything is frame-driven (no CSS animation), so renders are
// deterministic and transparent-friendly: no component paints a full-frame background.
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { loadFont as loadJakarta } from "@remotion/google-fonts/PlusJakartaSans";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { initials } from "../names";

// The app's UI font is Inter (app/layout.tsx); the film's display type is Plus Jakarta Sans.
const inter = loadInter("normal", { weights: ["400", "500", "600", "700"], subsets: ["latin"] });
const jakarta = loadJakarta("normal", { weights: ["400", "500", "600", "700", "800"], subsets: ["latin"] });
export const UI_FONT = `${inter.fontFamily}, system-ui, sans-serif`;
export const FILM_FONT = `${jakarta.fontFamily}, system-ui, sans-serif`;
export const MONO = `ui-monospace, SFMono-Regular, Menlo, monospace`;

/** app/globals.css :root on origin/main. */
export const APP = {
  bg: "#FFFFFF", ink: "#222222", muted: "#6A6A6A", line: "#EBEBEB", soft: "#F7F7F7",
  accent: "#D61F69", accentStrong: "#B5145A", accentSoft: "#FDECF3",
  ok: "#15803D", okSoft: "#EDF7F0", okInk: "#14532D", warn: "#B45309", warnSoft: "#FDF4E7",
  danger: "#DC2626", dangerSoft: "#FEECEC",
  radius: 16, radiusSm: 12,
} as const;

/** The film around the UI (PLAN-v2 § Look and feel). */
export const FILM = { navy: "#131F60", navyDeep: "#0B1340", ink: "#060A22", mint: "#30FFB4", purple: "#6355FF" } as const;

/** Layered product-shot shadow: contact + mid + long ambient, tinted navy. */
export const SHADOW = (lift = 1) =>
  [
    `0 ${1 * lift}px ${2 * lift}px rgba(8,12,40,.10)`,
    `0 ${8 * lift}px ${20 * lift}px rgba(8,12,40,.16)`,
    `0 ${30 * lift}px ${70 * lift}px rgba(8,12,40,.32)`,
  ].join(", ");

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Spring from 0 → 1 starting at `at`. */
export function useSpring() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (at: number, cfg: { damping?: number; stiffness?: number; mass?: number } = {}) =>
    spring({ frame: frame - at, fps, config: { damping: 18, stiffness: 120, mass: 1, ...cfg } });
}

/** Ease-out cubic progress from a → b frames. */
export const ease = (frame: number, a: number, b: number) => {
  const t = interpolate(frame, [a, b], [0, 1], clamp);
  return 1 - Math.pow(1 - t, 3);
};
export const easeInOut = (frame: number, a: number, b: number) => {
  const t = interpolate(frame, [a, b], [0, 1], clamp);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};

/**
 * A floating product shot: app-native px scaled up with `scale`, drifting slowly (never static).
 * 2D transforms only (a hair of rotation stands in for tilt): 3D transforms make Chrome raster the
 * layer once and upscale it, which turns text soft under the camera's push-ins.
 */
export const Float: React.FC<{
  children: React.ReactNode; scale?: number; tilt?: number; drift?: number; seed?: number;
  rx?: number; ry?: number; style?: React.CSSProperties;
}> = ({ children, scale = 2, tilt = 1, drift = 1, seed = 0, rx = 0, ry = 0, style }) => {
  const f = useCurrentFrame() + seed * 37;
  const rot = (Math.sin(f / 80) * 0.35 * tilt) + (ry - rx) * 0.06;
  const x = Math.cos(f / 90) * 4 * drift;
  const y = Math.sin(f / 55) * 6 * drift;
  return (
    <div style={style}>
      <div style={{ transform: `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
};

/** A diagonal sheen that crosses its parent once between `at` and `at + dur`. Parent needs overflow hidden + relative. */
export const Sweep: React.FC<{ at: number; dur?: number; strength?: number; radius?: number }> = ({ at, dur = 40, strength = 0.55, radius = 0 }) => {
  const frame = useCurrentFrame();
  const t = easeInOut(frame, at, at + dur);
  if (frame < at || frame > at + dur) return null;
  return (
    <div style={{ position: "absolute", inset: 0, borderRadius: radius, overflow: "hidden", pointerEvents: "none", zIndex: 50 }}>
      <div style={{
        position: "absolute", top: "-50%", bottom: "-50%", width: "40%", left: `${-50 + t * 160}%`,
        transform: "rotate(18deg)",
        background: `linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,${strength}) 50%, rgba(255,255,255,0) 100%)`,
        mixBlendMode: "soft-light",
      }} />
    </div>
  );
};

/** The app's card: white, hairline, 16 px radius, product shadow. */
export const Card: React.FC<{ children: React.ReactNode; style?: React.CSSProperties; lift?: number; pad?: number }> = ({ children, style, lift = 1, pad = 20 }) => (
  <div style={{
    position: "relative", background: APP.bg, border: `1px solid ${APP.line}`, borderRadius: APP.radius, padding: pad,
    boxShadow: SHADOW(lift), fontFamily: UI_FONT, color: APP.ink, overflow: "hidden", ...style,
  }}>{children}</div>
);

export const Avatar: React.FC<{ name: string; size?: number; tone?: "soft" | "ink" | "accent" | "accentSoft"; style?: React.CSSProperties }> = ({ name, size = 44, tone = "soft", style }) => {
  const bg = { soft: APP.soft, ink: APP.ink, accent: APP.accent, accentSoft: APP.accentSoft }[tone];
  const fg = { soft: APP.ink, ink: "#fff", accent: "#fff", accentSoft: APP.accentStrong }[tone];
  return (
    <span style={{
      width: size, height: size, borderRadius: size, background: bg, color: fg, display: "flex", alignItems: "center",
      justifyContent: "center", fontWeight: 600, fontSize: size * 0.34, flexShrink: 0, letterSpacing: 0.2,
      boxShadow: tone === "soft" ? `inset 0 0 0 1px ${APP.line}` : undefined, ...style,
    }}>{initials(name)}</span>
  );
};

export const CheckIcon: React.FC<{ size?: number; color?: string; width?: number; progress?: number }> = ({ size = 14, color = "currentColor", width = 2, progress = 1 }) => (
  <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke={color} strokeWidth={width} style={{ flexShrink: 0 }}>
    <path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - progress} />
  </svg>
);

/** SourceChip, as on main: green receipt pill "domain · relation". */
export const SourceChip: React.FC<{ label: string; style?: React.CSSProperties }> = ({ label, style }) => (
  <span style={{
    display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 999, background: APP.okSoft, color: APP.okInk,
    boxShadow: `inset 0 0 0 1px rgba(21,128,61,.15)`, padding: "3px 10px", fontSize: 13, fontWeight: 500, whiteSpace: "nowrap", ...style,
  }}>
    <CheckIcon size={13} color={APP.ok} />{label}
  </span>
);

/** The StanLead mark: the arch between two dots (components/Brand.tsx). */
export const Mark: React.FC<{ size?: number; color?: string }> = ({ size = 28, color = APP.accent }) => (
  <svg viewBox="0 0 64 64" width={size} height={size}>
    <rect width="64" height="64" rx="18" fill={color} />
    <path d="M14 42c4-13 10-19 18-19s14 6 18 19" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
    <circle cx="14" cy="44" r="5.5" fill="#fff" /><circle cx="50" cy="44" r="5.5" fill="#fff" />
  </svg>
);

export const Logo: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
    <Mark size={size * 1.4} />
    <span style={{ fontSize: size, fontWeight: 700, letterSpacing: "-0.02em", color: APP.accent }}>StanLead</span>
  </span>
);

/** Preview backdrop: the film's navy graph space, stand-in for the 3D agent's scene. */
export const PreviewStage: React.FC<{ children: React.ReactNode; backdrop?: boolean }> = ({ children, backdrop = true }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ fontFamily: UI_FONT }}>
      {backdrop && (
        <AbsoluteFill style={{ background: `radial-gradient(ellipse 80% 70% at ${50 + Math.sin(frame / 90) * 6}% 45%, ${FILM.navy} 0%, ${FILM.navyDeep} 45%, ${FILM.ink} 100%)` }}>
          <AbsoluteFill style={{ background: `radial-gradient(circle at 18% 80%, rgba(99,85,255,.22), transparent 40%), radial-gradient(circle at 85% 15%, rgba(48,255,180,.10), transparent 35%)` }} />
        </AbsoluteFill>
      )}
      {children}
    </AbsoluteFill>
  );
};

/** A camera key: at frame `f`, centre stage point (cx, cy) on screen at zoom `s`. */
export type CamKey = { f: number; cx: number; cy: number; s: number };

/** Eased camera between keys (in-out cubic per segment; zoom in log space so pushes feel even). */
export function camAt(frame: number, keys: CamKey[]): { cx: number; cy: number; s: number } {
  if (!keys.length) return { cx: 960, cy: 540, s: 1 };
  if (frame <= keys[0].f) return keys[0];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (frame <= b.f) {
      const t = easeInOut(frame, a.f, b.f);
      return { cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t, s: Math.exp(Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * t) };
    }
  }
  return keys[keys.length - 1];
}

/** Product-film camera over a 1920×1080 stage. Children are laid out in stage coordinates. */
export const Camera: React.FC<{ keys: CamKey[]; children: React.ReactNode; drift?: number }> = ({ keys, children, drift = 1 }) => {
  const frame = useCurrentFrame();
  const c = camAt(frame, keys);
  const dx = Math.sin(frame / 47) * 6 * drift, dy = Math.cos(frame / 61) * 4 * drift;
  return (
    <div style={{
      position: "absolute", left: 0, top: 0, width: 1920, height: 1080, transformOrigin: "0 0",
      transform: `translate(${960 - c.cx * c.s + dx}px, ${540 - c.cy * c.s + dy}px) scale(${c.s})`,
    }}>
      {children}
    </div>
  );
};

/** A soft drifting light behind a hero element (stage coords), so the navy never reads as dead space. */
export const Glow: React.FC<{ x: number; y: number; r?: number; color?: string; opacity?: number }> = ({ x, y, r = 520, color = "99,85,255", opacity = 0.45 }) => {
  const frame = useCurrentFrame();
  const ox = Math.sin(frame / 70) * 40, oy = Math.cos(frame / 83) * 30;
  return <div style={{
    position: "absolute", left: x - r + ox, top: y - r + oy, width: r * 2, height: r * 2, borderRadius: "50%", pointerEvents: "none",
    background: `radial-gradient(circle, rgba(${color},${opacity}) 0%, rgba(${color},${opacity * 0.35}) 38%, rgba(${color},0) 70%)`,
  }} />;
};

/** Deterministic PRNG. */
export function rng(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}
