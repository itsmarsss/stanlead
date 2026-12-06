import { useId, type CSSProperties } from "react";
import { gsap } from "../deck/timeline";

// The StanLead mark, the "open door" (app/icon.svg): a disc (centre 64,64, r 38) with an arched
// doorway cut into its bottom, on a rounded #5443EE tile. Flat colours, no gloss, no shadow.
// Shared by the title and the close so both lockups match exactly.
//
//   <Mark width={172} />                         // the app-icon tile (default)
//   <Mark width={172} form="bare" />             // the door shape alone: purple on light…
//   <Mark width={172} form="bare" tone="dark" /> // …white on dark
//   drawMark(tl, el, "s0")                       // tile settles in, the disc draws then fills, the door opens
//
//   <div style={{ ...wordmarkStyle(LOCKUP.word.fontSize) }}>StanLead</div>
//   const box = lockupAt(960, 380)               // absolute boxes for the side-by-side lockup on the 1920 frame
//
// The disc is drawn as a filled circle masked by the doorway, which is exactly the icon's path
// `M74 100.66A38 38 0 1 0 54 100.66V66a10 10 0 0 1 20 0Z`, but lets the door slide up to "open".
// Parts carry stable class names (mk-tile, mk-ring, mk-disc, mk-door) for slides that animate more.

export const DOOR_D = "M74 100.66A38 38 0 1 0 54 100.66V66a10 10 0 0 1 20 0Z";
const TILE = "#5443EE";
export const MARK_RATIO = 1;                              // height / width: the mark is square

export function Mark({ width, className = "", style, form = "tile", tone = "light" }: {
  width: number; className?: string; style?: CSSProperties; form?: "tile" | "bare"; tone?: "light" | "dark";
}) {
  const id = `mk${useId().replace(/:/g, "")}`;
  const ink = form === "tile" || tone === "dark" ? "#fff" : "var(--purple)";
  return (
    <svg className={`mk ${className}`} viewBox="0 0 128 128" width={width} height={width} style={{ display: "block", ...style }} aria-hidden>
      <defs>
        <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="128" height="128">
          <rect width="128" height="128" fill="#fff" />
          {/* the doorway, extended below the disc so it can slide up from outside it */}
          <path className="mk-door" d="M54 118V66a10 10 0 0 1 20 0V118Z" fill="#000" />
        </mask>
      </defs>
      {form === "tile" && <rect className="mk-tile" width="128" height="128" rx="28" style={{ fill: TILE }} />}
      <circle className="mk-disc" cx="64" cy="64" r="38" mask={`url(#${id})`} style={{ fill: ink }} />
      {/* outline used only while drawing on; starts at the bottom, by the door */}
      <circle className="mk-ring" cx="64" cy="64" r="38" transform="rotate(90 64 64)"
        style={{ fill: "none", stroke: ink, strokeWidth: 3, opacity: 0 }} />
    </svg>
  );
}

// Draw-on, about 1.2 s, no overshoot: the tile settles in (0.6 s), the disc's outline draws round
// from the bottom (0.7 s, "inout"), the disc fills as the outline fades, then the doorway slides
// up into it: the door opens. Reversible like any timeline tween.
export function drawMark(tl: gsap.core.Timeline, mark: Element | string, at: gsap.Position = 0, opts: { duration?: number } = {}) {
  const root = typeof mark === "string" ? document.querySelector(mark) : mark;
  if (!root) return tl;
  const k = (opts.duration ?? 1.2) / 1.2;
  const off = (d: number): gsap.Position => (typeof at === "number" ? at + d * k : `${at ?? ""}+=${d * k}`);
  const q = (s: string) => root.querySelector(s);
  const tile = q(".mk-tile"), ring = q(".mk-ring"), disc = q(".mk-disc"), door = q(".mk-door");
  if (tile) tl.from(tile, { opacity: 0, scale: 0.92, transformOrigin: "50% 50%", duration: 0.6 * k, ease: "out" }, at);
  tl.fromTo(ring, { opacity: 1, drawSVG: "0%" }, { drawSVG: "100%", duration: 0.7 * k, ease: "inout" }, off(0.05));
  tl.from(disc, { opacity: 0, duration: 0.4 * k, ease: "out" }, off(0.6));
  tl.to(ring, { opacity: 0, duration: 0.4 * k, ease: "out" }, off(0.6));
  tl.from(door, { y: 52, duration: 0.55 * k, ease: "out" }, off(0.65));
  return tl;
}

// The wordmark's type. A logotype, so it keeps 800 and tight tracking at every size.
export const wordmarkStyle = (fontSize: number): CSSProperties => ({
  fontSize, fontWeight: 800, letterSpacing: "-.045em", lineHeight: 1, color: "var(--navy)", whiteSpace: "nowrap",
});

// Side-by-side lockup, measured on the 1920 frame in Plus Jakarta Sans 800: the square mark on the
// left, the wordmark to its right, the mark's centre on the wordmark's cap-height centre (94 px
// into the 180 px line box). Offsets are from the lockup's top-left; `width`/`height` are the whole
// lockup. Scale every number together if you need it smaller (`lockupAt(cx, cy, 0.5)`).
export const LOCKUP = {
  width: 989, height: 180,
  mark: { x: 0, y: 8, width: 172 },              // square: height = width
  word: { x: 224, y: 0, fontSize: 180, width: 765 },
};

export function lockupAt(cx: number, cy: number, scale = 1) {
  const L = LOCKUP, left = cx - (L.width * scale) / 2, top = cy - (L.height * scale) / 2;
  return {
    mark: { left: left + L.mark.x * scale, top: top + L.mark.y * scale, width: L.mark.width * scale },
    word: { left: left + L.word.x * scale, top: top + L.word.y * scale, fontSize: L.word.fontSize * scale, width: L.word.width * scale },
    scale,
  };
}
