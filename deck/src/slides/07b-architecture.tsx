import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, useStepTimeline } from "../deck/timeline";
import { clipWipe, focus, lineRise, push, rise } from "../deck/motion";
import {
  ARROWS, BLOCK, CACHE, GATE, GATE_CAPTION, INPUT, LOOP_LABEL, OUT, OUTPUTS, PHASE_Y, PIPE_X, PUSH, STEPS, bx, by, chevron, type Arrow,
} from "./architecture/geo";
import "./architecture/architecture.css";

// Slide 10, how it's built. A block diagram, built one idea per click:
// s0 inputs → pipeline: link + goal in, eight steps in two phases, the cache under them.
// s1 the AI's job appears in each block, left to right, phase by phase.
// s2 the code checks appear under the jobs, the gate rises in mint
//    (the slide's one mint), the camera eases in and the rest dims.
// s3 results go out to three surfaces, and the user's taps loop from the web app back into phase 2.
// Facts: README "Architecture", lib/steps, lib/verify.ts, lib/messages.lint.ts, lib/llm.ts, lib/sse.ts.

const Tick = () => (
  <svg width={18} height={18} viewBox="0 0 22 22" aria-hidden>
    <path d="M4.5 11.5 L9 16 L17.5 6" fill="none" stroke="var(--purple-soft)" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const LINE = "rgb(255 255 255 / .4)";
function ArrowPath({ a, cls }: { a: Arrow; cls: string }) {
  return (
    <g className={cls} fill="none" stroke={LINE} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path className="a-draw" d={a.d} />
      <path className="a-head" d={chevron(a)} />
    </g>
  );
}

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    const q = gsap.utils.selector(root);
    const draw = (cls: string, at: number, dur = 0.7) => {
      tl.from(q(`.${cls} .a-draw`), { drawSVG: "0%", duration: dur, ease: "inout" }, at)
        .from(q(`.${cls} .a-head`), { opacity: 0, duration: 0.25, ease: "out" }, at + dur - 0.15);
    };

    // s0 · inputs → pipeline
    lineRise(tl, q(".a-h")[0], 0);
    rise(tl, q(".a-in, .a-step"), 0, { stagger: 0.04 });
    rise(tl, q(".a-ph, .a-cache"), 0);
    draw("a-e-in", 0.3);
    draw("a-e-step", 0.3);
    draw("a-e-cache", 0.4, 0.5);
    tl.addLabel("s0");

    // s1 · what the AI does in each step, in run order
    const L1 = tl.duration();
    rise(tl, q(".a-does"), L1, { y: 10, stagger: 0.06 });
    tl.to(q(".a-ring"), { opacity: 1, duration: 0.5, ease: "out", stagger: 0.06 }, L1);
    tl.addLabel("s1", L1 + 1.0);

    // s2 · where code referees: the checks, then the gate; camera in, the rest dims
    const L2 = tl.labels.s1;
    rise(tl, q(".a-chk"), L2, { y: 8, stagger: 0.06 });
    tl.to(q(".a-ring"), { opacity: 0.35, duration: 0.6, ease: "inout" }, L2);
    tl.from(q(".a-gate"), { scaleY: 0, transformOrigin: "50% 50%", duration: 1.0, ease: "expo.out" }, L2 + 0.2);
    draw("a-e-gate", L2 + 0.2, 0.5);
    rise(tl, q(".a-gate-lab, .a-gate-cap"), L2 + 0.3);
    push(tl, q(".a-cam"), L2, { scale: PUSH.scale, origin: `${PUSH.ox}px ${PUSH.oy}px`, duration: 1.4 });
    const dimmed = q(".a-in, .a-ph, .a-cache, .a-e-in, .a-e-step, .a-e-cache, .a-does");
    focus(tl, dimmed, L2, { opacity: 0.3, blur: 0 });
    tl.addLabel("s2", L2 + 1.5);

    // s3 · out to three surfaces; her taps loop back into phase 2
    const L3 = tl.labels.s2;
    tl.to(q(".a-cam"), { scale: 1, duration: 1.2, ease: "inout" }, L3)
      .to(dimmed, { opacity: 1, filter: "blur(0px)", duration: 0.6, ease: "inout" }, L3);
    draw("a-e-fan", L3 + 0.2, 0.6);
    OUTPUTS.forEach((_, i) => clipWipe(tl, q(`.a-out-${i}`), null, L3 + 0.3 + i * 0.06, { from: "left", duration: 1.0 }));
    draw("a-e-loop", L3 + 0.6, 1.0);
    rise(tl, q(".a-loop-lab"), L3 + 0.9);
    tl.addLabel("s3", L3 + 1.7);
  });

  return (
    <div ref={root} className="slide dark arch">
      <h2 className="a-h a-abs">AI does the work.<br /><em>Code referees.</em></h2>

      <div className="a-cam">
        <svg width={1920} height={1080} viewBox="0 0 1920 1080">
          <ArrowPath a={ARROWS.input} cls="a-e-in" />
          {ARROWS.steps.map((a, i) => <ArrowPath key={i} a={a} cls="a-e-step" />)}
          {ARROWS.cache.map((a, i) => <ArrowPath key={i} a={a} cls="a-e-cache" />)}
          {ARROWS.toGate.map((a, i) => <ArrowPath key={i} a={a} cls="a-e-gate" />)}
          {ARROWS.fan.map((a, i) => <ArrowPath key={i} a={a} cls="a-e-fan" />)}
          <ArrowPath a={ARROWS.loop} cls="a-e-loop" />
          <rect className="a-gate" x={GATE.x} y={GATE.top} width={GATE.w} height={GATE.bot - GATE.top} rx={GATE.w / 2} fill="var(--mint)" />
        </svg>

        <div className="a-cap a-ph" style={{ left: PIPE_X, top: PHASE_Y[0] }}>Runs on its own</div>
        <div className="a-cap a-ph" style={{ left: PIPE_X, top: PHASE_Y[1] }}>After your taps</div>

        <div className="a-blk white a-in" style={{ left: INPUT.x, top: INPUT.y, width: INPUT.w, height: INPUT.h }}>
          <div className="a-t" style={{ whiteSpace: "normal" }}>Stan link + goal</div>
          <div className="a-sub">Web<br />iMessage<br />Extension</div>
        </div>

        {STEPS.map((s, i) => (
          <div key={s.name} className="a-blk a-step" style={{ left: bx(i), top: by(i), width: BLOCK.w, height: BLOCK.h }}>
            <div className="a-ring" />
            <div className="a-t">{s.name}</div>
            <div className="a-does">{s.does}</div>
            {s.check && <div className="a-chk"><Tick />{s.check}</div>}
          </div>
        ))}

        <div className="a-blk a-cache" style={{ left: CACHE.x, top: CACHE.y, width: CACHE.w, height: CACHE.h }}>
          <div className="a-t">Cache</div>
          <div className="a-sub">search · pages · text-model calls</div>
        </div>

        <div className="a-gate-lab" style={{ left: GATE.x - 10, top: GATE.bot + 16 }}>The gate</div>

        {OUTPUTS.map((o, i) => (
          <div key={o.t} className={`a-blk white a-out a-out-${i}`} style={{ left: OUT.x, top: OUT.ys[i], width: OUT.w, height: OUT.h }}>
            <div className="a-t">{o.t}</div>
            {o.sub && <div className="a-sub">{o.sub}</div>}
          </div>
        ))}
        <div className="a-cap a-gate-cap" style={{ left: GATE_CAPTION.x, top: GATE_CAPTION.y }}>
          Every public link quote-checked; her own LinkedIn labelled as hers.
        </div>
        <div className="a-cap a-loop-lab" style={{ left: LOOP_LABEL.x, top: LOOP_LABEL.y }}>your taps</div>
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "architecture", title: "How it's built", section: "How it's built", steps: 4, dark: true, Slide,
  notes:
    "[s0] Here's what's under the hood: one Next.js server. Her Stan link and a goal come in from the web, by iMessage or from the Chrome extension, and a run is eight steps in two phases. Underneath, every search, page read and text-model call is cached, so a run replays exactly.\n\n" +
    "[s1] The model does the real work in every step. It reads her page, finds the targets, proposes the links between people, explains each ranking and writes the ask in her voice.\n\n" +
    "[s2] And code is the referee. Targets and paths are scored in code, and nothing reaches her without passing the gate: every public link's quote has to really be on its page, and every message is checked for invented claims about her. (If asked: the gate is two files, verify.ts for links and messages.lint.ts for messages.) If she opts in, her own LinkedIn can add mutuals from her own browser, read-only, but that's labelled as her data and never counted as proof.\n\n" +
    "[s3] Results stream out as it works: to the web app, to the chat in the extension's side panel and at slash chat, to Text StanLead, to a Path Card, and into People, her own CRM of goals, leads and network. The chat is an agent too. It picks tools like start a run, tap, find paths or find leads, and every card it shows comes from a tool result, never from the model's own words. Her taps come straight back into phase two, and it ranks again.\n\n" +
    "[→ next] An architecture's only worth something if it holds up on stage, so here's what we did to make it work live.",
};
export default def;
