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

    // Both elements are laid out at their lockup boxes; s0 is a transform away from there.
    // The word box is a fixed width (fonts are in before render) and centre-aligned, so the
    // decode's changing glyph widths stay centred.
    word.textContent = WORD;
    const w = word.scrollWidth;
    word.textContent = "";
    gsap.set(word, { width: w });
    const ms = HERO.mark.width / LOCK.mark.width, ws = HERO.word.fontSize / LOCK.word.fontSize;
    gsap.set(mark, { transformOrigin: "0 0", scale: ms, x: 960 - HERO.mark.width / 2 - LOCK.mark.left, y: HERO.mark.top - LOCK.mark.top });
    gsap.set(word, { transformOrigin: "0 0", scale: ws, x: 960 - (w * ws) / 2 - LOCK.word.left, y: HERO.word.top - LOCK.word.top });

    drawMark(tl, mark, 0.2);
    rise(tl, word, 0.35, { duration: 0.9 });
    decode(tl, word, WORD, 0.35);
    tl.addLabel("s0");

    // The lockup: everything starts at s0 and only durations differ. The mark lands first; the
    // word slides right faster than it rises, so it clears the mark's corner and never crosses it.
    tl.to(mark, { x: 0, y: 0, scale: 1, duration: 0.7, ease: "inout" }, "s0");
    tl.to(word, { x: 0, duration: 0.8, ease: "inout" }, "s0");
    tl.to(word, { y: 0, scale: 1, duration: 1.1, ease: "inout" }, "s0");
    tl.set(".t-tag", { autoAlpha: 0 }, 0).set(".t-tag", { autoAlpha: 1 }, "s0+=0.5");   // hidden, not just masked, at s0
    lineRise(tl, ".t-tag", "s0+=0.5", { duration: 1.0 });
    rise(tl, ".t-meta", "s0+=0.5", { duration: 0.8 });
    tl.addLabel("s1");
  });

  return (
    <div ref={root} className="slide" style={{ padding: 0 }}>
      <div className="t-mark" style={{ position: "absolute", left: LOCK.mark.left, top: LOCK.mark.top,
        width: LOCK.mark.width, height: LOCK.mark.width * MARK_RATIO }}>
        <Mark width={LOCK.mark.width} />
      </div>
      <div className="t-word" aria-label={WORD} style={{ position: "absolute", left: LOCK.word.left, top: LOCK.word.top,
        textAlign: "center", ...wordmarkStyle(LOCK.word.fontSize) }} />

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
