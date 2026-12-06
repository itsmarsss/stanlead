import { useRef, type CSSProperties } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, useStepTimeline } from "../deck/timeline";
import { lineRise, rise, ticker } from "../deck/motion";
import { live } from "../content/numbers";

// Proof: the live numbers alone (content/numbers.ts; no example names here). One square per link
// the AI proposed across four live runs. s0 the guarantee · s1 the squares arrive mixed and sort,
// rejects first · s2 the signature: the rejects fall back and the 9 proven links slide into a
// centred row while the count ticks up, over the guarantee line.

const N = live.rejected + live.verified;
const COLS = Math.ceil(N / 2), SQ = 56, STEP = 68;
const BAR = { left: 144, top: 384 };
const rand = (i: number) => { const s = Math.sin(i * 91.7 + 13.3) * 43758.5453; return s - Math.floor(s); };
const sorted = Array.from({ length: N }, (_, k) => k);                       // 0..28 rejected, then verified
const arrival = [...sorted].sort((a, b) => rand(a) - rand(b));
const slotOf = new Map(arrival.map((sq, slot) => [sq, slot]));
const at = (slot: number) => ({ x: Math.floor(slot / 2) * STEP, y: (slot % 2) * STEP });
const splitX = Math.floor(live.rejected / 2) * STEP;
// s2 row: the verified squares at 96 px, centred.
const BIG = 96, GAP = 24, ROW_W = live.verified * BIG + (live.verified - 1) * GAP;
const ROW = { left: (1920 - ROW_W) / 2, top: 592 };

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    const sqs = Array.from(root.current!.querySelectorAll<HTMLElement>(".p-sq")).sort((a, b) => +a.dataset.i! - +b.dataset.i!);
    sqs.forEach((el, i) => { const a = at(slotOf.get(i)!); gsap.set(el, { x: a.x, y: a.y }); });

    // s0: the guarantee.
    lineRise(tl, ".p-h", 0);
    tl.addLabel("s0");

    // s1: links arrive in the order the runs produced them, then sort: rejected first.
    rise(tl, ".p-cap", "s0", { duration: 0.8 });
    sqs.forEach((el, i) => tl.from(el, { opacity: 0, scale: 0.6, duration: 0.4, ease: "power3.out" }, `s0+=${slotOf.get(i)! * 0.012}`));
    sqs.forEach((el, i) => {
      const b = at(i);
      tl.to(el, { x: b.x, y: b.y, duration: 0.9, ease: "inout" }, "s0+=0.55");
    });
    tl.to(sqs.slice(0, live.rejected), { opacity: 0.4, duration: 0.6, ease: "inout" }, "s0+=0.9");
    rise(tl, ".p-lab", "s0+=1.0", { duration: 0.7 });
    ticker(tl, ".p-n-rej", live.rejected, "s0+=1.0", { duration: 0.8 });
    ticker(tl, ".p-n-ver", live.verified, "s0+=1.0", { duration: 0.8 });
    tl.addLabel("s1");

    // s2: the rejects recede; the 9 proven links slide into a centred row; the count ticks up.
    tl.to(sqs.slice(0, live.rejected), { opacity: 0.12, duration: 0.6, ease: "inout" }, "s1")
      .to(".p-lab", { opacity: 0, duration: 0.4, ease: "power2.in" }, "s1");
    sqs.slice(live.rejected).forEach((el, k) => {
      tl.to(el, { x: ROW.left - BAR.left + k * (BIG + GAP), y: ROW.top - BAR.top, scale: BIG / SQ, duration: 1.1, ease: "inout" }, `s1+=${k * 0.04}`);
    });
    rise(tl, ".p-big, .p-guard", "s1+=0.4", { duration: 0.9 });
    ticker(tl, ".p-n-big", live.verified, "s1+=0.4", { duration: 1.3 });
    tl.addLabel("s2");
  });

  const cap: CSSProperties = { fontSize: 24, fontWeight: 500, lineHeight: 1.35, color: "rgb(255 255 255 / .55)" };
  return (
    <div ref={root} className="slide dark" style={{ padding: 0 }}>
      <h2 className="p-h" style={{ position: "absolute", left: 144, top: 150, fontSize: 104, fontWeight: 700, letterSpacing: "-.035em",
        lineHeight: 0.98, color: "#fff" }}>
        Only proven links <span style={{ color: "var(--purple-soft)" }}>reach her.</span>
      </h2>

      <div className="p-cap" style={{ ...cap, position: "absolute", left: BAR.left, top: 320 }}>
        Each square is one link the AI proposed · four live runs on real pages, Dec 6 · {live.pagesRead} pages read
      </div>
      <div style={{ position: "absolute", left: BAR.left, top: BAR.top }}>
        {sorted.map(i => (
          <div key={i} className="p-sq" data-i={i} style={{ position: "absolute", left: 0, top: 0, width: SQ, height: SQ, borderRadius: 10,
            transformOrigin: "0 0", background: i >= live.rejected ? "var(--purple)" : "var(--no)" }} />
        ))}
      </div>

      {/* s1 labels under each part of the bar */}
      <div className="p-lab" style={{ position: "absolute", left: BAR.left, top: BAR.top + 2 * STEP + 18, fontSize: 32, fontWeight: 500, color: "rgb(255 255 255 / .55)" }}>
        <span className="p-n-rej" style={{ fontVariantNumeric: "tabular-nums", color: "#fff", fontWeight: 700 }}>{live.rejected}</span> rejected
      </div>
      <div className="p-lab" style={{ position: "absolute", left: BAR.left + splitX, top: BAR.top + 2 * STEP + 18, fontSize: 32, fontWeight: 500, color: "rgb(255 255 255 / .55)" }}>
        <span className="p-n-ver" style={{ fontVariantNumeric: "tabular-nums", color: "#fff", fontWeight: 700 }}>{live.verified}</span> proven
      </div>

      {/* s2: the hero */}
      <div className="p-big" style={{ position: "absolute", left: 0, right: 0, top: 724, textAlign: "center", fontSize: 64, fontWeight: 700,
        letterSpacing: "-.03em", color: "#fff" }}>
        <span className="p-n-big" style={{ fontVariantNumeric: "tabular-nums", color: "var(--purple-soft)" }}>{live.verified}</span> proven links made it through.
      </div>
      <div className="p-guard" style={{ position: "absolute", left: 0, right: 0, top: 828, textAlign: "center", fontSize: 34, fontWeight: 500, color: "rgb(255 255 255 / .75)" }}>
        A rejected link is never drawn as a connection.
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "proof",
  title: "Proof",
  section: "Proof",
  steps: 3,
  dark: true,
  notes: [
    "That was one example. The guarantee is simple: only links that pass every check reach the creator.",
    `Here's the gate across four live runs on Dec 6, one per goal. Each square is one link the AI proposed, in the order it came. Sorted: ${live.rejected} rejected, ${live.verified} proven, after reading ${live.pagesRead} pages.`,
    `The ${live.verified} proven links are the only ones drawn. A rejected link is never drawn as a connection; she sees the count and the list with reasons, so she can trust every line that is drawn.`,
  ].join("\n\n"),
  Slide,
};
export default def;
