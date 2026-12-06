import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, useStepTimeline } from "../deck/timeline";
import { decode, lineRise, rise } from "../deck/motion";
import { BridgeMarkScene } from "./title/BridgeMark";

// Title. s0: the 3D mark draws itself (you → friend → target) while "StanLead" decodes in under it.
// s1 (the signature): the mark and the wordmark move together from centred to a side-by-side
// lockup, 1.0 s power2.inOut; the tagline and meta settle in beneath.
// The mark's lockup pose lives in title/BridgeMark.tsx (POSE); WORD_S1 here must sit beside it.

const WORD = "StanLead";
const WORD_TOP0 = 614;                                  // wordmark top on arrival (centred, under the mark)
const WORD_S1 = { left: 798, top: 236, scale: 0.82 };  // in the lockup, right of the mark (lockup centred)

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    const word = root.current!.querySelector<HTMLElement>(".t-word")!;

    // A fixed-width, centre-aligned box (fonts load before render, so the measure is exact):
    // the decode's changing glyph widths stay centred, and the lockup move is a plain x.
    word.textContent = WORD;
    const w = word.offsetWidth, left0 = 960 - w / 2;
    word.textContent = "";
    gsap.set(word, { left: left0, width: w, transformOrigin: "0% 50%" });
    rise(tl, word, 0.45, { duration: 0.9 });
    decode(tl, word, WORD, 0.45);
    tl.addLabel("s0");

    // One move: the lockup. Everything else in the step starts together, just behind it.
    tl.to(word, { x: WORD_S1.left - left0, y: WORD_S1.top - WORD_TOP0, scale: WORD_S1.scale, duration: 0.95, ease: "power2.inOut" }, "s0+=0.15");
    tl.set(".t-tag", { autoAlpha: 0 }, 0).set(".t-tag", { autoAlpha: 1 }, "s0+=0.45");  // hidden, not just masked, at s0
    lineRise(tl, ".t-tag", "s0+=0.45", { duration: 1.0 });
    tl.from(".t-rule", { scaleX: 0, duration: 0.9, ease: "inout" }, "s0+=0.45");
    rise(tl, ".t-meta", "s0+=0.45", { duration: 0.8 });
    tl.addLabel("s1");
  });

  return (
    <div ref={root} className="slide" style={{ padding: 0 }}>
      <div className="t-word" aria-label={WORD} style={{ position: "absolute", left: 0, top: WORD_TOP0, textAlign: "center", fontSize: 220, fontWeight: 800,
        letterSpacing: "-.045em", lineHeight: 1.3, color: "var(--navy)", whiteSpace: "nowrap" }} />

      <div style={{ position: "absolute", left: 144, right: 144, top: 590, textAlign: "center" }}>
        <p className="t-tag" style={{ fontSize: 60, fontWeight: 700, letterSpacing: "-.025em", lineHeight: 1.15, color: "var(--navy)" }}>
          Your first brand deal, through <span style={{ color: "var(--purple)" }}>someone you already know.</span>
        </p>
        <div className="t-rule" style={{ width: 96, height: 3, background: "var(--purple)", margin: "56px auto 40px" }} />
        <div className="t-meta" style={{ fontSize: 28, fontWeight: 500, color: "var(--muted)" }}>
          HackAI 3.0 · Toronto · Built on Stan
        </div>
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "title", title: "Title", section: "StanLead", steps: 2, Slide, Scene: BridgeMarkScene,
  notes: [
    "[s0] This is StanLead. The mark is the whole idea: you on the left, the person who can say yes on the right, and a friend at the top who connects you.",
    "[s1] StanLead gets a creator her first brand deal through someone she already knows. We built it for HackAI 3.0 here in Toronto, on top of Stan: it starts from her Stan Store and ends with the brand opening her Stan page to book a call.",
  ].join("\n\n"),
};
export default def;
