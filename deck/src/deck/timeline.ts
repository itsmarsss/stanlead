import { useEffect, useRef, type RefObject } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { SplitText } from "gsap/SplitText";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { MorphSVGPlugin } from "gsap/MorphSVGPlugin";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { Flip } from "gsap/Flip";
import { CustomEase } from "gsap/CustomEase";

gsap.registerPlugin(useGSAP, SplitText, DrawSVGPlugin, MorphSVGPlugin, MotionPathPlugin, Flip, CustomEase);
gsap.defaults({ ease: "power3.out", duration: 0.7 });

export { gsap, useGSAP, SplitText, Flip };

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// One paused GSAP timeline per slide, with a label per build step: `build` adds the entrance,
// then tl.addLabel("s0"), then step 1's tweens, tl.addLabel("s1"), and so on. A label marks the
// resting state of that step. Moving forward plays to the next label; moving back rewinds to
// the previous one (quickly), so builds are reversible and the presenter can step back freely.
export function useStepTimeline(scope: RefObject<HTMLElement | null>, step: number,
  build: (tl: gsap.core.Timeline) => void) {
  const tl = useRef<gsap.core.Timeline | null>(null);
  const shown = useRef(-1);

  useGSAP(() => {
    const t = gsap.timeline({ paused: true });
    build(t);
    tl.current = t;
    shown.current = -1;
    go(t, step, -1);
    shown.current = step;
    return () => { t.kill(); tl.current = null; };
  }, { scope });

  useEffect(() => {
    const t = tl.current;
    if (!t || shown.current === step) return;
    go(t, step, shown.current);
    shown.current = step;
  }, [step]);
}

function go(t: gsap.core.Timeline, step: number, from: number) {
  const label = `s${step}`;
  const at = t.labels[label] ?? t.duration();
  if (reducedMotion()) { t.pause(at); return; }
  if (from >= 0 && step < from) { t.tweenTo(at, { duration: Math.min(0.45, Math.abs(t.time() - at)), ease: "power2.inOut" }); return; }
  // Arriving several steps in at once (stepping back onto a slide): play it, but briskly.
  const span = at - t.time();
  const jumps = from < 0 ? step : step - from;
  if (jumps > 1 && span > 1.6) t.tweenTo(at, { duration: 1.6, ease: "power2.inOut" });
  else t.tweenTo(at);
}
