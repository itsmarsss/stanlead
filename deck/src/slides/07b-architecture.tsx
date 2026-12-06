import { useRef, type ReactNode } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, useStepTimeline } from "../deck/timeline";
import { focus, lineRise, push, rise } from "../deck/motion";
import { ACT_X, CHECK_RIGHT, LOOP, PUSH, SPINE_X, STEPS, TEXT_X, Y } from "./architecture/geo";
import "./architecture/architecture.css";

// Backup slide, how it's built. Type-led: the run is a vertical spine of plain step names, each
// with what the model does in it.
// s0 the spine: link + goal in, eight steps, the gate (verify.ts · messages.lint.ts).
// s1 signature: one packet travels the spine; each step brightens as it passes, and a small
//    purple check appears where code referees what the model did.
// s2 the camera pushes in toward the gate, the rest dims, the gate turns mint (the one mint moment).
// s3 pull back: results go out to three surfaces, and the user's taps loop back into phase 2.
// Facts: README "Architecture", lib/steps, lib/verify.ts, lib/messages.lint.ts, lib/sse.ts.

const BODY = [
  // Image calls and null results aren't cached (lib/llm.ts), hence "text-model".
  <>Eight steps on one Next.js server. Every search, page read and text-model call is cached, so a run replays exactly.</>,
  <>The model researches, ranks and writes in all eight. Code referees six of them.</>,
  <>Every link quote-checked. Every message checked for invented claims about her.</>,
  <>Results stream as it works, to the web app, Text StanLead and a Path Card. The run keeps going if you leave.</>,
];

const Tick = () => (
  <svg width={22} height={22} viewBox="0 0 22 22" aria-hidden>
    <path d="M4.5 11.5 L9 16 L17.5 6" fill="none" stroke="var(--purple-soft)" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// Declared at module level so a re-render (every step change) never remounts the rows GSAP animates.
const Row = ({ y, cls, children }: { y: number; cls: string; children: ReactNode }) =>
  <div className={`a-row ${cls}`} style={{ top: y }}>{children}</div>;

const TRAVEL = 1.5;   // s1: the packet's run from the input to the gate

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    const q = gsap.utils.selector(root);
    const swapBody = (to: number, at: number) => {
      tl.to(q(`.a-b${to - 1}`), { opacity: 0, y: -10, duration: 0.35, ease: "power2.in" }, at);
      rise(tl, q(`.a-b${to}`), at + 0.2);
    };

    // s0 · the spine
    lineRise(tl, q(".a-h")[0], 0);
    tl.from(q(".a-spine"), { drawSVG: "0%", duration: 1.2, ease: "expo.out" }, 0);
    rise(tl, q(".a-row-in, .a-ph, .a-row-step, .a-row-gate"), 0, { stagger: 0.04 });
    rise(tl, q(".a-b0"), 0.1);
    tl.addLabel("s0");

    // s1 · one packet down the spine; each step brightens as it passes
    const L1 = tl.duration();
    const span = Y.gate - 16 - Y.input;
    tl.to(q(".a-pk"), { opacity: 1, duration: 0.2, ease: "out" }, L1)
      .to(q(".a-pk"), { y: span, duration: TRAVEL, ease: "none" }, L1);
    STEPS.forEach((s, i) => {
      const t = L1 + ((Y.steps[i] - Y.input) / span) * TRAVEL - 0.05;
      tl.to(q(`.a-s${i} .a-dim`), { opacity: 1, duration: 0.35, ease: "out" }, t);
      if (s.check) rise(tl, q(`.a-s${i} .a-check`), t, { y: 8, duration: 0.6 });
    });
    swapBody(1, L1);
    tl.addLabel("s1", L1 + TRAVEL + 0.3);

    // s2 · camera in on verify.ts; everything else recedes; the gate passes the packet
    const L2 = tl.labels.s1;
    push(tl, q(".a-cam"), L2, { scale: PUSH.scale, origin: `${PUSH.ox}px ${PUSH.oy}px`, duration: 1.4 });
    const rows = [
      { el: q(".a-row-in"), y: Y.input }, { el: q(".a-ph1"), y: Y.phase1 }, { el: q(".a-ph2"), y: Y.phase2 },
      ...STEPS.map((_, i) => ({ el: q(`.a-s${i}`), y: Y.steps[i] })),
    ];
    focus(tl, rows.flatMap(r => r.el), L2, { opacity: 0.3, blur: 0 });
    tl.to(q(".a-spine"), { opacity: 0.3, duration: 0.6, ease: "inout" }, L2)
      .to(q(".a-pk"), { y: span + 16, opacity: 0, duration: 0.6, ease: "inout" }, L2 + 0.5)
      .to(q(".a-gate-mint"), { opacity: 1, duration: 0.6, ease: "out" }, L2 + 0.8)
      .to(q(".a-gate-lab"), { color: "#ffffff", duration: 0.6, ease: "out" }, L2 + 0.8);
    swapBody(2, L2);
    tl.addLabel("s2", L2 + 1.5);

    // s3 · pull back; results out, taps loop back into phase 2
    const L3 = tl.labels.s2;
    tl.to(q(".a-cam"), { scale: 1, duration: 1.2, ease: "inout" }, L3)
      .to(rows.flatMap(r => r.el), { opacity: 1, filter: "blur(0px)", duration: 0.6, ease: "inout" }, L3)
      .to(q(".a-spine"), { opacity: 1, duration: 0.6, ease: "inout" }, L3)
      .from(q(".a-loop"), { drawSVG: "0%", duration: 1.0, ease: "inout" }, L3 + 0.4);
    tl.fromTo(q(".a-row-out, .a-loop-lab"), { visibility: "hidden" }, { visibility: "visible", duration: 0.01 }, L3 + 0.39);
    rise(tl, q(".a-row-out, .a-loop-lab"), L3 + 0.4);
    swapBody(3, L3);
    tl.addLabel("s3", L3 + 1.5);
  });

  return (
    <div ref={root} className="slide dark arch">
      <h2 className="a-h a-abs">AI does the work.<br /><em>Code referees.</em></h2>
      {BODY.map((b, i) => <p key={i} className={`a-body a-abs a-b${i}`}>{b}</p>)}

      <div className="a-cam">
        <svg width={1920} height={1080} viewBox="0 0 1920 1080">
          <path className="a-spine" d={`M${SPINE_X} ${Y.input} V${Y.out}`} stroke="rgb(255 255 255 / .28)" strokeWidth={1.5} fill="none" />
          <path className="a-row-gate" d={`M${SPINE_X - 24} ${Y.gate} H1776`} stroke="rgb(255 255 255 / .45)" strokeWidth={1.5} fill="none" />
          <path className="a-gate-mint" d={`M${SPINE_X - 24} ${Y.gate} H1776`} stroke="var(--mint)" strokeWidth={2} fill="none" opacity={0} />
          <path className="a-loop" d={LOOP} stroke="rgb(255 255 255 / .4)" strokeWidth={1.5} fill="none" />
          <path className="a-loop" d={`M${SPINE_X - 28} ${Y.phase2 - 8} L${SPINE_X - 20} ${Y.phase2} L${SPINE_X - 28} ${Y.phase2 + 8}`}
            stroke="rgb(255 255 255 / .4)" strokeWidth={1.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>

        <Row y={Y.input} cls="a-row-in">
          <i className="a-dot" style={{ left: SPINE_X }} />
          <span className="a-name" style={{ left: TEXT_X }}>Stan link + goal</span>
          <span className="a-act" style={{ right: 1920 - CHECK_RIGHT }}>web or iMessage</span>
        </Row>
        <div className="a-cap a-ph a-ph1" style={{ left: TEXT_X, top: Y.phase1 - 16 }}>Runs on its own</div>
        <div className="a-cap a-ph a-ph2" style={{ left: TEXT_X, top: Y.phase2 - 16 }}>After your taps</div>
        {STEPS.map((s, i) => (
          <Row key={s.name} y={Y.steps[i]} cls={`a-row-step a-s${i}`}>
            <i className="a-dot a-dim" style={{ left: SPINE_X }} />
            <span className="a-name a-dim" style={{ left: TEXT_X }}>{s.name}</span>
            <span className="a-act a-dim" style={{ left: ACT_X }}>{s.does}</span>
            {s.check && <span className="a-check" style={{ right: 1920 - CHECK_RIGHT }}><Tick />{s.check}</span>}
          </Row>
        ))}
        <div className="a-gate-lab a-row-gate" style={{ left: TEXT_X, top: Y.gate + 12 }}>verify.ts · messages.lint.ts</div>

        <Row y={Y.out} cls="a-row-out">
          <i className="a-dot" style={{ left: SPINE_X }} />
          <span className="a-name" style={{ left: TEXT_X }}>Web app · Text StanLead · Path Card</span>
        </Row>
        <div className="a-cap a-loop-lab" style={{ right: 1920 - (SPINE_X - 90), top: (Y.phase2 + Y.out) / 2 - 16 }}>Your taps</div>

        <i className="a-pk" style={{ left: SPINE_X, top: Y.input, opacity: 0 }} />
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "architecture", title: "How it's built", section: "How it's built", backup: true, steps: 4, dark: true, Slide,
  notes:
    "Backup, for technical questions. It's one Next.js server: her Stan link and a goal come in from the web or by iMessage, and every search, page read and text-model call is cached, so a run replays exactly. " +
    "A run is eight steps, the second half after her taps. The model does the work in every one: reads her page, finds targets, proposes links, explains the ranking, writes the ask. Code referees six of them: targets and paths are scored in code, links are quote-checked, messages are linted and repaired. " +
    "The gate is two files: verify.ts quote-checks every link against its page, and messages.lint.ts checks every message for invented claims about her audience and history, and for pronoun errors. " +
    "Results stream to the web app, Text StanLead and the Path Card as they're found, the run keeps going if she leaves, and her taps go straight back into ranking.",
};
export default def;
