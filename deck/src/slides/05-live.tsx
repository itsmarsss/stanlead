import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { useStepTimeline, SplitText } from "../deck/timeline";
import "./live/live.css";

// The hackathon brief's three parts, as one goal's three answers.
const PARTS = [
  { h: "Pick who you want to reach", p: "3 named people who can say yes" },
  { h: "See who can introduce you", p: "the people around them, each with a source, and your taps" },
  { h: "Get things to talk about", p: "sourced talking points and the ask, in her voice" },
];

// Orbit rings around the wordmark: [radius x, radius y, tilt, dots on the ring (angles)].
const RINGS: [number, number, number, number[]][] = [
  [470, 190, -8, [30, 210]],
  [640, 270, 6, [110, 300]],
  [820, 350, -4, [60, 190, 250]],
  [1010, 430, 3, [150, 340]],
];
const CX = 960, CY = 450;

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    const split = SplitText.create(".lv-word", { type: "chars", charsClass: "ch" });
    tl.from(".lv-ring", { drawSVG: "50% 50%", opacity: 0, duration: 1.4, stagger: 0.08, ease: "power2.inOut" }, 0)
      .from(".lv-sat", { scale: 0, opacity: 0, transformOrigin: "50% 50%", duration: 0.5, stagger: 0.04, ease: "back.out(3)" }, 0.5)
      .from(split.chars, { yPercent: 70, opacity: 0, rotateX: -70, transformOrigin: "50% 100%", duration: 0.9,
        stagger: 0.07, ease: "power4.out" }, 0.15)
      .from(".lv-dot", { scale: 0, duration: 0.8, ease: "elastic.out(1, 0.45)" }, 0.45)
      .from(".lv-cap", { y: 24, opacity: 0, duration: 0.7 }, 0.7)
      .from(".lv-kicker", { y: -16, opacity: 0, duration: 0.6 }, 0.3)
      .addLabel("s0");

    // s1: one goal, three answers (the brief's three parts). The hero lifts and shrinks; three columns line up.
    tl.to(".lv-hero", { y: -50, scale: 0.66, duration: 0.8, ease: "power3.inOut" }, "s0")
      .to(".lv-rings", { opacity: 0.45, duration: 0.8 }, "s0")
      .from(".lv-watch h3", { y: 16, opacity: 0, duration: 0.5 }, "s0+=0.3")
      .from(".lv-line path", { drawSVG: 0, duration: 1.0, ease: "power2.inOut" }, "s0+=0.35")
      .from(".lv-num", { scale: 0, duration: 0.6, stagger: 0.14, ease: "back.out(2.4)" }, "s0+=0.35")
      .from(".lv-item h4, .lv-item p", { y: 20, opacity: 0, duration: 0.55, stagger: 0.07 }, "s0+=0.45")
      .addLabel("s1");
  });

  return (
    <div ref={root} className="lv">
      <div className="lv-mesh" />
      <div className="lv-grid" />
      <div className="lv-scan" />

      {/* Each ring is its own <svg> spun with a CSS transform, so the idle rotation stays on the compositor. */}
      <div className="lv-rings" aria-hidden>
        {RINGS.map(([rx, ry, tilt, dots], i) => {
          const S = 2 * rx + 40;
          return (
            <svg key={i} className={`lv-spin r${i + 1}`} width={S} height={S} viewBox={`${-S / 2} ${-S / 2} ${S} ${S}`}
              style={{ left: CX - S / 2, top: CY - S / 2 }}>
              <defs>
                <linearGradient id={`lv-rg${i}`} x1="0" x2="1" y1="0" y2="1">
                  <stop offset="0" stopColor="#3E68FF" /><stop offset="1" stopColor="#6D55FF" />
                </linearGradient>
              </defs>
              <g transform={`rotate(${tilt})`}>
                <ellipse className="lv-ring" rx={rx} ry={ry} fill="none" stroke={i % 2 ? "#B5BCFF" : `url(#lv-rg${i})`}
                  strokeOpacity={0.32 - i * 0.05} strokeWidth={2} strokeLinecap="round" />
                {dots.map((a, j) => {
                  const r = (a * Math.PI) / 180, mint = i === 1 && j === 0;
                  return <circle key={j} className="lv-sat" cx={rx * Math.cos(r)} cy={ry * Math.sin(r)}
                    r={mint ? 9 : 6} fill={mint ? "#30FFB4" : "#B5BCFF"} fillOpacity={mint ? 1 : 0.6}
                    style={mint ? { filter: "drop-shadow(0 0 10px #30FFB4)" } : undefined} />;
                })}
              </g>
            </svg>
          );
        })}
      </div>

      <div className="lv-kicker"><div className="kicker">StanLead on the real web</div></div>

      <div className="lv-hero">
        <div className="lv-mark">
          <div className="lv-dot"><b /><s /><s /></div>
          <div className="lv-word">Live</div>
        </div>
        <div className="lv-cap"><em>Real web. Real pages.</em> Every link has a source.</div>
      </div>

      <div className="lv-watch">
        <h3>One goal. Three answers.</h3>
        <div className="lv-steps">
          <svg className="lv-line" height="4" style={{ width: "calc(100% - 72px)" }}
            viewBox="0 0 1000 4" preserveAspectRatio="none" aria-hidden>
            <path d="M0 2 H1000" stroke="#30FFB4" strokeOpacity={0.45} strokeWidth={4} />
          </svg>
          {PARTS.map((w, i) => (
            <div key={i} className="lv-item">
              <div className="lv-num">{i + 1}</div>
              <h4>{w.h}</h4>
              <p>{w.p}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "live", title: "Live demo", steps: 2, dark: true,
  notes: "Step 0: \"This is StanLead on the real web: real pages, and every link has a source.\" (If you fall back to the saved run, say: this is a saved real run.) Switch to the laptop now; this slide can sit. " +
    "Step 1 (optional, while it loads): \"One goal, three answers, the brief's three parts: who to reach, who can introduce you, and what to talk about.\" " +
    "If anything breaks: live, then the saved real run (?demo=demo), then the example replay (?mock=1, say the names are illustrative).",
  Slide,
};
export default def;
