// Pure math for the graph space: vectors, a look-at perspective camera, eased keyframe tracks.
// World units: y points DOWN (screen convention), z points away from the viewer. At the camera's
// focal distance (≈ 1480 units at fov 40°, 1080p) one world unit is one pixel.
import { Easing, random } from "remotion";

export type V3 = [number, number, number];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lerp3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Quadratic bezier in 3D. */
export const qbez = (a: V3, c: V3, b: V3, t: number): V3 => {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1], u * u * a[2] + 2 * u * t * c[2] + t * t * b[2]];
};

// ─── Easing ────────────────────────────────────────────────────────────────────────────────
export const E = {
  out: Easing.bezier(0.2, 0.8, 0.2, 1), // entrances
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
  cam: Easing.bezier(0.45, 0, 0.15, 1), // camera dollies: slow start, long glide
  soft: Easing.bezier(0.33, 0, 0.2, 1),
  expo: Easing.bezier(0.16, 1, 0.3, 1),
  in: Easing.bezier(0.5, 0, 0.75, 0),
};

/** 0→1 over [a,b] seconds with an easing; clamped. */
export const ramp = (t: number, a: number, b: number, ease: (x: number) => number = E.out) =>
  ease(clamp01((t - a) / Math.max(1e-6, b - a)));

/** A damped spring 0→1 (closed form), t in seconds since start. Slight overshoot. */
export const spring01 = (t: number, stiffness = 120, damping = 14) => {
  if (t <= 0) return 0;
  const w0 = Math.sqrt(stiffness), z = damping / (2 * w0);
  if (z >= 1) return 1 - (1 + w0 * t) * Math.exp(-w0 * t);
  const wd = w0 * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + (z * w0 / wd) * Math.sin(wd * t));
};

/** Smooth deterministic wander, for "never static" drift. */
export const wander = (t: number, seed: number) =>
  Math.sin(t * 0.37 + seed * 1.7) * 0.6 + Math.sin(t * 0.61 + seed * 3.1) * 0.3 + Math.sin(t * 1.13 + seed * 0.7) * 0.1;

export const rnd = (seed: string | number) => random(seed);

// ─── Camera ────────────────────────────────────────────────────────────────────────────────
export interface Cam {
  pos: V3;
  look: V3;
  fov: number; // vertical, degrees
  roll: number; // radians
  focus: number; // focus distance (world units from the camera) for depth of field
  aperture: number; // blur px per unit of |1/Z - 1/focus| scaled; 0 = sharp everywhere
}

/** Current composition size; set by the beat wrapper from useVideoConfig() before each render. */
export const FRAME = { W: 1920, H: 1080 };
export const vertical = () => FRAME.W < FRAME.H;
/** Multiplier on every graph node label for the current frame (quiet windows); set by the beat wrapper. */
export const LABELS = { mul: 1 };

export interface Basis { r: V3; u: V3; f: V3; F: number; cam: Cam; W: number; H: number }

export function basis(cam: Cam, W = FRAME.W, H = FRAME.H): Basis {
  const f = norm(sub(cam.look, cam.pos));
  const up: V3 = [0, -1, 0];
  let r = norm(cross(f, up));
  let u = cross(f, r);
  if (cam.roll) {
    const c = Math.cos(cam.roll), s = Math.sin(cam.roll);
    const r2 = add(mul(r, c), mul(u, s)), u2 = add(mul(u, c), mul(r, -s));
    r = r2; u = u2;
  }
  // fov is measured on the short side, so a 9:16 frame shows the same scale as 16:9, cropped
  const F = (Math.min(W, H) / 2) / Math.tan((cam.fov * Math.PI) / 360);
  return { r, u, f, F, cam, W, H };
}

export interface Proj { x: number; y: number; z: number; s: number; visible: boolean; X: number; Y: number }

/** Camera-space coords (X right, Y down, Z forward). */
export function toCam(b: Basis, p: V3): V3 {
  const d = sub(p, b.cam.pos);
  return [dot(d, b.r), dot(d, b.u), dot(d, b.f)];
}

export function project(b: Basis, p: V3): Proj {
  const [X, Y, Z] = toCam(b, p);
  const visible = Z > 40;
  const s = b.F / Math.max(Z, 1);
  return { x: b.W / 2 + X * s, y: b.H / 2 + Y * s, z: Z, s, visible, X, Y };
}

/** Depth-of-field blur radius (px) for something at camera depth Z. */
export function dof(b: Basis, Z: number, extra = 0) {
  const { focus, aperture } = b.cam;
  if (!aperture) return 0;
  const coc = Math.abs(1 / Math.max(Z, 1) - 1 / focus) * b.F * aperture;
  return Math.min(18, coc + extra);
}

// ─── Keyframed camera track ────────────────────────────────────────────────────────────────
export interface CamKey extends Partial<Cam> { t: number; ease?: (x: number) => number }

/** Interpolates camera keys (seconds). Every segment is eased; missing fields carry forward. */
export function camAt(keys: CamKey[], t: number): Cam {
  const full: Cam[] = [];
  let prev: Cam = { pos: [0, 0, -1500], look: [0, 0, 0], fov: 40, roll: 0, focus: 1500, aperture: 0 };
  for (const k of keys) {
    prev = { pos: k.pos ?? prev.pos, look: k.look ?? prev.look, fov: k.fov ?? prev.fov, roll: k.roll ?? prev.roll, focus: k.focus ?? prev.focus, aperture: k.aperture ?? prev.aperture };
    full.push(prev);
  }
  if (t <= keys[0].t) return full[0];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i].t) {
      const a = full[i - 1], b = full[i];
      const e = (keys[i].ease ?? E.cam)((t - keys[i - 1].t) / (keys[i].t - keys[i - 1].t));
      return { pos: lerp3(a.pos, b.pos, e), look: lerp3(a.look, b.look, e), fov: lerp(a.fov, b.fov, e), roll: lerp(a.roll, b.roll, e), focus: lerp(a.focus, b.focus, e), aperture: lerp(a.aperture, b.aperture, e) };
    }
  }
  return full[full.length - 1];
}

/** Adds a slow, deterministic handheld-ish float so the camera is never locked off. */
export function withDrift(c: Cam, t: number, amt = 1): Cam {
  return {
    ...c,
    pos: add(c.pos, [wander(t, 1) * 26 * amt, wander(t, 2) * 16 * amt, wander(t, 3) * 20 * amt]),
    look: add(c.look, [wander(t, 4) * 8 * amt, wander(t, 5) * 6 * amt, 0]),
    roll: c.roll + wander(t, 6) * 0.008 * amt,
  };
}
