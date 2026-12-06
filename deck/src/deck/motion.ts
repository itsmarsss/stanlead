// The deck's motion vocabulary (deck/DESIGN.md). Slides compose these instead of inventing their
// own tweens, so every reveal, wipe and number moves the same way. Each helper adds to a step
// timeline at `at` and returns it. Everything that enters together starts together (the
// "synchronised start" rule): vary duration, not delay.
import { gsap, SplitText } from "./timeline";

type TL = gsap.core.Timeline;
type Target = gsap.TweenTarget;

// Headlines: lines rise out of a mask. The workhorse for every headline and big statement.
export function lineRise(tl: TL, el: Element | string, at: gsap.Position = 0, opts: { duration?: number; stagger?: number } = {}) {
  const split = SplitText.create(el, { type: "lines", mask: "lines" });
  return tl.from(split.lines, { yPercent: 110, duration: opts.duration ?? 1.1, ease: "expo.out", stagger: opts.stagger ?? 0.08 }, at);
}

// Body copy, captions, UI surfaces: a soft rise out of blur.
export function rise(tl: TL, targets: Target, at: gsap.Position = 0, opts: { y?: number; duration?: number; stagger?: number } = {}) {
  return tl.from(targets, { opacity: 0, y: opts.y ?? 16, filter: "blur(8px)", duration: opts.duration ?? 0.8,
    ease: "out", stagger: opts.stagger ?? 0, clearProps: "filter" }, at);
}

// Product UI and images: the frame wipes open while its content settles from a slight zoom.
export function clipWipe(tl: TL, frame: Target, inner: Target | null, at: gsap.Position = 0,
  opts: { from?: "bottom" | "left" | "right" | "top"; duration?: number } = {}) {
  const start = { bottom: "inset(100% 0 0 0)", top: "inset(0 0 100% 0)", left: "inset(0 100% 0 0)", right: "inset(0 0 0 100%)" }[opts.from ?? "bottom"];
  const d = opts.duration ?? 1.2;
  tl.fromTo(frame, { clipPath: start }, { clipPath: "inset(0% 0% 0% 0%)", duration: d, ease: "wipe" }, at);
  if (inner) tl.from(inner, { scale: 1.12, duration: d, ease: "wipe" }, at);
  return tl;
}

// Numbers: count up in tabular numerals. `format` renders the running value.
export function ticker(tl: TL, el: Element | string, to: number, at: gsap.Position = 0,
  opts: { from?: number; duration?: number; format?: (v: number) => string } = {}) {
  const node = typeof el === "string" ? document.querySelector(el) : el;
  const fmt = opts.format ?? ((v: number) => Math.round(v).toLocaleString("en-US"));
  const o = { v: opts.from ?? 0 };
  if (node) node.textContent = fmt(o.v);
  return tl.to(o, { v: to, duration: opts.duration ?? 1.6, ease: "expo.out", onUpdate: () => { if (node) node.textContent = fmt(o.v); } }, at);
}

// Focus: everything but `keep` recedes, so one element owns the step.
export function focus(tl: TL, dim: Target, at: gsap.Position = 0, opts: { opacity?: number; blur?: number } = {}) {
  return tl.to(dim, { opacity: opts.opacity ?? 0.3, filter: `blur(${opts.blur ?? 2}px)`, duration: 0.6, ease: "inout" }, at);
}

// Camera: a slow push toward a point on the 1920x1080 frame (zoom-to-detail).
export function push(tl: TL, el: Target, at: gsap.Position = 0, opts: { scale?: number; origin?: string; duration?: number } = {}) {
  return tl.to(el, { scale: opts.scale ?? 1.04, transformOrigin: opts.origin ?? "50% 50%", duration: opts.duration ?? 1.4, ease: "inout" }, at);
}

// The one decode moment in the deck (the title wordmark). Don't use it elsewhere.
export function decode(tl: TL, el: Element | string, text: string, at: gsap.Position = 0) {
  return tl.to(el, { duration: 1.2, scrambleText: { text, chars: "A!B@C#D$E%F&G*H?J[K]L{M}N=O+P-QRSTUVWXYZ", revealDelay: 0.3, speed: 0.6 }, ease: "none" }, at);
}
