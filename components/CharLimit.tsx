"use client";
// Character limits on text fields (D33): a counter that appears near the limit, extra
// characters blocked (a paste keeps what fits), and on a rejected insert the counter shakes,
// turns red and a polite live region says so. Reduced motion: red only, no shake.
import { useEffect, useRef, useState } from "react";
import { fitInsert, showCounter } from "@/lib/client/limit";
import { gsap, reducedMotion } from "./motion";

type Field = HTMLInputElement | HTMLTextAreaElement;

export function useCharLimit(max: number, value: string, setValue: (v: string) => void) {
  const [tick, setTick] = useState(0);
  const [hot, setHot] = useState(false);
  const reject = () => setTick(t => t + 1);
  // The field itself turns red for a moment on a rejected insert, as well as the counter.
  useEffect(() => {
    if (!tick) return;
    setHot(true);
    const t = setTimeout(() => setHot(false), 1400);
    return () => clearTimeout(t);
  }, [tick]);

  const onPaste = (e: React.ClipboardEvent<Field>) => {
    const el = e.currentTarget;
    const text = e.clipboardData.getData("text");
    const start = el.selectionStart ?? value.length, end = el.selectionEnd ?? value.length;
    const r = fitInsert(value, start, end, text, max);
    if (!r.rejected) return;                      // it fits: let the browser paste normally
    e.preventDefault();
    setValue(r.value);
    reject();
    requestAnimationFrame(() => el.setSelectionRange(r.caret, r.caret));
  };

  // Typing past the limit: the browser's maxLength drops it silently, so say so.
  const onBeforeInput = (e: React.FormEvent<Field>) => {
    const data = (e.nativeEvent as InputEvent).data;
    if (!data) return;
    const el = e.currentTarget;
    const r = fitInsert(el.value, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, data, max);
    if (!r.rejected) return;
    e.preventDefault();
    reject();
    if (r.value === el.value) return;              // nothing fit
    setValue(r.value);                             // a multi-character insert keeps what fits
    requestAnimationFrame(() => el.setSelectionRange(r.caret, r.caret));
  };

  const full = value.length >= max;
  return {
    inputProps: { maxLength: max, onPaste, onBeforeInput }, tick,
    counter: <CharCounter length={value.length} max={max} tick={tick} />,
    /** Classes for the field's area and text: red while an insert is refused, a red tint at the limit. */
    areaClass: hot ? "bg-red-50" : full ? "bg-red-50/50" : "",
    textClass: hot || full ? "text-red-700" : "",
  };
}

export function CharCounter({ length, max, tick }: { length: number; max: number; tick: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [red, setRed] = useState(false);
  useEffect(() => {
    if (!tick) return;
    setRed(true);
    const el = ref.current;
    if (el && !reducedMotion()) gsap.fromTo(el, { x: 0 }, { keyframes: { x: [-6, 6, -4, 4, -2, 0] }, duration: 0.35, ease: "power1.inOut" });
    const t = setTimeout(() => setRed(false), 1400);
    return () => clearTimeout(t);
  }, [tick]);

  const visible = red || showCounter(length, max);
  return (
    <>
      <span ref={ref} aria-hidden data-counter
        className={`inline-block shrink-0 whitespace-nowrap text-[13px] tabular-nums transition-colors duration-200 ${visible ? "" : "invisible"} ${red || length >= max ? "font-semibold text-red-600" : "text-muted"}`}>
        {length} / {max}
      </span>
      <span className="sr-only" aria-live="polite">{red ? `Limit reached: ${max} characters` : ""}</span>
    </>
  );
}

// The minimal input's counter: faint grey in the field's bottom-right corner from `within`
// characters short of the limit, red at the limit, and a shake on every keystroke the limit
// refuses (`tick`). Reduced motion: red only, no shake.
export const nearLimit = (length: number, max: number, within = 50) => length >= max - within;

export function MiniCounter({ length, max, tick }: { length: number; max: number; tick: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useRef(tick);                        // refusals from before it appeared don't shake
  useEffect(() => {
    const el = ref.current;
    if (tick === seen.current || !el) return;
    seen.current = tick;
    el.classList.remove("shake");
    void el.offsetWidth;                            // restart the animation on every refusal
    el.classList.add("shake");
  }, [tick]);
  if (!nearLimit(length, max)) return null;
  const full = length >= max;
  return (
    <>
      <span ref={ref} aria-hidden data-counter className={`mini-limit ${full ? "full" : ""}`}>{length} / {max}</span>
      <span className="sr-only" aria-live="polite">{full ? `Limit reached: ${max} characters` : ""}</span>
    </>
  );
}
