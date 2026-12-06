import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { slides } from "../slides";
import { SceneCanvas } from "../three/SceneCanvas";
import { Stage } from "./Stage";
import { useDeck } from "./useDeck";
import { useTightPunctuation } from "./typo";

// The audience window. Motion owns slide enter/exit; GSAP owns the builds inside a slide
// (deck/timeline.ts). Never animate one element with both.
export function Deck() {
  const { pos, next, blank } = useDeck(slides);
  const def = slides[pos.slide];
  const { Slide } = def;
  const root = useRef<HTMLDivElement>(null);
  useTightPunctuation(root);
  // Read-only hook for scripts/qa.mjs: the deck's shape and where it is.
  useEffect(() => {
    (window as any).__deck = { pos, slides: slides.map(s => ({ id: s.id, title: s.title, steps: s.steps, dark: !!s.dark, backup: !!s.backup })) };
  }, [pos]);
  return (
    <Stage background={def.dark ? "var(--night)" : "var(--canvas)"} under={<SceneCanvas slide={def} step={pos.step} />}>
      <div ref={root} onClick={next} style={{ position: "absolute", inset: 0, cursor: "none" }}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div key={def.id} className={`slide${def.dark ? " dark" : ""}`} style={{ padding: 0 }}
            initial={{ opacity: 0, filter: "blur(8px)", scale: 1.015 }}
            animate={{ opacity: 1, filter: "blur(0px)", scale: 1 }}
            exit={{ opacity: 0, filter: "blur(8px)", scale: 0.985 }}
            transition={{ duration: 0.6, ease: [0.23, 1, 0.32, 1] }}>
            <Slide step={pos.step} />
          </motion.div>
        </AnimatePresence>
        <Chrome at={pos.slide} dark={!!def.dark} />
        <div className="grain" aria-hidden />
        <Progress at={pos.slide} n={MAIN} dark={!!def.dark} />
        {blank && <div style={{ position: "absolute", inset: 0, background: "var(--night)" }} />}
      </div>
    </Stage>
  );
}

// Main slides (the backup ones after the close don't count toward "03 / 12" or the bar).
const MAIN = slides.filter(s => !s.backup).length;

// Persistent chrome, the same on every slide and never animated: slide number and section
// top-left, the wordmark top-right. Slides don't draw their own kicker or wordmark.
function Chrome({ at, dark }: { at: number; dark: boolean }) {
  const def = slides[at];
  const num = def.backup ? "Backup" : `${String(at + 1).padStart(2, "0")} / ${String(MAIN).padStart(2, "0")}`;
  return (
    <div className={`chrome${dark ? " dark" : ""}`} aria-hidden>
      <span><b>{num}</b>{def.section ?? def.title}</span>
      <span>StanLead</span>
    </div>
  );
}

function Progress({ at, n, dark }: { at: number; n: number; dark: boolean }) {
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 6, background: dark ? "rgb(255 255 255 / .08)" : "var(--mist)" }}>
      <motion.div animate={{ width: `${(Math.min(at + 1, n) / n) * 100}%` }} transition={{ duration: 0.6, ease: [0.23, 1, 0.32, 1] }}
        style={{ height: "100%", background: "var(--purple)" }} />
    </div>
  );
}
