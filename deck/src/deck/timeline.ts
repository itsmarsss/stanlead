import { useEffect, useRef, type RefObject } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { SplitText } from "gsap/SplitText";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { MorphSVGPlugin } from "gsap/MorphSVGPlugin";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { Flip } from "gsap/Flip";
import { CustomEase } from "gsap/CustomEase";
import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";

gsap.registerPlugin(useGSAP, SplitText, DrawSVGPlugin, MorphSVGPlugin, MotionPathPlugin, Flip, CustomEase, ScrambleTextPlugin);

// The deck's only eases (see deck/DESIGN.md). Nothing bounces or overshoots.
//   "out"    quint-out: everything entering or leaving
//   "inout"  quart-in-out: things already on screen that move or morph (Flip, camera, layout)
//   "drawer" iOS sheet: panels and UI surfaces sliding in
//   "wipe"   clip-path wipes and image reveals
// Hero reveals may also use the built-in "expo.out".
CustomEase.create("out", "0.23,1,0.32,1");
CustomEase.create("inout", "0.77,0,0.175,1");
CustomEase.create("drawer", "0.32,0.72,0,1");
CustomEase.create("wipe", "0.76,0,0.24,1");
gsap.defaults({ ease: "out", duration: 0.9 });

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

// The playhead tween currently driving each timeline. A new step always kills it first: two
// tweenTo()s at once fight over the playhead and the build stutters or lands in between.
const driving = new WeakMap<gsap.core.Timeline, gsap.core.Tween>();

const labelAt = (t: gsap.core.Timeline, step: number) => t.labels[`s${step}`] ?? (step < 0 ? 0 : t.duration());

function go(t: gsap.core.Timeline, step: number, from: number) {
  driving.get(t)?.kill();
  const at = labelAt(t, step);
  // Jump straight there, with callbacks on: number tickers write their text in onUpdate, and
  // pause(at) would seek with events suppressed and leave them showing 0.
  if (reducedMotion()) { t.pause(); t.seek(at, false); return; }
  const span = Math.abs(at - t.time());
  let tw: gsap.core.Tween;
  if (from >= 0 && step < from) {
    // Back: a quick rewind.
    tw = t.tweenTo(at, { duration: Math.min(0.45, span), ease: "power2.inOut" });
  } else if (from < 0 && step > 0) {
    // Arriving partway in (reload, a jump, or ← onto a slide's last step): catch up in under a
    // second instead of replaying every build at full length.
    tw = t.tweenTo(at, { duration: Math.min(0.9, span), ease: "power2.out" });
  } else if (from >= 0) {
    // One step forward: take the step's own length, so a click during the previous build
    // finishes it and starts this one without stacking up the leftovers.
    const natural = at - labelAt(t, step - 1);
    tw = t.tweenTo(at, { duration: Math.max(0.25, Math.min(span, natural)), ease: "none" });
  } else {
    tw = t.tweenTo(at, { ease: "none" });   // the entrance, as authored
  }
  driving.set(t, tw);
}
