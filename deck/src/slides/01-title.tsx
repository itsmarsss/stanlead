import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { useStepTimeline, SplitText } from "../deck/timeline";
import { BridgeMarkScene } from "./title/BridgeMark";

// Title. s0: the 3D StanLead mark draws itself (you → friend → target), then "StanLead" rises in.
// s1: the mark and the wordmark settle into a side-by-side lockup; tagline and meta arrive.
// The mark's lockup pose lives in title/BridgeMark.tsx (POSE); WORD_S1 here must sit beside it.

const WORD_TOP0 = 614;                  // wordmark top on arrival (centred, under the mark)
const WORD_S1 = { left: 798, top: 236, scale: 0.82 }; // wordmark in the lockup, right of the mark (lockup centred)

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    const word = root.current!.querySelector<HTMLElement>(".t-word")!;
    const split = SplitText.create(word, { type: "chars", mask: "chars" });
    const tag = SplitText.create(".t-tag", { type: "words", mask: "words" });

    // Centred with xPercent rather than a measured width, so late font loading can't skew it.
    tl.set(word, { xPercent: -50, x: 0, y: WORD_TOP0, transformOrigin: "0% 50%" })
      .from(split.chars, { yPercent: 118, rotate: 8, duration: 0.85, ease: "expo.out", stagger: 0.05 }, 1.05)
      .addLabel("s0");

    tl.to(word, { xPercent: 0, x: WORD_S1.left - 960, y: WORD_S1.top, scale: WORD_S1.scale, duration: 0.95, ease: "power3.inOut" }, "s0+=0.1")
      .from(tag.words, { yPercent: 110, autoAlpha: 0, duration: 0.7, ease: "expo.out", stagger: 0.035 }, "s0+=0.75")
      .from(".t-rule", { scaleX: 0, duration: 0.8, ease: "power3.inOut" }, "s0+=0.95")
      .from(".t-meta > span", { y: 18, opacity: 0, duration: 0.5, stagger: 0.07 }, "s0+=1.05")
      .addLabel("s1");
  });

  return (
    <div ref={root} className="slide" style={{ padding: 0 }}>
      {/* soft lavender wash in the corners only, so it never sits over the 3D mark */}
      <div style={{ position: "absolute", inset: 0, pointerEvents: "none",
        background: "radial-gradient(70% 60% at 50% 40%, transparent 55%, rgb(235 237 255 / .7) 100%)" }} />

      <div className="t-word" style={{ position: "absolute", left: 960, top: 0, fontSize: 220, fontWeight: 800,
        letterSpacing: "-.045em", lineHeight: 1.3, color: "var(--navy)", whiteSpace: "nowrap", paddingRight: 8 }}>
        StanLead
      </div>

      <div style={{ position: "absolute", left: 0, right: 0, top: 590, textAlign: "center" }}>
        <p className="t-tag" style={{ fontSize: 60, fontWeight: 700, letterSpacing: "-.02em", lineHeight: 1.15, color: "var(--navy)" }}>
          Your first brand deal, through <span style={{ color: "var(--purple)" }}>someone you already know.</span>
        </p>
        <div className="t-rule" style={{ width: 120, height: 4, borderRadius: 4, background: "var(--grad)", margin: "56px auto 40px" }} />
        <div className="t-meta mono" style={{ fontSize: 28, fontWeight: 600, letterSpacing: ".12em", textTransform: "uppercase",
          color: "var(--muted)", display: "flex", justifyContent: "center", gap: 28 }}>
          <span>HackAI 3.0</span><span style={{ color: "var(--purple-soft)" }}>·</span>
          <span>Toronto</span><span style={{ color: "var(--purple-soft)" }}>·</span>
          <span style={{ color: "var(--purple)" }}>Built on Stan</span>
        </div>
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "title", title: "Title", steps: 2, Slide, Scene: BridgeMarkScene,
  notes: [
    "[s0] This is StanLead. The mark is the whole idea: you on the left, the person who can say yes on the right, and a friend at the top who connects you.",
    "[s1] StanLead gets a creator her first brand deal through someone she already knows. We built it for HackAI 3.0 here in Toronto, on top of Stan: it starts from her Stan Store and ends with a brand booking a call on it.",
  ].join("\n\n"),
};
export default def;
