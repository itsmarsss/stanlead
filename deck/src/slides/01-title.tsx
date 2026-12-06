import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, useStepTimeline } from "../deck/timeline";
import { decode, lineRise, rise } from "../deck/motion";
import { Mark, drawMark, lockupAt, wordmarkStyle, MARK_RATIO } from "../ui/Mark";

// Title. s0: the open-door mark draws in (tile, disc, then the door opens) while "StanLead" decodes under it.
// s1 (the signature): mark and wordmark move together into the side-by-side lockup (ui/Mark.tsx
// LOCKUP, shared with the close). Both start at once and differ only in duration, the mark
// arriving first, so they never cross. Tagline and meta settle in beneath.

const WORD = "StanLead";
const LOCK = lockupAt(960, 372);                                  // s1: the lockup, centred
const HERO = { mark: { width: 300, top: 196 }, word: { fontSize: 220, top: 596 } };  // s0: stacked, centred

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    const mark = root.current!.querySelector<HTMLElement>(".t-mark")!;
    const word = root.current!.querySelector<HTMLElement>(".t-word")!;

    // Both elements are laid out at their big s0 size and shrink into the lockup at s1. Scaling
    // down keeps them crisp; scaling a small mark up rasterised it small and left a seam in the
    // tile's edge. The word box is a fixed width (fonts are in before render) and centre-aligned,
    // so the decode's changing glyph widths stay centred.
    word.textContent = WORD;
    const w = word.scrollWidth;
    word.textContent = "";
    gsap.set(word, { width: w, left: 960 - w / 2 });
    const ms = LOCK.mark.width / HERO.mark.width, ws = LOCK.word.fontSize / HERO.word.fontSize;
    gsap.set([mark, word], { transformOrigin: "0 0", x: 0, y: 0, scale: 1 });

    drawMark(tl, mark, 0.2);
    rise(tl, word, 0.35, { duration: 0.9 });
    decode(tl, word, WORD, 0.35);
    tl.addLabel("s0");

    // The lockup: everything starts at s0 and only durations differ. The mark lands first; the
    // word slides right faster than it rises, so it clears the mark's corner and never crosses it.
    tl.to(mark, { x: LOCK.mark.left - (960 - HERO.mark.width / 2), y: LOCK.mark.top - HERO.mark.top, scale: ms, duration: 0.7, ease: "inout" }, "s0");
    tl.to(word, { x: LOCK.word.left - (960 - w / 2), duration: 0.8, ease: "inout" }, "s0");
    tl.to(word, { y: LOCK.word.top - HERO.word.top, scale: ws, duration: 1.1, ease: "inout" }, "s0");
    tl.set(".t-tag", { autoAlpha: 0 }, 0).set(".t-tag", { autoAlpha: 1 }, "s0+=0.5");   // hidden, not just masked, at s0
    lineRise(tl, ".t-tag", "s0+=0.5", { duration: 1.0 });
    rise(tl, ".t-meta", "s0+=0.5", { duration: 0.8 });
    tl.addLabel("s1");
  });

  return (
    <div ref={root} className="slide" style={{ padding: 0 }}>
      <div className="t-mark" style={{ position: "absolute", left: 960 - HERO.mark.width / 2, top: HERO.mark.top,
        width: HERO.mark.width, height: HERO.mark.width * MARK_RATIO }}>
        <Mark width={HERO.mark.width} />
      </div>
      <div className="t-word" aria-label={WORD} style={{ position: "absolute", top: HERO.word.top,
        textAlign: "center", ...wordmarkStyle(HERO.word.fontSize) }} />

      <div style={{ position: "absolute", left: 144, right: 144, top: 604, textAlign: "center" }}>
        <p className="t-tag" style={{ fontSize: 60, fontWeight: 700, letterSpacing: "-.025em", lineHeight: 1.15, color: "var(--navy)" }}>
          Your first brand deal, through <span style={{ color: "var(--purple)" }}>someone you already know.</span>
        </p>
        <div className="t-meta" style={{ marginTop: 48, fontSize: 30, fontWeight: 500, color: "var(--muted)" }}>
          HackAI 3.0 · Toronto · Built on Stan
        </div>
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "title", title: "Title", section: "Intro", steps: 2, Slide,
  notes: `[s0] Your first brand deal is one friend away. You just don't know which one. This is StanLead.

[s1] StanLead finds that friend. A creator pastes her Stan Store link and a goal. AI researches who at the brand can say yes, ranks the paths through people she already knows, and writes the ask in her voice, and code referees every public link it shows. We built it at HackAI 3.0, here in Toronto, on Stan.

[→ next] So why doesn't she just message the brand? Because she can't reach the person who can say yes.`,
};
export default def;
