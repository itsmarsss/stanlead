"use client";
// The talk scene (D34): one question at a time, set large in a centred column on a paper
// backdrop with halftone texture. The step's word sits low behind it in hopping dots and moves
// sideways from step to step. The answer (a text field, quick replies) sits under the question;
// earlier answers stay above it as reply bubbles. No avatar and no bubble around the question.
// Used full-page on the input screen and as an overlay (with an iris wipe) for the questions
// asked later: do you know them, anyone at the org, the vouch.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { bubblePath, DotWord, glyphs } from "./dotword";
import { gsap, reducedMotion } from "../motion";


export function TalkScene({ speaker = "Bridge", shout, shoutX = 0.5, line, stepKey, dir = 1, lineId, transcript, children, footer, aside, top, overlay, label, portrait, onTyped }: {
  speaker?: string; shout: string; shoutX?: number; line: string; stepKey: string; dir?: 1 | -1; lineId: string;
  transcript?: ReactNode; children?: ReactNode; footer?: ReactNode; aside?: ReactNode; top?: ReactNode; portrait?: ReactNode;
  overlay?: boolean; label?: string; onTyped?: (done: boolean) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const dots = useRef<DotWord | null>(null);
  const narrow = useNarrow();

  // The shout word: one DotWord for the scene's life, so words hop from one to the next.
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const dw = new DotWord(cv);
    // Ink at low strength (the palette's --ink, so it follows the theme).
    const ink = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
    if (ink) dw.color = `color-mix(in srgb, ${ink} 13%, transparent)`;
    dw.still = reducedMotion();
    dots.current = dw;
    const fam = getComputedStyle(document.documentElement).getPropertyValue("--font-shout").trim();
    if (fam) dw.font = fam;
    const ro = new ResizeObserver(() => dw.resize());
    ro.observe(cv);
    let raf = 0, last = performance.now();
    const tick = (t: number) => { dw.render(Math.min(0.05, (t - last) / 1000)); last = t; raf = requestAnimationFrame(tick); };
    if (!dw.still) raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); dots.current = null; };
  }, []);

  useEffect(() => {
    const dw = dots.current;
    if (!dw) return;
    // Low on the page, out from under the question; each step moves it sideways.
    const place = narrow ? { y: 0.88, maxH: 0.14, maxW: 0.96 } : { y: 0.87, maxH: 0.24, maxW: 0.56, x: shoutX };
    // Wait for the display font, or the first word samples the fallback.
    void (document.fonts?.ready ?? Promise.resolve()).then(() => dots.current?.set(shout, place));
  }, [shout, shoutX, narrow]);

  // Overlays open with an iris wipe from the centre.
  useLayoutEffect(() => {
    if (!overlay || !root.current || reducedMotion()) return;
    gsap.fromTo(root.current, { clipPath: "circle(0% at 50% 55%)" }, { clipPath: "circle(150% at 50% 55%)", duration: 0.45, ease: "power2.inOut", clearProps: "clipPath" });
  }, [overlay]);

  return (
    <div ref={root} className={`talk ${overlay ? "talk-overlay" : ""}`} role={overlay ? "dialog" : undefined} aria-modal={overlay || undefined}
      aria-label={overlay ? label : undefined}>
      <canvas ref={canvas} className="talk-shout" aria-hidden />
      <div aria-hidden className="talk-ht" />
      {top}
      <div className="talk-stage">
        <div className="talk-main">
          {transcript}
          <span aria-hidden className="talk-frame">{shout.replace(/[!?]+$/, "")}<i /></span>
          <div className="flex items-start gap-4">
            <Question line={line} stepKey={stepKey} dir={dir} lineId={lineId} onTyped={onTyped} />
            {portrait}
          </div>
          {children}
          {footer}
          {aside}
        </div>
      </div>
    </div>
  );
}

// The question, set large on the page (no avatar, no bubble). Letters pop in 30 ms apart.
function Question({ line, stepKey, dir, lineId, onTyped }: { line: string; stepKey: string; dir: 1 | -1; lineId: string; onTyped?: (done: boolean) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState(false);
  const { words, total } = glyphs(line);
  const cb = useRef(onTyped);
  cb.current = onTyped;
  useLayoutEffect(() => {
    const instant = reducedMotion();
    setDone(instant);
    cb.current?.(instant);
    if (instant || !el.current) return;
    gsap.fromTo(el.current, { opacity: 0, y: 18 * dir }, { opacity: 1, y: 0, duration: 0.45, ease: "power3.out", clearProps: "opacity,transform" });
    const t = setTimeout(() => { setDone(true); cb.current?.(true); }, total * 1000);
    return () => clearTimeout(t);
  }, [stepKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={el} className={`talk-q min-w-0 flex-1 ${done ? "typed" : ""}`} onClick={() => { if (!done) { setDone(true); cb.current?.(true); } }}>
      <p id={lineId} className="talk-text" key={stepKey}>
        <span aria-hidden>
          {words.map((w, i) => w[0].ch === " "
            ? <span key={i}> </span>
            : <span key={i} className="w">{w.map((g, j) => (
                <span key={j} className={`ch ${g.b ? "b" : ""}`} style={{ animationDelay: `${g.at.toFixed(3)}s` }}>{g.ch}</span>
              ))}</span>)}
        </span>
        <span className="sr-only">{line.replace(/\*\*/g, "")}</span>
      </p>
      <span className="sr-only" aria-live="polite">{line.replace(/\*\*/g, "")}</span>
    </div>
  );
}

export function Bubble({ speaker, line, stepKey, dir = 1, lineId, tail = "left", onTyped }: {
  speaker: string; line: string; stepKey: string; dir?: 1 | -1; lineId: string; tail?: "left" | "up"; onTyped?: (done: boolean) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const fill = useRef<SVGPathElement>(null);
  const shadow = useRef<SVGPathElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [done, setDone] = useState(false);
  const { words, total } = glyphs(line);
  const cb = useRef(onTyped);
  cb.current = onTyped;

  // Re-shape the outline to the bubble's size, and boil it: three seeded outlines, 0.13 s apart.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    let paths: string[] = [];
    const seed = [...speaker].reduce((s, c) => s * 31 + c.charCodeAt(0), 7);
    const shape = () => {
      const w = el.offsetWidth, h = el.offsetHeight;
      svg.current?.setAttribute("width", String(w));
      svg.current?.setAttribute("height", String(h));
      paths = [0, 1, 2].map(k => bubblePath(w, h, seed + k * 101, tail));
      fill.current?.setAttribute("d", paths[0]);
      shadow.current?.setAttribute("d", paths[0]);
    };
    shape();
    const ro = new ResizeObserver(shape);
    ro.observe(el);
    let k = 0;
    const id = reducedMotion() ? 0 : window.setInterval(() => {
      k = (k + 1) % 3;
      fill.current?.setAttribute("d", paths[k]);
      shadow.current?.setAttribute("d", paths[k]);
    }, 130);
    return () => { ro.disconnect(); clearInterval(id); };
  }, [speaker, tail]);

  // Every step (forwards or back) pops the bubble in again and types the line.
  useLayoutEffect(() => {
    const instant = reducedMotion();
    setDone(instant);
    cb.current?.(instant);
    if (instant || !wrap.current) return;
    gsap.fromTo(wrap.current, { opacity: 0, scale: 0.5, rotate: 5 * dir, y: 12 * dir, transformOrigin: tail === "left" ? "0% 70%" : "15% 0%" },
      { opacity: 1, scale: 1, rotate: 0, y: 0, duration: 0.42, ease: "power3.out", clearProps: "opacity,transform" });
    const t = setTimeout(() => { setDone(true); cb.current?.(true); }, total * 1000);
    return () => clearTimeout(t);
  }, [stepKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = () => { if (!done) { setDone(true); cb.current?.(true); } };

  return (
    <div ref={wrap} className={`talk-bubble ${done ? "typed" : ""}`} onClick={finish} data-tail={tail}>
      <svg ref={svg} className="talk-bubble-svg" aria-hidden>
        <path ref={shadow} className="shadow" />
        <path ref={fill} className="fill" />
      </svg>
      <span className="talk-name">{speaker}</span>
      <p id={lineId} className="talk-text" key={stepKey}>
        <span aria-hidden>
          {words.map((w, i) => w[0].ch === " "
            ? <span key={i}> </span>
            : <span key={i} className="w">{w.map((g, j) => (
                <span key={j} className={`ch ${g.b ? "b" : ""}`} style={{ animationDelay: `${g.at.toFixed(3)}s` }}>{g.ch}</span>
              ))}</span>)}
        </span>
        <span className="sr-only">{line.replace(/\*\*/g, "")}</span>
      </p>
      <span aria-hidden className="talk-next">▼</span>
      {/* Screen readers hear each new line once. */}
      <span className="sr-only" aria-live="polite">{line.replace(/\*\*/g, "")}</span>
    </div>
  );
}

function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return narrow;
}
