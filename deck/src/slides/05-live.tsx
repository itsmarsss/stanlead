import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, useGSAP, useStepTimeline, reducedMotion } from "../deck/timeline";
import { rise } from "../deck/motion";
import "./live/live.css";

// The hackathon brief's three parts, as one goal's three answers.
const PARTS = [
  { h: "Pick who you want to reach", p: "3 named people who can say yes" },
  { h: "See who can introduce you", p: "the people around them, each with a source, and your taps" },
  { h: "Get things to talk about", p: "sourced talking points and the ask, in her voice" },
];

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    // s0: "Live" sharpens out of blur; dot and caption arrive with it (same start, longer word).
    tl.from(".lv-word", { opacity: 0, filter: "blur(8px)", duration: 1.3, ease: "expo.out", clearProps: "filter" }, 0)
      .from(".lv-dot", { opacity: 0, duration: 0.9, ease: "out" }, 0);
    rise(tl, ".lv-cap", 0, { duration: 0.9 });
    tl.addLabel("s0");

    // s1: the three answers. Rules draw from the left as the rows rise, all starting together.
    rise(tl, ".lv-list h3", "s0", { duration: 0.7 });
    tl.from(".lv-rule", { scaleX: 0, duration: 1.0, ease: "inout", stagger: 0.06 }, "s0");
    rise(tl, ".lv-row .lv-n, .lv-row .lv-t", "s0", { duration: 0.8, stagger: 0.06 });
    tl.addLabel("s1");
  });

  // Signature: a slow 6 s push on the hero, one-shot (not a loop), outside the step timeline.
  useGSAP(() => {
    if (reducedMotion()) return;
    gsap.fromTo(".lv-push", { scale: 1 }, { scale: 1.04, duration: 6, ease: "inout" });
  }, { scope: root });

  return (
    <div ref={root} className="lv">
      <div className="lv-bloom" />

      <div className="lv-push">
        <div className="lv-mark">
          <div className="lv-word">Live</div>
          <div className="lv-dot" />
        </div>
        <p className="lv-cap">Real web. Real pages. <em>Every link has a source.</em></p>
      </div>

      <div className="lv-list">
        <h3>One goal. Three answers.</h3>
        {PARTS.map((w, i) => (
          <div key={i} className="lv-row">
            <div className="lv-rule" />
            <div className="lv-n">{String(i + 1).padStart(2, "0")}</div>
            <div className="lv-t">
              <h4>{w.h}</h4>
              <p>{w.p}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "live", title: "Live demo", section: "Live", steps: 2, dark: true,
  notes: "Step 0: \"This is StanLead, running live: real web, real pages, and every link has a source.\" Switch to the laptop now; this slide can sit. " +
    "Step 1 (optional, while it loads): \"One goal, three answers, the brief's three parts: who to reach, who can introduce you, and what to talk about.\" " +
    "If anything breaks: live, then the saved real run (?demo=demo), then the example replay (?mock=1, say the names are illustrative).",
  Slide,
};
export default def;
