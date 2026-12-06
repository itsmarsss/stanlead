// The graph space renderer: a hand-rolled perspective camera (math.ts) driving DOM + SVG.
// Nodes, labels and threads are projected in JS and drawn in 2D (crisp text, cheap glow);
// page cards are real CSS 3D planes inside a perspective container whose focal length matches
// the JS camera exactly, so both agree. Everything is a pure function of the props: no clocks.
import React, { createContext, useContext } from "react";
import { AbsoluteFill } from "remotion";
import { C, FONT } from "../../../theme";
import { Basis, V3, dof, project, toCam, qbez, clamp01, rnd, lerp, LABELS } from "./math";

export const G = {
  mint: C.mint,
  purple: C.purple,
  purpleSoft: "#B5BCFF",
  mist: C.mist,
  navy: C.navy,
  night: "#05071A",
  red: "#FF5A6E",
  muted: "#8F9BC8",
  font: FONT,
};

const Ctx = createContext<Basis | null>(null);
export const useBasis = () => {
  const b = useContext(Ctx);
  if (!b) throw new Error("graph primitives must be inside <Space>");
  return b;
};

const zi = (Z: number) => Math.max(1, Math.round(200000 - Z * 10));

/** Root of the space. `children` are primitives; `overlay` is 2D screen-space UI above it. */
export const Space: React.FC<{ basis: Basis; children?: React.ReactNode; vignette?: number; bg?: React.ReactNode }> = ({ basis, children, vignette = 1, bg }) => (
  <Ctx.Provider value={basis}>
    <AbsoluteFill style={{ background: `radial-gradient(120% 90% at 50% 38%, #101a52 0%, #0a1036 38%, ${G.night} 78%)`, overflow: "hidden", fontFamily: G.font }}>
      {bg}
      {/* the 3D stage: 0×0 box at screen centre; perspective = the JS focal length */}
      {/* perspective must sit on the planes' direct parent; origin = screen centre */}
      <div style={{ position: "absolute", left: 0, top: 0, width: basis.W, height: basis.H, perspective: `${basis.F}px`, perspectiveOrigin: `${basis.W / 2}px ${basis.H / 2}px` }}>{children}</div>
      {vignette > 0 && (
        <AbsoluteFill style={{ pointerEvents: "none", zIndex: 300000, background: `radial-gradient(100% 75% at 50% 50%, transparent 55%, rgba(2,3,14,${0.55 * vignette}) 100%)` }} />
      )}
    </AbsoluteFill>
  </Ctx.Provider>
);

// ─── Dust: depth cues, so every camera move reads as motion through space ──────────────────
export const Dust: React.FC<{ count?: number; center?: V3; spread?: V3; opacity?: number; seed?: string; t?: number }> = ({ count = 220, center = [0, 0, 1200], spread = [7000, 4200, 9000], opacity = 1, seed = "dust", t = 0 }) => {
  const b = useBasis();
  const dots: React.ReactNode[] = [];
  for (let i = 0; i < count; i++) {
    const p: V3 = [center[0] + (rnd(`${seed}x${i}`) - 0.5) * spread[0], center[1] + (rnd(`${seed}y${i}`) - 0.5) * spread[1], center[2] + (rnd(`${seed}z${i}`) - 0.5) * spread[2]];
    const pr = project(b, p);
    if (!pr.visible || pr.x < -40 || pr.x > b.W + 40 || pr.y < -40 || pr.y > b.H + 40) continue;
    const big = rnd(`${seed}b${i}`) > 0.86;
    const r = Math.min(4.5, (big ? 2.4 : 1.2) * pr.s * 1.6);
    const tw = 0.65 + 0.35 * Math.sin(t * (0.8 + rnd(`${seed}t${i}`)) + i);
    const a = Math.min(1, pr.s * 2.2) * (big ? 0.55 : 0.32) * tw * opacity;
    const col = rnd(`${seed}c${i}`) > 0.8 ? G.purpleSoft : rnd(`${seed}c${i}`) > 0.7 ? G.mint : G.mist;
    dots.push(<circle key={i} cx={pr.x} cy={pr.y} r={Math.max(0.6, r)} fill={col} opacity={a} />);
  }
  return <svg width={b.W} height={b.H} style={{ position: "absolute", inset: 0, zIndex: 1 }}>{dots}</svg>;
};

// ─── Node: a soft glowing person ───────────────────────────────────────────────────────────
export interface NodeProps {
  pos: V3;
  r?: number; // core radius, world units
  color?: string;
  glow?: number; // 0..1+ halo strength
  opacity?: number;
  scale?: number; // pop-in scale
  label?: string;
  sub?: string;
  labelOpacity?: number;
  labelSide?: "below" | "right" | "left" | "above";
  labelScale?: number;
  ring?: number; // 0..1 focus ring
  dim?: number; // 0..1 desaturate toward mist-grey
  blurBoost?: number;
}
export const Node: React.FC<NodeProps> = ({ pos, r = 12, color = G.mist, glow = 0.6, opacity = 1, scale = 1, label, sub, labelOpacity = 1, labelSide = "below", labelScale = 1, ring = 0, dim = 0, blurBoost = 0 }) => {
  const b = useBasis();
  const p = project(b, pos);
  if (!p.visible || opacity <= 0.002 || scale <= 0.001) return null;
  const R = Math.max(1.2, r * p.s * scale);
  const H = R * (5 + glow * 5);
  const blur = dof(b, p.z, blurBoost);
  if (p.x < -H || p.x > b.W + H || p.y < -H || p.y > b.H + H) return null;
  const fs = Math.max(24, Math.min(54, 38 * Math.sqrt(p.s) * labelScale));
  const col = dim > 0 ? mixHex(color, "#5A6390", dim) : color;
  const la = labelOpacity * LABELS.mul * clamp01((p.s - 0.12) * 4) * clamp01(1 - blur / 9);
  const lblPos: React.CSSProperties =
    labelSide === "right" ? { left: R + 14 + fs * 0.2, top: 0, transform: "translateY(-50%)", textAlign: "left" }
    : labelSide === "left" ? { right: R + 14 + fs * 0.2, top: 0, transform: "translateY(-50%)", textAlign: "right" }
    : labelSide === "above" ? { left: 0, bottom: R + 14, transform: "translateX(-50%)", textAlign: "center" }
    : { left: 0, top: R + 12, transform: "translateX(-50%)", textAlign: "center" };
  return (
    <div style={{ position: "absolute", left: p.x, top: p.y, zIndex: zi(p.z), opacity, filter: blur > 0.4 ? `blur(${blur.toFixed(1)}px)` : undefined }}>
      <div style={{ position: "absolute", left: -H, top: -H, width: H * 2, height: H * 2, borderRadius: "50%", mixBlendMode: "plus-lighter",
        background: `radial-gradient(circle, ${rgba(col, 0.55 * glow)} 0%, ${rgba(col, 0.18 * glow)} 22%, ${rgba(col, 0.05 * glow)} 48%, transparent 70%)` }} />
      {ring > 0.01 && (
        <div style={{ position: "absolute", left: -R * 2.6, top: -R * 2.6, width: R * 5.2, height: R * 5.2, borderRadius: "50%", border: `${Math.max(1.5, R * 0.14)}px solid ${rgba(col, 0.7 * ring)}`, transform: `scale(${0.7 + 0.3 * ring})`, boxShadow: `0 0 ${R * 2}px ${rgba(col, 0.35 * ring)}` }} />
      )}
      <div style={{ position: "absolute", left: -R, top: -R, width: R * 2, height: R * 2, borderRadius: "50%",
        background: `radial-gradient(circle at 38% 34%, #ffffff 0%, ${col} 55%, ${mixHex(col, "#0b1036", 0.35)} 100%)`,
        boxShadow: `0 0 ${R * 1.2}px ${rgba(col, 0.9)}, 0 0 ${R * 3}px ${rgba(col, 0.35 * glow)}` }} />
      {label && la > 0.01 && (
        <div style={{ position: "absolute", ...lblPos, whiteSpace: "nowrap", opacity: la, color: G.mist, fontSize: fs, fontWeight: 650, letterSpacing: "-0.01em", lineHeight: 1.15, textShadow: "0 2px 12px rgba(5,7,26,0.9)" }}>
          {label}
          {sub && <div style={{ fontSize: fs * 0.62, fontWeight: 500, color: G.purpleSoft, marginTop: 4, letterSpacing: 0 }}>{sub}</div>}
        </div>
      )}
    </div>
  );
};

// ─── Thread: a light thread between two points that draws on ───────────────────────────────
export interface ThreadProps {
  a: V3;
  b: V3;
  bend?: V3; // control point offset from the midpoint
  from?: number; // 0..1 start of the visible segment (retract)
  to?: number; // 0..1 end (draw-on)
  color?: string;
  width?: number; // px at focal distance
  opacity?: number;
  head?: boolean; // bright spark at the drawing tip
  dash?: boolean;
  glow?: number;
  segments?: number;
}
export function threadPoint(a: V3, b: V3, bend: V3 | undefined, t: number): V3 {
  const mid: V3 = [(a[0] + b[0]) / 2 + (bend?.[0] ?? 0), (a[1] + b[1]) / 2 + (bend?.[1] ?? 0), (a[2] + b[2]) / 2 + (bend?.[2] ?? 0)];
  return qbez(a, mid, b, t);
}
export const Thread: React.FC<ThreadProps> = ({ a, b: bb, bend, from = 0, to = 1, color = G.mint, width = 2.2, opacity = 1, head = true, dash = false, glow = 1, segments = 56 }) => {
  const b = useBasis();
  if (to - from <= 0.001 || opacity <= 0.002) return null;
  const pts: { x: number; y: number; s: number; z: number }[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = from + (to - from) * (i / segments);
    const p = project(b, threadPoint(a, bb, bend, t));
    if (p.visible) pts.push(p);
  }
  if (pts.length < 2) return null;
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");
  const sAvg = pts.reduce((s, p) => s + p.s, 0) / pts.length;
  const zAvg = pts.reduce((s, p) => s + p.z, 0) / pts.length;
  const w = Math.max(1.1, Math.min(6, width * sAvg));
  const blur = dof(b, zAvg);
  const tip = pts[pts.length - 1];
  return (
    <svg width={b.W} height={b.H} style={{ position: "absolute", inset: 0, zIndex: zi(zAvg) - 1, opacity, overflow: "visible", filter: blur > 0.6 ? `blur(${blur.toFixed(1)}px)` : undefined }}>
      <path d={d} fill="none" stroke={color} strokeOpacity={0.07 * glow} strokeWidth={w * 9} strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke={color} strokeOpacity={0.22 * glow} strokeWidth={w * 3.2} strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke={mixHex(color, "#ffffff", 0.35)} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash ? `${w * 3} ${w * 4}` : undefined} />
      {head && to < 0.995 && (
        <>
          <circle cx={tip.x} cy={tip.y} r={w * 7} fill={color} opacity={0.18} />
          <circle cx={tip.x} cy={tip.y} r={w * 2.2} fill="#ffffff" opacity={0.95} />
        </>
      )}
    </svg>
  );
};

// ─── Shatter: a thread breaking into particles ─────────────────────────────────────────────
export const Shatter: React.FC<{ a: V3; b: V3; bend?: V3; t: number; count?: number; color?: string; seed?: string; spread?: number; width?: number }> = ({ a, b: bb, bend, t, count = 240, color = G.red, seed = "sh", spread = 1, width = 2.2 }) => {
  const b = useBasis();
  if (t <= 0) return null;
  const shards: React.ReactNode[] = [];
  let zs = 0;
  for (let i = 0; i < count; i++) {
    const u = (i + rnd(`${seed}u${i}`)) / count;
    const p0 = threadPoint(a, bb, bend, u);
    // break propagates from the middle outwards: a fracture front
    const delay = Math.abs(u - 0.5) * 0.35 + rnd(`${seed}d${i}`) * 0.08;
    const tt = Math.max(0, t - delay);
    if (tt <= 0) continue;
    const ang = rnd(`${seed}a${i}`) * Math.PI * 2;
    const el = (rnd(`${seed}e${i}`) - 0.5) * 2;
    const sp = (60 + rnd(`${seed}s${i}`) * 260) * spread;
    const k = 1 - Math.exp(-tt * 2.6); // fast burst, long ease out
    const fall = tt * tt * 40; // a hint of gravity
    const p: V3 = [p0[0] + Math.cos(ang) * sp * k, p0[1] + Math.sin(ang) * sp * k * 0.8 + fall, p0[2] + el * sp * 0.9 * k];
    const pr = project(b, p);
    if (!pr.visible) continue;
    zs += pr.z;
    const life = clamp01(1 - tt / (0.9 + rnd(`${seed}l${i}`) * 1.1));
    if (life <= 0) continue;
    const hot = clamp01(1 - tt * 3); // white-hot at the break, cools to colour
    const sz = Math.max(0.7, (0.8 + rnd(`${seed}z${i}`) * 1.8) * pr.s * width * 0.6);
    const rot = ang + tt * (rnd(`${seed}r${i}`) - 0.5) * 8;
    const L = sz * (1.6 + rnd(`${seed}q${i}`) * 2.5);
    const fill = hot > 0.05 ? mixHex(color, "#ffffff", hot * 0.8) : color;
    shards.push(
      <g key={i} opacity={life} transform={`translate(${pr.x.toFixed(1)} ${pr.y.toFixed(1)}) rotate(${((rot * 180) / Math.PI).toFixed(1)})`}>
        {i % 6 === 0 ? <circle r={sz * 1.8} fill={color} opacity={0.18} /> : null}
        <rect x={-L / 2} y={-sz / 2} width={L} height={sz} rx={sz / 2} fill={fill} />
      </g>,
    );
  }
  const zAvg = shards.length ? zs / shards.length : 1000;
  return <svg width={b.W} height={b.H} style={{ position: "absolute", inset: 0, zIndex: zi(zAvg), overflow: "visible", mixBlendMode: "plus-lighter" }}>{shards}</svg>;
};

// ─── Plane: any DOM content placed as a real 3D plane in the space ─────────────────────────
export interface PlaneProps {
  pos: V3;
  w: number;
  h: number;
  yaw?: number; // radians, about world y
  pitch?: number; // radians, about the plane's x
  roll?: number;
  opacity?: number;
  billboard?: boolean; // always face the camera (keeps text readable)
  blur?: boolean; // apply depth of field
  children?: React.ReactNode;
  zBias?: number;
  style?: React.CSSProperties;
  /** keep the on-screen size at w×h px whatever the depth (UI cards that must stay readable) */
  fixed?: boolean;
}
export const Plane: React.FC<PlaneProps> = ({ pos, w, h, yaw = 0, pitch = 0, roll = 0, opacity = 1, billboard = false, blur = true, children, zBias = 0, style, fixed = false }) => {
  const b = useBasis();
  const [X, Y, Z] = toCam(b, pos);
  if (Z < 60 || opacity <= 0.002) return null;
  // plane axes in world (right, down)
  let R: V3, D: V3;
  if (billboard) {
    R = b.r; D = b.u;
  } else {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    const r0: V3 = [cy, 0, -sy];
    const d0: V3 = [sy * sp, cp, cy * sp];
    R = [r0[0] * cr + d0[0] * sr, r0[1] * cr + d0[1] * sr, r0[2] * cr + d0[2] * sr];
    D = [d0[0] * cr - r0[0] * sr, d0[1] * cr - r0[1] * sr, d0[2] * cr - r0[2] * sr];
  }
  const camv = (v: V3): V3 => [v[0] * b.r[0] + v[1] * b.r[1] + v[2] * b.r[2], v[0] * b.u[0] + v[1] * b.u[1] + v[2] * b.u[2], v[0] * b.f[0] + v[1] * b.f[1] + v[2] * b.f[2]];
  const kf = fixed ? Z / b.F : 1;
  const rc = camv(R).map((v) => v * kf) as V3, dc = camv(D).map((v) => v * kf) as V3;
  // CSS z points toward the viewer: flip camera Z
  const rx = rc[0], ry = rc[1], rz = -rc[2];
  const dx = dc[0], dy = dc[1], dz = -dc[2];
  const nx = ry * dz - rz * dy, ny = rz * dx - rx * dz, nz = rx * dy - ry * dx;
  const tx = X, ty = Y, tz = b.F - Z;
  const m = [rx, ry, rz, 0, dx, dy, dz, 0, nx, ny, nz, 0, tx, ty, tz, 1].map((v) => +v.toFixed(5)).join(",");
  const bl = blur ? dof(b, Z) : 0;
  // projected size check: skip if way off-screen
  const sc = b.F / Z;
  const sx = b.W / 2 + X * sc, sy2 = b.H / 2 + Y * sc;
  const ext = Math.max(w, h) * (fixed ? 1 : sc);
  if (sx < -ext * 1.2 || sx > b.W + ext * 1.2 || sy2 < -ext * 1.2 || sy2 > b.H + ext * 1.2) return null;
  return (
    <div style={{ position: "absolute", left: b.W / 2, top: b.H / 2, width: w, height: h, transformOrigin: "0 0", zIndex: zi(Z - zBias),
      transform: `matrix3d(${m}) translate(${-w / 2}px, ${-h / 2}px)`, opacity, backfaceVisibility: "hidden",
      filter: bl > 0.5 ? `blur(${(bl / Math.max(0.35, fixed ? 1 : sc)).toFixed(1)}px)` : undefined, ...style }}>
      {children}
    </div>
  );
};

// ─── colour helpers ────────────────────────────────────────────────────────────────────────
function hex(c: string): [number, number, number] {
  const h = c.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((x) => x + x).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgba = (c: string, a: number) => {
  const [r, g, b] = hex(c);
  return `rgba(${r},${g},${b},${clamp01(a).toFixed(3)})`;
};
export const mixHex = (a: string, b: string, t: number) => {
  const A = hex(a), B = hex(b);
  const m = A.map((v, i) => Math.round(lerp(v, B[i], clamp01(t))));
  return `#${m.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
};
