import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, useStepTimeline } from "../deck/timeline";
import { live } from "../content/numbers";

// Slide 4b, proof: the live numbers alone (content/numbers.ts; never mock names here). A unit
// chart, one square per link the model proposed across four cold live runs: they arrive mixed,
// then sort into a ratio bar, rejected first. s0 headline · s1 the squares and counts · s2 the line.

const N = live.rejected + live.verified;
const COLS = Math.ceil(N / 2), SQ = 56, GAP = 12, STEP = SQ + GAP;
const BAR = { left: 144, top: 372 };
// Arrival order: deterministic shuffle, so rejects and passes come in mixed as they did in the runs.
const rand = (i: number) => { const s = Math.sin(i * 91.7 + 13.3) * 43758.5453; return s - Math.floor(s); };
const sorted = Array.from({ length: N }, (_, k) => k);                       // 0..28 rejected, then verified
const arrival = [...sorted].sort((a, b) => rand(a) - rand(b));               // slot → square
const slotOf = new Map(arrival.map((sq, slot) => [sq, slot]));
const at = (slot: number) => ({ x: Math.floor(slot / 2) * STEP, y: (slot % 2) * STEP });  // column-major, 2 rows
const splitX = BAR.left + Math.floor(live.rejected / 2) * STEP;              // where purple starts

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    tl.from(".p-kicker", { y: 14, opacity: 0, duration: 0.5 })
      .from(".p-h > span", { yPercent: 50, opacity: 0, filter: "blur(10px)", stagger: 0.12, duration: 0.8, ease: "power4.out" }, "<0.05")
      .addLabel("s0");

    // s1: squares arrive in mixed order, then sort into the ratio bar; counts land.
    const sqs = sortedSquares(root.current!);
    tl.from(".p-cap", { opacity: 0, y: 10, duration: 0.4 });
    sqs.forEach((el, i) => { const a = at(slotOf.get(i)!); gsap.set(el, { x: a.x, y: a.y }); });
    sqs.forEach((el, i) => tl.from(el, { scale: 0, opacity: 0, duration: 0.3, ease: "back.out(2)" }, `s0+=${0.15 + slotOf.get(i)! * 0.018}`));
    tl.addLabel("filled");
    sqs.forEach((el, i) => {
      const a = at(slotOf.get(i)!), b = at(i);
      tl.fromTo(el, { x: a.x, y: a.y }, { x: b.x, y: b.y, duration: 0.8, ease: "power3.inOut", immediateRender: false }, `filled+=${0.1 + (i % 7) * 0.012}`);
    });
    tl.from(".p-num", { y: 24, opacity: 0, stagger: 0.12, duration: 0.5 }, "-=0.3")
      .from(".p-n-rej", { textContent: 0, snap: { textContent: 1 }, duration: 0.9, ease: "power2.out" }, "<")
      .from(".p-n-ver", { textContent: 0, snap: { textContent: 1 }, duration: 0.7, ease: "power2.out" }, "<0.12")
      .from(".p-tick", { scaleY: 0, transformOrigin: "50% 0%", stagger: 0.1, duration: 0.3 }, "<")
      .from(".p-pages", { opacity: 0, x: 20, duration: 0.5 }, "<0.1")
      .addLabel("s1");

    tl.from(".p-line", { y: 24, opacity: 0, duration: 0.7 })
      .from(".p-line-u", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.6, ease: "power3.inOut" }, "-=0.25")
      .from(".p-foot", { opacity: 0, duration: 0.5 }, "<")
      .addLabel("s2");
  });

  return (
    <div ref={root} className="slide dark" style={{ padding: 0 }}>
      <style>{`@keyframes p-glow { 0%,100% { box-shadow: 0 0 0 rgb(99 85 255 / 0) } 50% { box-shadow: 0 0 22px rgb(99 85 255 / .65) } }`}</style>
      <div className="kicker p-kicker" style={{ position: "absolute", left: 144, top: 72 }}>Four live runs · Dec 6</div>
      <h2 className="h2 p-h" style={{ position: "absolute", left: 144, top: 116, fontSize: 92, width: 1640 }}>
        <span style={{ display: "inline-block" }}>Only proven links</span>{" "}
        <span style={{ display: "inline-block" }}><span className="hl">reach her.</span></span>
      </h2>

      <div className="mono p-cap" style={{ position: "absolute", left: BAR.left, top: BAR.top - 46, fontSize: 22, color: "var(--purple-soft)" }}>
        Each square is one link the AI proposed
      </div>
      <div style={{ position: "absolute", left: BAR.left, top: BAR.top }}>
        {sorted.map(i => {
          const ver = i >= live.rejected;
          return <div key={i} className="p-sq" data-i={i} style={{ position: "absolute", left: 0, top: 0, width: SQ, height: SQ, borderRadius: 10,
            background: ver ? "var(--purple)" : "var(--no)", opacity: ver ? 1 : 0.92,
            animation: ver ? `p-glow 2.6s ${(i % 5) * 0.3}s ease-in-out infinite` : undefined }} />;
        })}
      </div>

      {/* Counts under each part of the bar */}
      <div className="p-num" style={{ position: "absolute", left: BAR.left, top: BAR.top + 2 * STEP + 20 }}>
        <div className="p-tick" style={{ width: 3, height: 26, background: "var(--no)", marginBottom: 6 }} />
        <div style={{ fontSize: 176, fontWeight: 800, lineHeight: 0.95, letterSpacing: "-.04em", color: "var(--no)", fontVariantNumeric: "tabular-nums" }}>
          <span className="p-n-rej">{live.rejected}</span>
        </div>
        <div style={{ fontSize: 36, fontWeight: 700, color: "#fff", marginTop: 20 }}>rejected</div>
      </div>
      <div className="p-num" style={{ position: "absolute", left: splitX, top: BAR.top + 2 * STEP + 20 }}>
        <div className="p-tick" style={{ width: 3, height: 26, background: "var(--purple)", marginBottom: 6 }} />
        <div style={{ fontSize: 176, fontWeight: 800, lineHeight: 0.95, letterSpacing: "-.04em", color: "var(--purple-soft)", fontVariantNumeric: "tabular-nums" }}>
          <span className="p-n-ver">{live.verified}</span>
        </div>
        <div style={{ fontSize: 36, fontWeight: 700, color: "#fff", marginTop: 20 }}>verified</div>
      </div>
      <div className="p-pages" style={{ position: "absolute", left: BAR.left + COLS * STEP + 60, top: BAR.top - 6, width: 300,
        borderLeft: "2px solid rgb(255 255 255 / .15)", paddingLeft: 28 }}>
        <div style={{ fontSize: 72, fontWeight: 800, letterSpacing: "-.03em", color: "#fff", lineHeight: 1 }}>{live.pagesRead}</div>
        <div style={{ fontSize: 28, fontWeight: 600, color: "var(--purple-soft)", marginTop: 8 }}>pages read<br />to check them</div>
      </div>

      <div className="p-line" style={{ position: "absolute", left: 144, top: 838, fontSize: 56, fontWeight: 800, letterSpacing: "-.02em", color: "#fff" }}>
        A rejected link is{" "}
        <span style={{ position: "relative", color: "var(--mint)", whiteSpace: "nowrap" }}>never drawn as a connection.
          <span className="p-line-u" style={{ position: "absolute", left: 0, right: 0, bottom: -4, height: 5, borderRadius: 4, background: "var(--mint)" }} />
        </span>
      </div>
      <div className="foot p-foot" style={{ bottom: 72, fontSize: 22, color: "rgb(181 188 255 / .75)" }}>
        Four live runs on real pages, one per goal, Dec 6. Rejects are listed on screen with the reason.
      </div>
    </div>
  );
}

// The squares in sorted order (index = rank: rejected first). Rendered at slot 0; GSAP places them.
function sortedSquares(el: HTMLElement): HTMLElement[] {
  return Array.from(el.querySelectorAll<HTMLElement>(".p-sq")).sort((a, b) => +a.dataset.i! - +b.dataset.i!);
}

const def: SlideDef = {
  id: "proof",
  title: "Proof",
  steps: 3,
  dark: true,
  notes: [
    "That was one example. The guarantee is simple: only links that pass every check reach the creator.",
    `Here's the gate across four live runs on Dec 6, one per goal. Each square is one link the AI proposed. Sorted: ${live.verified} proven and shown, ${live.rejected} rejected, after reading ${live.pagesRead} pages.`,
    "And a rejected link is never drawn as a connection. She sees the count and the list with reasons, so she can trust every line that is drawn.",
  ].join("\n\n"),
  Slide,
};
export default def;
