// Screen-space pieces for the graph scenes: kinetic type, frosted page cards, labels, the mark.
import React from "react";
import { G, rgba } from "./engine/Space";
import { clamp01, E, ramp, spring01, FRAME } from "./engine/math";
import type { PageCardData } from "./world";

/** Per-word masked reveal (and optional exit). t in seconds; words rise out of a clip mask. */
export const Words: React.FC<{
  text: string; t: number; at: number; out?: number; size?: number; weight?: number; color?: string;
  stagger?: number; style?: React.CSSProperties; highlight?: string[]; hlColor?: string; align?: "center" | "left"; maxWidth?: number;
}> = ({ text, t, at, out, size = 84, weight = 750, color = G.mist, stagger = 0.07, style, highlight = [], hlColor = G.mint, align = "center", maxWidth }) => {
  const words = text.split(" ");
  const exit = out != null ? ramp(t, out, out + 0.6, E.inOut) : 0;
  if (t < at - 0.05 || exit >= 1) return null;
  return (
    <div style={{ fontSize: size, fontWeight: weight, letterSpacing: "-0.03em", lineHeight: 1.12, color, textAlign: align, maxWidth: maxWidth ?? FRAME.W - 120, margin: align === "center" ? "0 auto" : undefined, ...style }}>
      {words.map((w, i) => {
        const k = ramp(t, at + i * stagger, at + i * stagger + 0.75, E.expo);
        const ke = out != null ? ramp(t, out + i * 0.03, out + i * 0.03 + 0.5, E.in) : 0;
        const y = (1 - k) * 105 - ke * 105;
        const hl = highlight.includes(w.replace(/[.,]/g, ""));
        return (
          <span key={i} style={{ display: "inline-block", overflow: "hidden", overflowClipMargin: "0.22em", verticalAlign: "top", paddingBottom: "0.08em", marginRight: "0.26em" } as React.CSSProperties}>
            <span style={{ display: "inline-block", transform: `translateY(${y}%)`, opacity: clamp01(k * 1.6) * (1 - ke), color: hl ? hlColor : undefined, textShadow: hl ? `0 0 30px ${rgba(hlColor, 0.45)}` : undefined }}>{w}</span>
          </span>
        );
      })}
    </div>
  );
};

/**
 * The prompt-part label ("1 · Who can say yes"). Editor (round 3): it first lands as a ~0.9 s
 * kinetic title, ~64 px centred, then shrinks into the top-left corner tag. at < 0 = already a tag.
 */
export const StepLabel: React.FC<{ n: number; text: string; t: number; at: number; out?: number }> = ({ n, text: raw, t, at, out }) => {
  const text = raw.charAt(0).toUpperCase() + raw.slice(1);
  const k = at < 0 ? 1 : ramp(t, at, at + 0.35, E.expo);
  const o = out != null ? 1 - ramp(t, out, out + 0.5, E.inOut) : 1;
  if (k <= 0 || o <= 0) return null;
  // 0 = centred title, 1 = corner tag (moves after a 0.9 s hold)
  const m = at < 0 ? 1 : ramp(t, at + 0.9, at + 1.45, E.inOut);
  const s = 1.88 - 0.88 * m; // 34 px tag → ~64 px title
  const x = 96 + (960 - 96) * (1 - m), y = 84 + (350 - 84) * (1 - m); // the centred title sits above the node labels
  return (
    <div style={{ position: "absolute", left: x, top: y, zIndex: 300001, display: "flex", alignItems: "center", gap: 18, opacity: k * o,
      transform: `translate(${-50 * (1 - m)}%, ${(1 - k) * 16}px) scale(${s})`, transformOrigin: m < 0.5 ? "50% 50%" : "0% 50%" }}>
      <div style={{ width: 50, height: 50, borderRadius: 25, border: `2px solid ${G.mint}`, color: G.mint, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 800, boxShadow: `0 0 24px ${rgba(G.mint, 0.35)}` }}>{n}</div>
      <div style={{ fontSize: 34, fontWeight: 700, color: G.mist, letterSpacing: "-0.015em" }}>{text}</div>
    </div>
  );
};

/** Frosted dark-glass page card (lives inside a <Plane>). `mark` 0..1 sweeps a highlight over `data.mark`. */
export const PageCard: React.FC<{ data: PageCardData; w: number; h: number; mark?: number; tone?: "mint" | "red" | "purple"; dimLine?: number; children?: React.ReactNode }> = ({ data, w, h, mark = 0, tone = "mint", dimLine = 0, children }) => {
  const col = tone === "red" ? G.red : tone === "purple" ? G.purple : G.mint;
  const parts = data.mark && data.line.includes(data.mark) ? data.line.split(data.mark) : [data.line];
  return (
    <div style={{ width: w, height: h, boxSizing: "border-box", borderRadius: 26, padding: "26px 30px", color: G.mist, overflow: "hidden", position: "relative",
      background: "linear-gradient(155deg, rgba(190,200,255,0.20) 0%, rgba(120,130,220,0.09) 45%, rgba(40,50,140,0.14) 100%)",
      border: "1.5px solid rgba(220,225,255,0.28)", boxShadow: "0 30px 80px rgba(2,4,20,0.55), inset 0 1px 0 rgba(255,255,255,0.35)" }}>
      {/* specular sheen */}
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(115deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0) 38%)", pointerEvents: "none" }} />
      <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 22, fontWeight: 600, color: G.purpleSoft }}>
        <div style={{ width: 12, height: 12, borderRadius: 6, background: col, boxShadow: `0 0 10px ${col}` }} />
        {data.domain}<span style={{ color: "rgba(181,188,255,0.6)", fontWeight: 500 }}>{data.path}</span>
      </div>
      <div style={{ fontSize: 34, fontWeight: 750, marginTop: 10, letterSpacing: "-0.015em" }}>{data.title}</div>
      <div style={{ fontSize: 27, lineHeight: 1.4, marginTop: 12, color: "rgba(242,244,248,0.86)", opacity: 1 - dimLine * 0.6 }}>
        {parts.length === 2 ? (
          <>
            {parts[0]}
            <span style={{ position: "relative", color: mark > 0.5 ? "#fff" : undefined }}>
              <span style={{ position: "absolute", left: -4, right: -4, top: 2, bottom: 0, borderRadius: 6, background: rgba(col, 0.32), transformOrigin: "0 50%", transform: `scaleX(${mark})`, boxShadow: mark > 0.9 ? `0 0 18px ${rgba(col, 0.35)}` : undefined }} />
              <span style={{ position: "relative" }}>{data.mark}</span>
            </span>
            {parts[1]}
          </>
        ) : data.line}
      </div>
      {children}
    </div>
  );
};

/** StanLead mark (components/Brand.tsx): arch between two dots on the accent tile. */
export const ARCH_D = "M14 42c4-13 10-19 18-19s14 6 18 19";
export const ACCENT = "#D61F69";
export const Mark: React.FC<{ size: number; tile?: number; draw?: number; dots?: number; glow?: number }> = ({ size, tile = 1, draw = 1, dots = 1, glow = 0 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" style={{ overflow: "visible" }}>
    <rect width="64" height="64" rx="18" fill={ACCENT} opacity={tile} transform={`translate(32 32) scale(${0.6 + 0.4 * tile}) translate(-32 -32)`} />
    {glow > 0 && <path d={ARCH_D} fill="none" stroke={G.mint} strokeOpacity={0.25 * glow} strokeWidth={14} strokeLinecap="round" />}
    <path d={ARCH_D} fill="none" stroke="#fff" strokeWidth={6} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - draw} />
    <circle cx="14" cy="44" r={5.5 * dots} fill="#fff" />
    <circle cx="50" cy="44" r={5.5 * dots} fill="#fff" />
  </svg>
);

/** Arch path sampled in 64-unit mark space (for threads that fold into the mark). */
export function archPoint(u: number): [number, number] {
  // two cubic segments: (14,42)(18,29)(24,23)(32,23) and (32,23)(40,23)(46,29)(50,42)
  const seg = u < 0.5 ? [[14, 42], [18, 29], [24, 23], [32, 23]] : [[32, 23], [40, 23], [46, 29], [50, 42]];
  const t = u < 0.5 ? u * 2 : (u - 0.5) * 2, m = 1 - t;
  const c = (i: number) => m * m * m * seg[0][i] + 3 * m * m * t * seg[1][i] + 3 * m * t * t * seg[2][i] + t * t * t * seg[3][i];
  return [c(0), c(1)];
}

export const Chip: React.FC<{ children: React.ReactNode; color?: string; style?: React.CSSProperties }> = ({ children, color = G.mint, style }) => (
  <div style={{ display: "inline-flex", alignItems: "center", gap: 10, padding: "10px 20px", borderRadius: 999, fontSize: 24, fontWeight: 650, color: G.mist, whiteSpace: "nowrap",
    background: "rgba(14,20,64,0.72)", border: `1.5px solid ${rgba(color, 0.6)}`, boxShadow: `0 0 26px ${rgba(color, 0.25)}, 0 12px 30px rgba(0,0,0,0.35)`, ...style }}>
    {children}
  </div>
);

/** A pop-in scale using a spring, from `at` seconds. */
export const pop = (t: number, at: number, stiff = 160, damp = 13) => Math.max(0, spring01(t - at, stiff, damp));

/**
 * The StanLead lockup assembling: the mark (already drawn by the caller's threads or particles)
 * slides left as the wordmark rises in letter by letter, then the tagline word by word.
 * `at` = when the white arch + dots are complete at `center`, `bigSize` px.
 */
export const Lockup: React.FC<{ t: number; at: number; center?: [number, number]; bigSize?: number; tagline?: string; sub?: string; out?: number; markGlow?: number }> = ({ t, at, center = [960, 450], bigSize = 360, tagline, sub, out, markGlow = 0 }) => {
  const tile = ramp(t, at + 0.15, at + 0.75, E.expo);
  const slide = ramp(t, at + 0.5, at + 1.3, E.inOut);
  const o = out != null ? 1 - ramp(t, out, out + 0.45, E.inOut) : 1;
  if (t < at - 0.05 || o <= 0) return null;
  const small = FRAME.W < FRAME.H ? 190 : 156, WM = 158; // wordmark font size
  const wordW = WM * 4.05; // "StanLead" ≈ 4.05 em at -0.045em tracking (Plus Jakarta 800)
  const total = small + 40 + wordW;
  const V = FRAME.W < FRAME.H;
  const endX = V ? FRAME.W / 2 : FRAME.W / 2 - total / 2 + small / 2;
  const endY = V ? center[1] - 90 : center[1] - 10;
  const size = bigSize + (small - bigSize) * slide;
  const cx = center[0] + (endX - center[0]) * slide, cy = center[1] + (endY - center[1]) * slide;
  const breathe = 1 + 0.012 * Math.sin((t - at) * 1.3);
  const letters = "StanLead".split("");
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 300002, opacity: o, transform: `scale(${breathe})`, transformOrigin: "50% 45%" }}>
      <div style={{ position: "absolute", left: cx - size / 2, top: cy - size / 2, filter: `drop-shadow(0 20px 60px rgba(214,31,105,${0.35 * tile}))` }}>
        <Mark size={size} tile={tile} glow={markGlow} />
      </div>
      <div style={{ position: "absolute", left: V ? FRAME.W / 2 : endX + small / 2 + 40, top: V ? endY + small / 2 + 10 : endY - WM * 0.62, transform: V ? "translateX(-50%)" : undefined, fontSize: WM, fontWeight: 800, letterSpacing: "-0.045em", color: G.mist, whiteSpace: "nowrap", lineHeight: 1.2 }}>
        {letters.map((ch, i) => {
          const k = ramp(t, at + 1.12 + i * 0.04, at + 1.8 + i * 0.04, E.expo);
          return (
            <span key={i} style={{ display: "inline-block", overflow: "hidden", overflowClipMargin: "0.2em", verticalAlign: "top" } as React.CSSProperties}>
              <span style={{ display: "inline-block", transform: `translateY(${(1 - k) * 110}%) rotate(${(1 - k) * 6}deg)` }}>{ch}</span>
            </span>
          );
        })}
      </div>
      {tagline && (
        <div style={{ position: "absolute", left: 0, right: 0, top: V ? endY + small / 2 + 230 : endY + 150 }}>
          <Words text={tagline} t={t} at={at + 1.6} size={V ? 60 : 50} weight={650} color={G.mist} stagger={0.06} highlight={["already", "know"]} maxWidth={V ? 900 : 1600} />
        </div>
      )}
      {sub && (
        <div style={{ position: "absolute", left: 0, right: 0, top: V ? endY + small / 2 + 420 : endY + 240, opacity: ramp(t, at + 2.2, at + 2.9, E.out), textAlign: "center", fontSize: 30, fontWeight: 600, color: G.purpleSoft, letterSpacing: "0.01em" }}>{sub}</div>
      )}
    </div>
  );
};
