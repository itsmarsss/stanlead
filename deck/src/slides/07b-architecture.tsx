import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, reducedMotion, SplitText, useGSAP, useStepTimeline } from "../deck/timeline";
import {
  CACHE, CHIP, CY, GATE, INPUT, OUT, OUTS, P, PROV, PROVIDERS, PROV_W, RES, ROW_Y, SRV, STEPS, chipX, provX,
} from "./architecture/geo";
import { buildIdle } from "./architecture/idle";
import "./architecture/architecture.css";

// Slide 9, how it's built. One diagram that grows a layer per click:
// s0 the spine (link + goal → one Next.js server → results), s1 the eight steps inside it,
// s2 the honesty gate (verify.ts) and the one SQLite cache, s3 SSE out to three surfaces and
// the user's taps looping back into phase 2. Facts from README "Architecture" and lib/.

const SPARK = "M0 -10 C1.2 -3 3 -1.2 10 0 C3 1.2 1.2 3 0 10 C-1.2 3 -3 1.2 -10 0 C-3 -1.2 -1.2 -3 0 -10Z";

function Mark({ ai }: { ai: boolean }) {
  return ai ? (
    <span className="a-mark ai">
      <svg width={22} height={22} viewBox="-11 -11 22 22" style={{ position: "static" }}><path d={SPARK} fill="var(--purple-soft)" /></svg>
    </span>
  ) : <span className="a-mark code">{"{}"}</span>;
}

const chev = (x: number, y: number, dir: "r" | "d") =>
  dir === "r" ? `M${x - 12} ${y - 11} L${x} ${y} L${x - 12} ${y + 11}` : `M${x - 11} ${y - 12} L${x} ${y} L${x + 11} ${y - 12}`;

function Edge({ d, cls, flow = true }: { d: string; cls: string; flow?: boolean }) {
  return (
    <g className={cls}>
      <path className="a-draw" d={d} fill="none" stroke="color-mix(in srgb, var(--purple-soft) 34%, transparent)" strokeWidth={3} strokeLinecap="round" />
      {flow && <path className="a-flow" d={d} fill="none" stroke="var(--purple-soft)" strokeWidth={3} strokeLinecap="round" opacity={0.75} />}
    </g>
  );
}

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    const q = gsap.utils.selector(root);
    const draw = (sel: string) => q(`${sel} .a-draw`);
    const flow = (sel: string) => q(`${sel} .a-flow`);
    const split = SplitText.create(q(".a-h"), { type: "words" });

    // s0 · the spine
    tl.from(q(".a-k"), { y: 16, autoAlpha: 0, duration: 0.5 }, 0)
      .from(split.words, { yPercent: 70, autoAlpha: 0, filter: "blur(10px)", duration: 0.8, stagger: 0.07, ease: "power4.out" }, 0.05)
      .from(q(".a-diagram"), { rotateX: 16, y: 70, transformPerspective: 1800, transformOrigin: "50% 100%", duration: 1.2, ease: "power4.out" }, 0.1)
      .from(q(".a-bg"), { autoAlpha: 0, duration: 1.2 }, 0.1)
      .from(q(".a-input"), { x: -50, autoAlpha: 0, scale: 0.9, duration: 0.7, ease: "back.out(1.6)" }, 0.3)
      .from(draw(".a-e-in"), { drawSVG: "0%", duration: 0.45, ease: "power2.inOut" }, 0.7)
      .from(q(".a-srv"), { scale: 0.86, autoAlpha: 0, duration: 0.8, ease: "back.out(1.5)" }, 0.8)
      .from(q(".a-srv-big > *"), { y: 20, autoAlpha: 0, stagger: 0.1, duration: 0.5 }, 1.0)
      .from(draw(".a-e-outA, .a-e-outB"), { drawSVG: "0%", duration: 0.45, ease: "power2.inOut" }, 1.1)
      .from(q(".a-res"), { x: 40, scale: 0.9, autoAlpha: 0, duration: 0.6, ease: "back.out(1.6)" }, 1.3)
      .from(q(".a-chev-in, .a-chev-out"), { autoAlpha: 0, duration: 0.3 }, 1.4)
      .from(flow(".a-e-in, .a-e-outA, .a-e-outB"), { autoAlpha: 0, duration: 0.5 }, 1.4)
      .addLabel("s0");

    // s1 · eight steps inside the server
    tl.to(q(".a-srv-big"), { autoAlpha: 0, scale: 0.94, duration: 0.35 })
      .from(q(".a-srv-head"), { y: -14, autoAlpha: 0, duration: 0.5 }, "<0.2")
      .from(q(".a-phase"), { x: -20, autoAlpha: 0, stagger: 0.12, duration: 0.5 }, "<0.1")
      .from(q(".a-chip"), { y: 26, scale: 0.7, autoAlpha: 0, stagger: 0.06, duration: 0.6, ease: "back.out(2)" }, "<0.05")
      .from(q(".a-chip .a-mark"), { scale: 0, rotate: -90, stagger: 0.05, duration: 0.7, ease: "elastic.out(1, 0.55)" }, "<0.35")
      .from(q(".a-legend > span"), { y: 10, autoAlpha: 0, stagger: 0.12, duration: 0.45 }, "<0.3")
      .addLabel("s1");

    // s2 · the gate, and one cache
    tl.from(q(".a-gate"), { scaleY: 0, transformOrigin: "50% 50%", duration: 0.7, ease: "power4.out" })
      .fromTo(q(".a-gate-glow"), { opacity: 0 }, { opacity: 0.45, duration: 0.6 }, "<0.2")
      .from(q(".a-gate-lab"), { y: 14, autoAlpha: 0, duration: 0.5 }, "<0.1")
      .from(q(".a-cap1 > *"), { y: 20, autoAlpha: 0, stagger: 0.12, duration: 0.55 }, "<0.15")
      .from(q(".a-cache"), { y: 30, autoAlpha: 0, duration: 0.6, ease: "back.out(1.6)" }, "<0.2")
      .from(draw(".a-e-cache"), { drawSVG: "0%", stagger: 0.06, duration: 0.4 }, "<0.3")
      .from(q(".a-prov"), { y: 24, autoAlpha: 0, stagger: 0.08, duration: 0.5, ease: "back.out(1.8)" }, "<0.1")
      .from(draw(".a-e-prov"), { drawSVG: "0%", stagger: 0.06, duration: 0.35 }, "<0.25")
      .from(flow(".a-e-cache, .a-e-prov"), { autoAlpha: 0, duration: 0.4 }, ">-0.1")
      .addLabel("s2");

    // s3 · stream out over SSE to three surfaces; taps loop back
    tl.to(q(".a-res, .a-chev-out"), { autoAlpha: 0, scale: 0.9, duration: 0.35 })
      .to(q(".a-e-outB"), { autoAlpha: 0, duration: 0.3 }, "<")
      .from(draw(".a-e-fan"), { drawSVG: "0%", stagger: 0.08, duration: 0.5, ease: "power2.inOut" }, "<0.15")
      .from(q(".a-out"), { x: 40, scale: 0.9, autoAlpha: 0, stagger: 0.1, duration: 0.6, ease: "back.out(1.6)" }, "<0.15")
      .from(flow(".a-e-fan"), { autoAlpha: 0, duration: 0.4 }, "<0.3")
      .to(q(".a-cap1"), { autoAlpha: 0, y: -10, duration: 0.3 }, "<")
      .from(q(".a-cap2 > *"), { y: 20, autoAlpha: 0, stagger: 0.12, duration: 0.5 }, "<0.2")
      .from(draw(".a-e-loop"), { drawSVG: "0%", duration: 0.9, ease: "power2.inOut" }, "<0.1")
      .from(q(".a-chev-loop"), { autoAlpha: 0, duration: 0.25 }, ">-0.1")
      .from(flow(".a-e-loop"), { autoAlpha: 0, duration: 0.4 }, "<")
      .from(q(".a-loop-lab"), { y: 14, autoAlpha: 0, duration: 0.5 }, "<-0.4")
      .addLabel("s3");
  });

  // Idle packets for the current step (see architecture/idle.ts).
  useGSAP(() => {
    if (reducedMotion()) return;
    buildIdle(gsap.utils.selector(root), step);
  }, { scope: root, dependencies: [step], revertOnUpdate: true });

  const SRV_R = SRV.x + SRV.w;
  return (
    <div ref={root} className="slide dark arch">
      <div className="a-bg" />
      <div className="kicker a-k a-abs" style={{ left: 144, top: 72 }}>Under the hood</div>
      <h2 className="h2 a-h a-abs" style={{ left: 144, top: 112, whiteSpace: "nowrap" }}>
        One server. Eight steps. <span className="hl">One gate.</span>
      </h2>

      <div className="a-diagram">
        {/* Edges, gate (under the nodes) */}
        <svg width={1920} height={1080} viewBox="0 0 1920 1080">
          <defs>
            <filter id="a-blur" x="-200%" y="-20%" width="500%" height="140%"><feGaussianBlur stdDeviation="10" /></filter>
          </defs>
          <Edge d={P.in} cls="a-e-in" />
          <Edge d={P.outA} cls="a-e-outA" />
          <Edge d={P.outB} cls="a-e-outB" />
          {P.fan.map((d, i) => <Edge key={i} d={d} cls="a-e-fan" />)}
          {P.cacheUp.map((d, i) => <Edge key={i} d={d} cls="a-e-cache" />)}
          {P.provUp.map((d, i) => <Edge key={i} d={d} cls="a-e-prov" />)}
          <Edge d={P.loop} cls="a-e-loop" />
          <g fill="none" stroke="var(--purple-soft)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
            <path className="a-chev-in" d={chev(SRV.x - 4, CY, "r")} />
            <path className="a-chev-out" d={chev(OUT.x - 4, CY, "r")} />
            <path className="a-chev-loop" d={chev(960, SRV.y - 12, "d")} />
          </g>

          <g className="a-gate">
            <rect className="a-gate-glow" x={GATE.x - 18} y={GATE.top} width={36} height={GATE.bot - GATE.top} rx={18}
              fill="var(--mint)" opacity={0.35} filter="url(#a-blur)" />
            <rect className="a-gate-flash" x={GATE.x - 26} y={GATE.top - 10} width={52} height={GATE.bot - GATE.top + 20} rx={26}
              fill="var(--mint)" opacity={0} filter="url(#a-blur)" />
            <rect x={GATE.x - 7} y={GATE.top} width={14} height={GATE.bot - GATE.top} rx={7} fill="var(--mint)" />
          </g>
        </svg>

        {/* Input */}
        <div className="a-node a-input" style={{ left: INPUT.x, top: INPUT.y, width: INPUT.w, height: INPUT.h }}>
          <div>
            <div className="a-node-t">Stan link<br />+ goal</div>
            <div className="a-src"><span>Web</span><span>iMessage</span></div>
          </div>
        </div>

        {/* Server */}
        <div className="a-node a-srv" style={{ left: SRV.x, top: SRV.y, width: SRV.w, height: SRV.h }}>
          <div className="a-srv-big">
            <div className="a-node-t">One Next.js server</div>
            <div className="a-node-s">No queues. No workers.</div>
          </div>
          <div className="a-srv-head">
            <b>One Next.js server</b>
            <div className="a-legend">
              <span><Mark ai />model drafts</span>
              <span><Mark ai={false} />code</span>
            </div>
          </div>
          <div className="a-phase" style={{ top: ROW_Y[0] - SRV.y - 54 }}><em>1</em>Runs on its own</div>
          <div className="a-phase" style={{ top: ROW_Y[1] - SRV.y - 54 }}><em>2</em>After your taps</div>
        </div>
        {STEPS.map((s, i) => (
          <div key={s.name} className={`a-chip a-chip-${i}${s.ai ? "" : " code"}`}
            style={{ left: chipX(i), top: ROW_Y[i < 4 ? 0 : 1], width: CHIP.w, height: CHIP.h }}>
            <div className="a-glow" />
            <b className="a-name">{s.name}</b>
            <Mark ai={s.ai} />
          </div>
        ))}

        {/* Gate label + captions */}
        <div className="a-gate-lab a-abs" style={{ left: GATE.x - 120, top: GATE.bot + 18 }}>verify.ts</div>
        <div className="a-cap a-cap1 a-abs" style={{ right: 120, top: CACHE.y + 34 }}>
          <div>Quote-checked in code.</div>
          <div className="hl">Never bypassed.</div>
        </div>
        <div className="a-cap a-cap2 a-abs" style={{ right: 120, top: CACHE.y + 34 }}>
          <div>Streams live over SSE.</div>
          <div className="hl">Runs on if you leave.</div>
        </div>

        {/* Results (s0–s2) and the three outputs (s3) */}
        <div className="a-node a-res" style={{ left: OUT.x, top: RES.y, width: OUT.w, height: RES.h }}>
          <div className="a-res-flash" />
          <div className="a-node-t">Results</div>
        </div>
        {[["Web app", "live"], ["Text Bridge", "iMessage"], ["Path Card", "/c/[id]"]].map(([t, s], i) => (
          <div key={t} className={`a-node a-out a-out-${i}`} style={{ left: OUT.x, top: OUTS[i].y, width: OUT.w, height: OUTS[i].h }}>
            <div className="a-out-flash" />
            <div>
              <div className="a-node-t">{t}</div>
              <div className="a-node-s">{s}</div>
            </div>
          </div>
        ))}
        <div className="a-loop-lab a-abs" style={{ left: 1010, top: 246 }}>
          Your taps<span className="mono">POST /know</span>
        </div>

        {/* Cache + providers */}
        <div className="a-cache" style={{ left: SRV.x, top: CACHE.y, width: SRV.w, height: CACHE.h }}>
          One SQLite cache <i>· cached runs replay</i>
        </div>
        {PROVIDERS.map((p, i) => (
          <div key={p} className="a-prov" style={{ left: provX(i), top: PROV.y, width: PROV_W, height: PROV.h }}>{p}</div>
        ))}

        {/* Packets (above everything) */}
        <svg width={1920} height={1080} viewBox="0 0 1920 1080">
          <defs>
            <filter id="a-pkglow" x="-200%" y="-200%" width="500%" height="500%">
              <feGaussianBlur stdDeviation="5" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          {Array.from({ length: 7 }, (_, i) => <circle key={i} className="a-pk" r={10} cx={0} cy={0} fill="var(--purple-soft)" opacity={0} filter="url(#a-pkglow)" />)}
        </svg>
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "architecture", title: "How it's built", steps: 4, dark: true, Slide,
  notes:
    "It's one Next.js server: your Stan link and a goal come in from the web or by iMessage, results come out. " +
    "Inside, a run is eight steps; phase one runs on its own, phase two waits for your taps, and the model drafts almost every step. " +
    "But nothing the model says reaches you without passing verify.ts, plain code that checks the quote is really on the page, and every model call, search and page read goes through one SQLite cache, so runs replay. " +
    "Results stream over SSE as they're found to the web app, Text Bridge and the Path Card, and your taps come straight back into ranking.",
};
export default def;
