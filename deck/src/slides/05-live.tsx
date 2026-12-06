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

[demo] 1. Research. Our teammate's run: his GitHub link and one goal, a chat with a product manager at Shopify. Click Find who can say yes. The research loader ticks off its steps and the targets' faces turn up. Answer one: three Shopify product people who can say yes, each with a source. (Never comment on a target's job history.)
2. The orbit screen. On the left, Your paths, still empty: "Tap people you know below." On the right, one list, Tap anyone you know: everyone found around the targets; the chips filter it to one target. Click any row's source: the page opens at the exact sentence. Come back.
3. Honesty. Open Sources checked: 58 pages read, 7 links verified, 1 rejected. Click rejected: a podcast misspelled one target's name, so the link was thrown out. We don't guess. (If the list ends with names marked "Not verified", point at them: seen on a page, never drawn or counted until checked.)
4. Answer two: he recognised a friend on the product side. Tap his row, Know a bit (press 2, to match the recording). Watch Your paths draw You → friend → target. Then Find my path. His taps make the paths.
5. Answer three: the path runs through his friend to a product manager, with a receipt: a post from the target's team names the friend. Open Things to talk about, then the ask. He sends it himself.
6. Create the Path Card and hold up the second phone: the friend opened it, chose Intro, and recorded this. Play the vouch (about 8 s).
7. (Optional, if time allows) Open /people: his goals, leads and network in one place, with this run under Goals, its best path and its Path Card. Back to the deck by 2:55.
If it breaks: reload the saved run; if the host is down, use the example replay (?mock=1) and say the names are illustrative.

[→ next] You just heard a real vouch. Here's what travels with it: a friend vouches, and the brand comes to her.`,
  Slide,
};
export default def;
