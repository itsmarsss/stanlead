import { useRef, type CSSProperties } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { useStepTimeline } from "../deck/timeline";
import { lineRise, rise, ticker } from "../deck/motion";
import { live } from "../content/numbers";

// Proof: the live numbers alone (content/numbers.ts; no example names here). One square per link
// the AI proposed across four live runs, in one row: rejected first, then verified.
// s0 the headline, the row and the counts build together · s1 the rejects recede and the 9
// verified squares move as one line into a row of their own at x 144 (same y path for all, so
// no square is ever at a different height mid-flight).

const N = live.rejected + live.verified;
const SQ = 34, STEP = 43;                                    // 38 squares across 144..1769
const BAR = { left: 144, top: 344 };
const BIG = 72, BIG_STEP = 88;                               // s1 row
const ROW_TOP = 432;

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    const sqs = Array.from(root.current!.querySelectorAll<HTMLElement>(".p-sq"));
    const rej = sqs.slice(0, live.rejected), ver = sqs.slice(live.rejected);

    // s0: headline, row and counts together.
    lineRise(tl, ".p-h", 0);
    rise(tl, ".p-cap", 0, { duration: 0.9 });
    tl.from(sqs, { opacity: 0, y: 12, duration: 0.5, ease: "power3.out", stagger: 0.012 }, 0.1);
    rise(tl, ".p-count", 0.3, { duration: 0.8 });
    ticker(tl, ".p-n-rej", live.rejected, 0.3, { duration: 1.2 });
    ticker(tl, ".p-n-ver", live.verified, 0.3, { duration: 1.2 });
    tl.addLabel("s0");

    // s1: the rejects recede; the verified move as one line into their own row.
    tl.to(rej, { opacity: 0.12, duration: 0.6, ease: "inout" }, "s0")
      .to(".p-count", { opacity: 0, duration: 0.4, ease: "power2.in" }, "s0");
    ver.forEach((el, k) => {
      const from = (live.rejected + k) * STEP;
      tl.to(el, { x: k * BIG_STEP - from, y: ROW_TOP - BAR.top, scale: BIG / SQ, duration: 1.1, ease: "inout" }, "s0");
    });
    rise(tl, ".p-guard, .p-seen", "s0+=0.5", { duration: 0.8 });
    tl.addLabel("s1");
  });

  const cap: CSSProperties = { fontSize: 24, fontWeight: 500, lineHeight: 1.35, color: "rgb(255 255 255 / .55)" };
  const num: CSSProperties = { fontSize: 120, fontWeight: 700, letterSpacing: "-.04em", lineHeight: 1, color: "#fff", fontVariantNumeric: "tabular-nums" };
  const lab: CSSProperties = { fontSize: 32, fontWeight: 500, color: "rgb(255 255 255 / .55)", marginLeft: 16 };
  return (
    <div ref={root} className="slide dark" style={{ padding: 0 }}>
      <h2 className="p-h" style={{ position: "absolute", left: 144, top: 150, fontSize: 104, fontWeight: 700, letterSpacing: "-.035em",
        lineHeight: 0.98, color: "#fff" }}>
        Only <span style={{ color: "var(--purple-soft)" }}>verified</span> links are drawn.
      </h2>

      <div className="p-cap" style={{ ...cap, position: "absolute", left: 144, top: 284 }}>
        Four live runs, Dec 6 · {live.pagesRead} pages read
      </div>

      <div style={{ position: "absolute", left: BAR.left, top: BAR.top }}>
        {Array.from({ length: N }, (_, i) => (
          <div key={i} className="p-sq" style={{ position: "absolute", left: i * STEP, top: 0, width: SQ, height: SQ, borderRadius: 7,
            transformOrigin: "0 0", background: i >= live.rejected ? "var(--purple)" : "rgb(255 80 80 / .45)" }} />
        ))}
      </div>

      <div className="p-count" style={{ position: "absolute", left: BAR.left, top: 420, display: "flex", alignItems: "baseline" }}>
        <span className="p-n-rej" style={num}>{live.rejected}</span><span style={lab}>rejected</span>
      </div>
      <div className="p-count" style={{ position: "absolute", left: BAR.left + live.rejected * STEP, top: 420, display: "flex", alignItems: "baseline" }}>
        <span className="p-n-ver" style={num}>{live.verified}</span><span style={lab}>verified</span>
      </div>

      <div className="p-guard" style={{ position: "absolute", left: 144, top: 568, width: 1300, fontSize: 56, fontWeight: 700, letterSpacing: "-.025em",
        lineHeight: 1.1, color: "#fff" }}>
        A rejected link is never drawn as a connection.
      </div>
      <div className="p-seen" style={{ position: "absolute", left: 144, top: 652, width: 1300, fontSize: 32, fontWeight: 500, color: "rgb(255 255 255 / .6)" }}>
        Names we couldn't check are listed as unverified, never drawn.
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "proof",
  title: "Proof",
  section: "Proof",
  steps: 2,
  dark: true,
  notes: [
    `[s0] Across four live runs on real pages on Dec 6, one per goal, the AI read ${live.pagesRead} pages and proposed ${live.rejected + live.verified} links. Each square is one of them. The gate rejected ${live.rejected}. ${live.verified} were verified.`,
    `[s1] Only those ${live.verified} verified links get drawn. A rejected link is never drawn as a connection: she sees the count and the list with reasons, so she can trust every line that is drawn. And names we saw on a page but couldn't check are listed last as unverified, never drawn or counted; tapping one runs the check first.`,
    "[→ next] Enough slides. A real run.",
  ].join("\n\n"),
  Slide,
};
export default def;
