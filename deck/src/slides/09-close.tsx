import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { useStepTimeline, SplitText } from "../deck/timeline";
import { Galaxy } from "./close/Galaxy";

// Slide 9, the close. s0: the constellation (scene) and the line, revealed line by line.
// s1: what's next, small. s2: everything folds into the Bridge mark; end card.
function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    const head = SplitText.create(".close-h", { type: "lines", mask: "lines", linesClass: "close-line" });
    tl.from(".close-k", { opacity: 0, y: 16, duration: 0.5 }, 0.35)
      .from(head.lines, { yPercent: 110, duration: 0.9, stagger: 0.14, ease: "power4.out" }, 0.5)
      .from(".close-lead", { opacity: 0, y: 18, duration: 0.6 }, 1.1)
      .addLabel("s0");

    tl.from(".close-next-bar", { scaleX: 0, transformOrigin: "0 50%", duration: 0.6, ease: "power2.inOut" })
      .from(".close-next-k", { opacity: 0, x: -12, duration: 0.4 }, "<0.15")
      .from(".close-next-t", { opacity: 0, y: 18, duration: 0.6 }, "<0.1")
      .from(".close-never", { opacity: 0, y: 12, duration: 0.5 }, "<0.3")
      .addLabel("s1");

    const word = SplitText.create(".close-word", { type: "chars", mask: "chars" });
    tl.to(".close-left", { opacity: 0, y: -24, filter: "blur(10px)", duration: 0.55, ease: "power2.in" })
      .to(".close-next", { opacity: 0, y: 16, filter: "blur(8px)", duration: 0.5, ease: "power2.in" }, "<")
      .set(".close-end", { visibility: "visible" })
      .from(word.chars, { yPercent: 125, duration: 0.8, stagger: 0.05, ease: "power4.out" }, "+=0.45")
      .from(".close-thanks", { opacity: 0, y: 16, duration: 0.6 }, "<0.35")
      .from(".close-foot", { opacity: 0, duration: 0.6 }, "<0.2")
      .addLabel("s2");
  });

  return (
    <div ref={root} className="slide dark">
      <div className="close-left" style={{ position: "absolute", left: 144, top: 150, width: 940 }}>
        <div className="kicker close-k">One engine, any ask</div>
        <h2 className="h2 close-h" style={{ fontSize: 84, marginTop: 28, lineHeight: 1.06 }}>
          Any goal.<br />A source for every link.<br />Someone who actually knows you, <span className="hl">vouching.</span>
        </h2>
        <p className="lead close-lead" style={{ fontSize: 32, marginTop: 36, maxWidth: 860 }}>
          The same engine works for any ask: a brand deal, an agency, an investor, a podcast, a mentor.
        </p>
      </div>

      <div className="close-next" style={{ position: "absolute", left: 144, bottom: 104, width: 1000 }}>
        <div className="close-next-bar" style={{ width: 96, height: 4, borderRadius: 2, background: "var(--mint)", marginBottom: 22 }} />
        <div className="mono close-next-k" style={{ fontSize: 22, fontWeight: 600, letterSpacing: ".14em", color: "var(--mint)" }}>NEXT</div>
        <p className="close-next-t" style={{ fontSize: 34, lineHeight: 1.35, fontWeight: 500, color: "var(--purple-soft)", marginTop: 12 }}>
          With your permission: your collaborations, through the platforms' own creator APIs.
        </p>
        <p className="close-never" style={{ fontSize: 34, fontWeight: 700, color: "#fff", marginTop: 6 }}>Never a login agent.</p>
      </div>

      <div className="close-end" style={{ position: "absolute", inset: 0, visibility: "hidden", textAlign: "center" }}>
        <div className="close-word" style={{ position: "absolute", left: 0, right: 0, top: 548, fontSize: 148, fontWeight: 800,
          letterSpacing: "-.04em", lineHeight: 1.25 }}>Bridge</div>
        <div className="close-thanks" style={{ position: "absolute", left: 0, right: 0, top: 752, fontSize: 52, fontWeight: 600,
          color: "var(--purple-soft)" }}>Thank you</div>
        <div className="mono close-foot" style={{ position: "absolute", left: 0, right: 0, bottom: 60, fontSize: 22,
          letterSpacing: ".08em", color: "var(--muted)" }}>Built at HackAI 3.0 · Built on Stan</div>
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "close", title: "Close", steps: 3, dark: true, Slide, Scene: Galaxy,
  notes: [
    "Step 1: Pull back and it's not one orbit, it's any goal. Every link has a source, and the person vouching actually knows you. The same engine works for a brand deal, an agency, an investor, a podcast, a mentor.",
    "Step 2: Next: with your permission, we read your collaborations through the platforms' own creator APIs. Never a login agent, never acting as you.",
    "Step 3: That's Bridge. Thank you.",
  ].join("\n\n"),
};
export default def;
