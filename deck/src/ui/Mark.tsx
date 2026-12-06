import type { CSSProperties } from "react";
import { gsap } from "../deck/timeline";

// The StanLead mark, flat: app/icon.svg's arch `M14 42c4-13 10-19 18-19s14 6 18 19` between two
// dots (you, the person who can say yes) with the friend node at the apex. Matte flat colours,
// no gloss, no shadow. Shared by the title and the close so both lockups match exactly.
//
//   <Mark width={227} className="my-mark" />
//   drawMark(tl, ".my-mark", "s0")        // arch draws you → friend → target, nodes appear as it passes
//
//   <div style={{ ...wordmarkStyle(LOCKUP.word.fontSize) }}>StanLead</div>
//   const box = lockupAt(960, 380)        // absolute boxes for the side-by-side lockup on the 1920 frame
//
// Parts carry stable class names (mk-arch, mk-you, mk-friend, mk-target) for slides that animate more.

export const ARCH_D = "M14 42c4-13 10-19 18-19s14 6 18 19";
const VB = { x: 7.5, y: 17.5, w: 49, h: 32 };            // tight box around the dots, arch and apex node
export const MARK_RATIO = VB.h / VB.w;                    // height / width

export function Mark({ width, className = "", style }: { width: number; className?: string; style?: CSSProperties }) {
  return (
    <svg className={`mk ${className}`} viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`} width={width} height={width * MARK_RATIO}
      style={{ display: "block", overflow: "visible", ...style }} aria-hidden>
      <path className="mk-arch" d={ARCH_D} style={{ fill: "none", stroke: "var(--purple)", strokeWidth: 5, strokeLinecap: "round" }} />
      <circle className="mk-you" cx={14} cy={43.5} r={5.5} style={{ fill: "var(--navy)" }} />
      <circle className="mk-target" cx={50} cy={43.5} r={5.5} style={{ fill: "var(--navy)" }} />
      <circle className="mk-friend" cx={32} cy={23} r={4.2} style={{ fill: "var(--purple-soft)", stroke: "var(--purple)", strokeWidth: 1.6 }} />
    </svg>
  );
}

// Draw-on: the arch draws left to right (1.1 s, "inout"); each node scales in from its centre as
// the line reaches it (0.5 s, "out", no overshoot). Reversible like any timeline tween.
export function drawMark(tl: gsap.core.Timeline, mark: Element | string, at: gsap.Position = 0, opts: { duration?: number } = {}) {
  const root = typeof mark === "string" ? document.querySelector(mark) : mark;
  if (!root) return tl;
  const d = opts.duration ?? 1.1;
  const off = (k: number): gsap.Position => (typeof at === "number" ? at + d * k : `${at ?? ""}+=${d * k}`);
  const node = { scale: 0, transformOrigin: "50% 50%", duration: 0.5, ease: "out" };
  tl.fromTo(root.querySelector(".mk-arch"), { drawSVG: "0%" }, { drawSVG: "100%", duration: d, ease: "inout" }, at);
  tl.from(root.querySelector(".mk-you"), node, at);
  tl.from(root.querySelector(".mk-friend"), node, off(0.45));
  tl.from(root.querySelector(".mk-target"), node, off(0.85));
  return tl;
}

// The wordmark's type. A logotype, so it keeps 800 and tight tracking at every size.
export const wordmarkStyle = (fontSize: number): CSSProperties => ({
  fontSize, fontWeight: 800, letterSpacing: "-.045em", lineHeight: 1, color: "var(--navy)", whiteSpace: "nowrap",
});

// Side-by-side lockup, measured on the 1920 frame in Plus Jakarta Sans 800: mark on the left, the
// wordmark to its right, the mark's dots sitting on the wordmark's baseline. Offsets are from the
// lockup's top-left; `width`/`height` are the whole lockup. Scale every number together if you
// need it smaller (`lockupAt(cx, cy, 0.5)`).
export const LOCKUP = {
  width: 1081, height: 180,
  mark: { x: 0, y: -4, width: 260 },             // height = width * MARK_RATIO; dots rest on the baseline
  word: { x: 316, y: 0, fontSize: 180, width: 765 },
};

export function lockupAt(cx: number, cy: number, scale = 1) {
  const L = LOCKUP, left = cx - (L.width * scale) / 2, top = cy - (L.height * scale) / 2;
  return {
    mark: { left: left + L.mark.x * scale, top: top + L.mark.y * scale, width: L.mark.width * scale },
    word: { left: left + L.word.x * scale, top: top + L.word.y * scale, fontSize: L.word.fontSize * scale, width: L.word.width * scale },
    scale,
  };
}
