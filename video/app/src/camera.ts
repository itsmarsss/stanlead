// Screen Studio-style camera: push in on each key moment (point or rect), hold, then ease back
// out (or pan straight to the next moment when they're close). Pure functions of the frame.
import { interpolate } from "remotion";
import { EASE_CAMERA } from "./theme";
import type { ResolvedMoment } from "./timeline";

export interface Cam { s: number; cx: number; cy: number }
interface Key extends Cam { f: number }

const RAMP = 20; // frames to push in
const OUT = 24; // frames to ease back out
const HOLD = 45; // default hold after the moment

export function zoomTargets(moments: ResolvedMoment[]) {
  return moments.filter((m) => !m.noZoom && (m.rect || (m.x != null && m.y != null)));
}

export interface View { vw: number; vh: number; cw: number; ch: number; mode: "fit" | "cover" }

/**
 * Zoom values in the timeline are written for a 16:9 window ("1.5" = show 1/1.5 of the width).
 * `wf` converts them for any viewport: the camera scale at which the content's full width fits.
 * In 16:9 wf = 1; in the 9:16 cover viewport wf < 1, so the same number frames the same width.
 */
export function widthFit(v: View) {
  const base = v.mode === "cover" ? Math.max(v.vw / v.cw, v.vh / v.ch) : Math.min(v.vw / v.cw, v.vh / v.ch);
  return Math.min(1, v.vw / v.cw / base);
}

export function buildKeys(moments: ResolvedMoment[], base: Cam, maxZoom = 2.2, defaultZoom = 1.3, startF = 0, view?: View): Key[] {
  const keys: Key[] = [{ f: startF, ...base }];
  const zm = zoomTargets(moments);
  const wf = view ? widthFit(view) : 1;
  const b = view ? (view.mode === "cover" ? Math.max(view.vw / view.cw, view.vh / view.ch) : Math.min(view.vw / view.cw, view.vh / view.ch)) : 1;
  zm.forEach((m, i) => {
    const target: Cam = m.rect
      ? {
          // fit the rect (with margin) in the viewport, whatever its aspect
          s: Math.max(wf * (wf === 1 ? 1.1 : 1), Math.min(maxZoom * wf,
            view ? (0.72 * view.vw) / (m.rect[2] * view.cw * b) : 0.72 / m.rect[2],
            view ? (0.72 * view.vh) / (m.rect[3] * view.ch * b) : 0.72 / m.rect[3])),
          cx: m.rect[0] + m.rect[2] / 2, cy: m.rect[1] + m.rect[3] / 2,
        }
      : { s: Math.max(wf, (m.zoom ?? defaultZoom) * wf), cx: m.x!, cy: m.y! };
    const prev = keys[keys.length - 1];
    if (i === 0 && m.f - startF <= 12) {
      // the clip opens on this target: cut in already framed (no visible push from wide)
      keys[0] = { f: startF, ...target };
      const holdEnd0 = m.f + Math.round((m.hold ?? HOLD / 30) * 30);
      const next0 = zm[1];
      if (next0 && next0.f - RAMP <= holdEnd0 + OUT) keys.push({ f: Math.max(startF + 1, next0.f - RAMP), ...target });
      else { keys.push({ f: holdEnd0, ...target }); keys.push({ f: holdEnd0 + OUT, ...base }); }
      return;
    }
    const arrive = Math.max(prev.f + 6, m.f - 2);
    const start = Math.max(prev.f, arrive - RAMP);
    if (start > prev.f) keys.push({ ...prev, f: start });
    keys.push({ f: arrive, ...target });
    const holdEnd = m.f + Math.round((m.hold ?? HOLD / 30) * 30);
    const next = zm[i + 1];
    if (next && next.f - RAMP <= holdEnd + OUT) {
      keys.push({ f: Math.max(arrive + 1, Math.min(holdEnd, next.f - RAMP)), ...target });
    } else {
      keys.push({ f: holdEnd, ...target });
      keys.push({ f: holdEnd + OUT, ...base });
    }
  });
  return keys;
}

export function camAt(keys: Key[], f: number): Cam {
  if (f <= keys[0].f) return keys[0];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (f >= a.f && f <= b.f) {
      if (b.f === a.f) return b;
      const p = interpolate(f, [a.f, b.f], [0, 1], { easing: EASE_CAMERA });
      return {
        s: Math.exp(Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * p), // log space feels linear
        cx: a.cx + (b.cx - a.cx) * p,
        cy: a.cy + (b.cy - a.cy) * p,
      };
    }
  }
  return keys[keys.length - 1];
}

/** Pixel transform for content (cw×ch) shown in a viewport (vw×vh). mode cover|fit sets s=1. */
export function transformFor(cam: Cam, cw: number, ch: number, vw: number, vh: number, mode: "fit" | "cover") {
  const base = mode === "cover" ? Math.max(vw / cw, vh / ch) : Math.min(vw / cw, vh / ch);
  const k = base * cam.s;
  const dw = cw * k, dh = ch * k;
  let tx = vw / 2 - cam.cx * dw;
  let ty = vh / 2 - cam.cy * dh;
  // never show past the content's edges
  tx = dw >= vw ? Math.min(0, Math.max(vw - dw, tx)) : (vw - dw) / 2;
  ty = dh >= vh ? Math.min(0, Math.max(vh - dh, ty)) : (vh - dh) / 2;
  return { k, tx, ty, map: (x: number, y: number) => ({ x: tx + x * dw, y: ty + y * dh }) };
}
