import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { useStepTimeline } from "../deck/timeline";
import { lineRise, rise } from "../deck/motion";
import { Mark, drawMark, lockupAt, wordmarkStyle } from "../ui/Mark";
import { Galaxy, LOCK } from "./close/Galaxy";

// The close. s0: the camera pulls back to a constellation of asks; the headline rises.
// s1: what's next. s2 (signature): the constellation converges into the mark's shape at the
// lockup point and fades as the flat mark (ui/Mark.tsx) draws in there, the wordmark rising
// beside it at the same moment; the promise sits underneath.

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  const L = lockupAt(LOCK.cx, LOCK.cy);
  useStepTimeline(root, step, tl => {
    lineRise(tl, ".close-h", 0.45, { duration: 1.1 });
    tl.addLabel("s0");

    rise(tl, ".close-next > *", "s0", { stagger: 0.06 });
    tl.addLabel("s1");

    tl.to([".close-h", ".close-next"], { opacity: 0, y: -12, duration: 0.45, ease: "inout" }, "s1")
      .set(".close-end", { visibility: "visible" }, "s1+=0.45");
    drawMark(tl, root.current!.querySelector(".close-mark")!, "s1+=0.55");
    lineRise(tl, ".close-word", "s1+=0.55", { duration: 1.1 });
    rise(tl, [".close-promise", ".close-thanks", ".close-foot"], "s1+=0.55", { duration: 0.9 });
    tl.addLabel("s2");
  });

  return (
    <div ref={root} className="slide dark" style={{ padding: 0 }}>
      {/* the shared mark's dots are navy for light slides; on night they turn white */}
      <style>{".close-mark .mk-you, .close-mark .mk-target { fill: #fff !important; }"}</style>

      <h2 className="close-h" style={{ position: "absolute", left: 144, top: 150, margin: 0, fontSize: 104, fontWeight: 700,
        letterSpacing: "-.035em", lineHeight: 0.98, color: "#fff" }}>
        One engine.<br /><span style={{ color: "var(--purple-soft)" }}>Any ask.</span>
      </h2>

      <div className="close-next" style={{ position: "absolute", left: 144, top: 432, width: 780 }}>
        <div style={{ fontSize: 24, fontWeight: 500, color: "rgb(255 255 255 / .55)" }}>Next</div>
        {["Stanley's voice", "Studio clips"].map(t => (
          <p key={t} style={{ fontSize: 44, lineHeight: 1.25, fontWeight: 500, color: "#fff", marginTop: 14 }}>{t}</p>
        ))}
        <p style={{ fontSize: 44, lineHeight: 1.25, fontWeight: 500, color: "#fff", marginTop: 14 }}>
          Creator APIs, <span style={{ color: "var(--purple-soft)" }}>with permission</span>
        </p>
      </div>

      <div className="close-end" style={{ position: "absolute", inset: 0, visibility: "hidden" }}>
        <div style={{ position: "absolute", left: L.mark.left, top: L.mark.top }}>
          <Mark width={L.mark.width} className="close-mark" />
        </div>
        <div className="close-word" style={{ position: "absolute", left: L.word.left, top: L.word.top,
          ...wordmarkStyle(L.word.fontSize), color: "#fff" }}>StanLead</div>
        <p className="close-promise" style={{ position: "absolute", left: 0, right: 0, top: 600, textAlign: "center",
          fontSize: 40, fontWeight: 500, letterSpacing: "-.01em", color: "#fff" }}>
          A source for every link. A friend who vouches. <span style={{ color: "var(--purple-soft)" }}>Her Stan page, one tap away.</span>
        </p>
        <p className="close-thanks" style={{ position: "absolute", left: 0, right: 0, top: 696, textAlign: "center",
          fontSize: 32, fontWeight: 500, color: "rgb(255 255 255 / .55)" }}>Thank you</p>
        <p className="close-foot" style={{ position: "absolute", left: 0, right: 0, bottom: 72, textAlign: "center",
          fontSize: 24, fontWeight: 500, color: "rgb(255 255 255 / .55)" }}>Built at HackAI 3.0</p>
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "close", title: "Close", section: "Close", steps: 3, dark: true, Slide, Scene: Galaxy,
  notes: [
    "[s0] Pull back, and it's not one orbit. It's the same engine for any ask: a brand deal, a podcast slot, a collab, a sponsor, a speaking gig, even a coffee chat. Every link has a source, and the person vouching actually knows her.",
    "[s1] What's next. We'll use the voice Stanley's already learned, put a Studio clip beside the voice note on the Path Card, and, only with her permission, read her collaborations through the platforms' own creator APIs.",
    "[s2] That's StanLead. A source for every link, a friend who vouches, and her Stan page one tap away.",
    "[→ next] Thank you. Text StanLead and try it yourself, or ask us anything.",
  ].join("\n\n"),
};
export default def;
