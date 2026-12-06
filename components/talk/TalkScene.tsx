"use client";
// The talk scene (D36): the whole screen becomes the guide's world, as in the user's own NPC
// talk mode. A paper-coloured backdrop with halftone texture, the shout word in hopping dots
// behind, the guide on the left, and a boiling hand-drawn speech bubble whose letters pop in
// 30 ms apart. The answer (a text field, quick replies) sits under the bubble; earlier answers
// stay above it as reply bubbles. Used full-page on the input screen and as an overlay (with an
// iris wipe) for the questions asked later: do you know them, anyone at the org, the vouch.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { bubblePath, DotWord, glyphs } from "./dotword";
import { Npc } from "./Npc";
import { gsap, reducedMotion } from "../motion";

const SHOUT_COLOR = "rgb(29 26 43 / .13)";

export function TalkScene({ speaker = "Bridge", shout, line, stepKey, dir = 1, lineId, transcript, children, footer, aside, top, overlay, label, portrait, onTyped }: {
  speaker?: string; shout: string; line: string; stepKey: string; dir?: 1 | -1; lineId: string;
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
    dw.color = SHOUT_COLOR;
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
    const place = narrow ? { y: 0.16, maxH: 0.2, maxW: 0.96 } : { y: 0.34, maxH: 0.42, maxW: 0.94 };
    // Wait for the display font, or the first word samples the fallback.
    void (document.fonts?.ready ?? Promise.resolve()).then(() => dots.current?.set(shout, place));
  }, [shout, narrow]);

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
        <div className="talk-guide">
          <NpcFor stepKey={stepKey} line={line} />
        </div>
        <div className="talk-main">
          {transcript}
          <div className="flex items-start gap-3">
            <Bubble speaker={speaker} line={line} stepKey={stepKey} dir={dir} lineId={lineId} tail={narrow ? "up" : "left"} onTyped={onTyped} />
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

// The guide talks while the line types out, and waves at each new question.
function NpcFor({ stepKey, line }: { stepKey: string; line: string }) {
  const [talking, setTalking] = useState(false);
  const [emote, setEmote] = useState(0);
  useEffect(() => {
    if (reducedMotion()) return;
    setEmote(e => e + 1);
    setTalking(true);
    const t = setTimeout(() => setTalking(false), glyphs(line).total * 1000);
    return () => clearTimeout(t);
  }, [stepKey, line]);
  return <Npc talking={talking} emote={emote} className="talk-npc" />;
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
