"use client";
// Motion helpers (06 § Visual design → Motion). GSAP for entrances, count-ups and the progress
// bar; every helper checks prefers-reduced-motion and then leaves elements in their final state.
// Only opacity and transforms are animated, so nothing shifts layout.
import { useEffect, useRef, useState, type RefObject } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

export { gsap, useGSAP };

export const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const EASE = "power3.out";   // entrances ease out; exits use power2.in

// Fades and lifts a container in when it mounts (screen transitions).
export function useEnter<T extends HTMLElement>(ref: RefObject<T | null>, opts: { y?: number; duration?: number } = {}) {
  useGSAP(() => {
    if (!ref.current || reducedMotion()) return;
    gsap.fromTo(ref.current, { opacity: 0, y: opts.y ?? 8 }, { opacity: 1, y: 0, duration: opts.duration ?? 0.35, ease: EASE, clearProps: "transform,opacity" });
  }, { scope: ref });
}

// Staggers in every element matching `selector` inside `scope` that hasn't entered yet. Runs
// whenever `deps` change, so people streaming in animate as they arrive and old ones stay put.
export function useStaggerIn<T extends HTMLElement>(scope: RefObject<T | null>, selector: string, deps: unknown[],
  from: gsap.TweenVars = { opacity: 0, y: 10, scale: 0.96 }) {
  useGSAP(() => {
    const root = scope.current;
    if (!root) return;
    const els = [...root.querySelectorAll<HTMLElement>(selector)].filter(el => !el.dataset.entered);
    if (!els.length) return;
    els.forEach(el => { el.dataset.entered = "1"; });
    if (reducedMotion()) return;
    gsap.from(els, { ...from, duration: 0.32, ease: EASE, stagger: 0.045, clearProps: "transform,opacity" });
  }, { scope, dependencies: deps });
}

// A number that counts up to `value` (honesty counter, tapped count). A new value arriving
// mid-tween starts from the number on screen, so it never jumps back. Visual only: put the
// result in an aria-hidden element and announce the final value separately.
export function useCountUp(value: number, duration = 0.6): number {
  const [shown, setShown] = useState(value);
  const current = useRef(value);
  useEffect(() => {
    const show = (n: number) => { current.current = n; setShown(n); };
    if (reducedMotion() || current.current === value) { show(value); return; }
    const o = { n: current.current };
    const tw = gsap.to(o, { n: value, duration, ease: "power2.out", onUpdate: () => show(Math.round(o.n)) });
    return () => { tw.kill(); };
  }, [value, duration]);
  return shown;
}

// Small press feedback on every .btn: a quick squeeze and release. One listener for the page.
export function usePressFeedback() {
  useEffect(() => {
    if (reducedMotion()) return;
    const down = (e: PointerEvent) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>(".btn:not(:disabled), [data-press]");
      if (!btn) return;
      gsap.to(btn, { scale: 0.96, duration: 0.12, ease: "power2.out" });
      const up = () => { gsap.to(btn, { scale: 1, duration: 0.3, ease: "back.out(3)", clearProps: "transform" }); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    };
    window.addEventListener("pointerdown", down);
    return () => window.removeEventListener("pointerdown", down);
  }, []);
}

// A subtle 3D tilt that follows the pointer (the example cards).
export function useTilt<T extends HTMLElement>(ref: RefObject<T | null>, max = 5) {
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || !window.matchMedia("(hover: hover)").matches) return;
    const rx = gsap.quickTo(el, "rotationX", { duration: 0.4, ease: "power3.out" });
    const ry = gsap.quickTo(el, "rotationY", { duration: 0.4, ease: "power3.out" });
    const lift = gsap.quickTo(el, "y", { duration: 0.3, ease: "power3.out" });
    gsap.set(el, { transformPerspective: 700 });
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ry(((e.clientX - r.left) / r.width - 0.5) * 2 * max);
      rx(-((e.clientY - r.top) / r.height - 0.5) * 2 * max);
      lift(-4);
    };
    const leave = () => { rx(0); ry(0); lift(0); };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); };
  }, [ref, max]);
}
