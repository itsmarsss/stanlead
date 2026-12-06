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
    // s0: the title sharpens out of blur; the caption arrives with it (same start, longer title).
    tl.from(".lv-word", { opacity: 0, filter: "blur(8px)", duration: 1.3, ease: "expo.out", clearProps: "filter" }, 0);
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
        <h2 className="lv-word">A <em>real</em> run.</h2>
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
  id: "live", title: "A real run", section: "A real run", steps: 2, dark: true,
  notes: `[s0] Enough of the example. This is a real run from last night, replayed from its saved pages. Real web, real pages, and every public link has a source you can open.

[s1] One goal, three answers. They're the brief's three parts: who you want to reach, who can introduce you, and what to talk about. Let's see them on the real run. (Switch to Tab 1, the saved real run.)

[demo] 1. Our teammate's run: his GitHub link and one goal, a chat with a product manager at Shopify. (Click Find who can say yes; the loader runs.) Answer one: three people at Shopify who can say yes, each with a source. (Never comment on a target's job history.)
2. Here's everyone around them. (Click a row's source.) Every line opens the page at the sentence it came from.
3. (Open Sources checked, click rejected.) And here's one we threw out: a podcast misspelled his name. We don't guess.
4. Answer two: he spotted a friend on the product side. (Tap the row, press 2, Know a bit.) His path draws as he taps. (Find my path.)
5. Answer three: the path through his friend, with the receipt that links them, then things to talk about and the ask. He sends it himself.
6. (Create Path Card, hold up the second phone.) His friend opened it, chose Intro, and recorded this. (Play the vouch.)
7. (Optional) His goals, leads and network, all in one place. (Open /people.) Back to the deck by 2:55.
If it breaks: reload the saved run; if the host is down, use the example replay (?mock=1) and say they're example names.

[→ next] You just heard a real vouch. Here's what travels with it: a friend vouches, and the brand comes to her.`,
  Slide,
};
export default def;
