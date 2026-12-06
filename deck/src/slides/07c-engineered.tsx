import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, reducedMotion, useStepTimeline } from "../deck/timeline";
import { clipWipe, focus, lineRise, rise, ticker } from "../deck/motion";
import { live } from "../content/numbers";
import { budgetsSecs, evalCorrupt } from "./engineered/facts";
import "./engineered/engineered.css";

// "Built to work live." In end-user terms: the demo won't break, and a fake link can't get through.
// Headline left, one claim per step under it, one visual on the right:
// s0 the live track fails and that line morphs into the saved-run path (the signature move);
// s1 we break a page on purpose and every link that cited it fails; s2 three numbers a creator feels.
// Engineering detail (doctor, tests, eval checks) lives in the script, marked (if asked).

const CAPS = [
  ["A step fails.", "The demo doesn’t."],
  ["We break a page on purpose.", "Every link that cited it fails."],
  ["Fast and cheap enough to run live."],
];

const int = (v: number) => String(Math.round(v));
const one = (v: number) => v.toFixed(1);

// s0 geometry, in the SVG's own pixels (896 x 600, drawn 1:1 inside the card).
const X0 = 64, LIVE_END = 640;
const Y = { live: 170, saved: 380, offline: 540 };
const END = { x: 800, y: Y.saved, r: 40 };
const EL = END.x - END.r;
const FAIL_X = 430;
const SEG = (LIVE_END - X0) / budgetsSecs.length;
const P = {
  live: `M${X0} ${Y.live} H${LIVE_END} C730 ${Y.live} 730 ${END.y} ${EL} ${END.y}`,
  saved: `M${X0} ${Y.saved} H${EL}`,
  offline: `M${X0} ${Y.offline} H560 C660 ${Y.offline} 660 ${END.y} ${EL} ${END.y}`,
  spent: `M${X0} ${Y.live} H${FAIL_X}`,
  // The live track past the failure, and the shape it morphs into: down onto the saved run.
  ahead: `M${FAIL_X} ${Y.live} H${LIVE_END} C730 ${Y.live} 730 ${END.y} ${EL} ${END.y}`,
  rescued: `M${FAIL_X} ${Y.live} C${FAIL_X + 90} ${Y.live} ${FAIL_X + 90} ${Y.saved} ${FAIL_X + 180} ${Y.saved} H${EL}`,
};

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    const q = gsap.utils.selector(root);
    const caps = q(".eng-cap"), panels = q(".eng-panel");
    const rm = reducedMotion();
    // Numbers render their final value in the DOM; with reduced motion the ticker is skipped so a
    // jump to a label (which suppresses onUpdate) still shows them.
    const tick = (sel: string, to: number, at: gsap.Position, fmt: (v: number) => string, duration = 1.4) => {
      if (!rm) q(sel).forEach(el => ticker(tl, el, to, at, { format: fmt, duration }));
    };
    const show = (el: Element, at: gsap.Position) => tl.set(el, { visibility: "visible" }, at);
    const enter = (i: number, at: number) => {
      show(caps[i], at);
      rise(tl, Array.from(caps[i].children), at, { stagger: 0.08 });
      show(panels[i], at);
      clipWipe(tl, panels[i], null, at, { from: "bottom", duration: 1.0 });
      tl.set(panels[i], { clipPath: "none" }, at + 1.0);
    };
    const leave = (i: number, at: gsap.Position) => {
      tl.to([caps[i], panels[i]], { opacity: 0, y: -12, duration: 0.4, ease: "power2.in" }, at)
        .set([caps[i], panels[i]], { visibility: "hidden" });
    };

    // ---- s0: the live track fails; its line morphs into the saved-run path.
    lineRise(tl, q(".eng-h")[0], 0);
    enter(0, 0);
    const t0 = 0.2;
    tl.fromTo(q(".eng-spent"), { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.5, ease: "none" }, t0 + 0.3)
      .from(q(".eng-fail"), { opacity: 0, scale: 0.6, transformOrigin: "50% 50%", duration: 0.4, ease: "expo.out" }, t0 + 0.8)
      .fromTo(q(".eng-ahead"), { opacity: 0 }, { opacity: 1, duration: 0.25, ease: "out" }, t0 + 0.8)
      .to(q(".eng-ahead"), { morphSVG: P.rescued, stroke: "#6355FF", duration: 0.9, ease: "inout" }, t0 + 1.05)
      .to(q(".eng-saved-l"), { fill: "#6355FF", duration: 0.5, ease: "inout" }, t0 + 1.2)
      .to(q(".eng-end-c"), { fill: "#6355FF", stroke: "#6355FF", duration: 0.4, ease: "out" }, t0 + 1.75)
      .fromTo(q(".eng-end .eng-tick"), { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.4, ease: "out" }, t0 + 1.8);
    rise(tl, q(".eng-end-l"), t0 + 1.8, { duration: 0.6 });
    focus(tl, q(".eng-offline"), t0 + 1.2, { opacity: 0.3, blur: 0 });
    tl.addLabel("s0");

    // ---- s1: --corrupt overwrites a page; the links that cited it fail.
    let t = tl.duration();
    leave(0, t);
    t += 0.3;
    enter(1, t);
    rise(tl, q(".eng-p1 .eng-line:not(.bad)"), t + 0.35, { stagger: 0.06, duration: 0.6 });
    rise(tl, q(".eng-p1 .eng-line.bad, .eng-p1 .eng-fail-v"), t + 0.85, { stagger: 0.08, duration: 0.6 });
    focus(tl, q(".eng-p1 .eng-prompt, .eng-p1 .eng-line:not(.bad)"), t + 1.15, { opacity: 0.35, blur: 0 });
    tl.addLabel("s1");

    // ---- s2: three numbers a creator feels.
    t = tl.duration();
    leave(1, t);
    t += 0.3;
    enter(2, t);
    rise(tl, q(".eng-row4"), t + 0.25, { stagger: 0.06 });
    tick(".eng-n60", live.goalToPeopleSecs, t + 0.25, int);
    tick(".eng-n43", live.textBridgeSecs, t + 0.31, one);
    tl.addLabel("s2");
  });

  return (
    <div ref={root} className="slide" style={{ padding: 0 }}>
      <h2 className="eng-h">Built to work <span className="hl">live.</span></h2>
      <div className="eng-caps">
        {CAPS.map(c => (
          <div key={c[0]} className="eng-cap"><div className="eng-say">{c.map(l => <div key={l}>{l}</div>)}</div></div>
        ))}
      </div>
      <div className="eng-stage">
        <Tracks />
        <Corrupt />
        <Measured />
      </div>
    </div>
  );
}

// A URL wraps as one piece onto the next line rather than breaking at its hyphen.
const Out = ({ text }: { text: string }) => {
  const i = text.indexOf("https://");
  return i < 0 ? <>{text}</> : <>{text.slice(0, i)}<span className="url">{text.slice(i)}</span></>;
};

const Tick = ({ size = 26, color = "#B5BCFF" }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden>
    <path className="eng-tick" d="M5 15.5 L12 22 L25 8" fill="none" stroke={color} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function Tracks() {
  const label = (y: number, a: string, b: string, cls = "") => (
    <text x={X0} y={y - 40}><tspan className={`tl ${cls}`}>{a}</tspan>{b && <tspan className="tm" dx={14}>{b}</tspan>}</text>
  );
  return (
    <div className="eng-panel eng-p0" style={{ top: 190 }}>
      <div className="eng-surface">
        <svg className="eng-tracks" width={896} height={600} viewBox="0 0 896 600">
          {label(Y.live, "Live run", "")}
          {label(Y.saved, "Saved run", "", "eng-saved-l")}
          <g className="eng-offline">{label(Y.offline, "Offline replay", "")}</g>
          <g fill="none" strokeLinecap="round">
            <path d={P.live} stroke="#DADDF3" strokeWidth={4} />
            <path d={P.saved} stroke="#DADDF3" strokeWidth={4} />
            <path className="eng-offline" d={P.offline} stroke="#DADDF3" strokeWidth={4} strokeDasharray="2 12" />
            <path className="eng-spent" d={P.spent} stroke="#6355FF" strokeWidth={6} />
            <path className="eng-ahead" d={P.ahead} stroke="#FF5050" strokeWidth={6} />
          </g>
          {budgetsSecs.map((s, i) => (
            <g key={s}>
              {i > 0 && <line x1={X0 + SEG * i} x2={X0 + SEG * i} y1={Y.live - 10} y2={Y.live + 10} stroke="#B5BCFF" strokeWidth={2} />}
              <text className="tb" textAnchor="middle" x={X0 + SEG * (i + 0.5)} y={Y.live + 44}>{s} s</text>
            </g>
          ))}
          <g className="eng-fail" transform={`translate(${FAIL_X} ${Y.live})`}>
            <circle r={18} fill="#FF5050" />
            <path d="M-6 -6 L6 6 M6 -6 L-6 6" stroke="#fff" strokeWidth={3.5} strokeLinecap="round" />
            <text className="xt" textAnchor="middle" y={-32}>error</text>
          </g>
          <g className="eng-end" transform={`translate(${END.x} ${END.y})`}>
            <circle className="eng-end-c" r={END.r} fill="#FFFFFF" stroke="#DADDF3" strokeWidth={4} />
            <g transform="translate(-21 -21) scale(1.4)"><Tick color="#FFFFFF" size={30} /></g>
            <text className="et eng-end-l" textAnchor="middle" y={END.r + 40}>Still on screen</text>
          </g>
        </svg>
      </div>
    </div>
  );
}

function Corrupt() {
  const c = evalCorrupt;
  return (
    <div className="eng-panel eng-p1" style={{ top: 160 }}>
      <div className="eng-term eng-out">
        <div className="eng-prompt"><span className="d">$</span> pnpm eval --corrupt</div>
        <div className="eng-line cm"># overwrite one saved page after the run</div>
        <div className="eng-line warn"><Out text={c.overwrote} /></div>
        <div className="eng-line eng-tbl hd"><span>Check</span><span>checked</span><span>failed</span></div>
        <div className="eng-line eng-tbl"><span>{c.check.name}</span><span>{c.check.checked}</span><span className="red">{c.check.failed}</span></div>
        {c.fails.map(f => <div key={f} className="eng-line bad"><Out text={f} /></div>)}
        <div className="eng-pass bad eng-fail-v">{c.verdict}<div className="ex">{c.exit}</div></div>
      </div>
    </div>
  );
}

function Measured() {
  const rows = [
    { num: <>~<span className="eng-n60">{live.goalToPeopleSecs}</span> s</>, lab: "From goal to people" },
    { num: <><span className="eng-n43">{one(live.textBridgeSecs)}</span> s</>, lab: "From first text to a Path Card" },
    { num: <>3–4¢</>, lab: "To run one search" },
  ];
  return (
    <div className="eng-panel eng-p2" style={{ top: 210 }}>
      {rows.map((r, i) => (
        <div key={i} className="eng-row4">
          <div className="eng-num">{r.num}</div>
          <div className="eng-lab">{r.lab}</div>
        </div>
      ))}
    </div>
  );
}

const def: SlideDef = {
  id: "engineered", title: "Built to work live", section: "Engineering", steps: 3, Slide,
  notes: [
    "[s0] Every step in a run has its own time limit, from 8 to 40 seconds. Past it, the step keeps what it found and the run moves on. If the live run errors, we switch to a saved real run, and behind that is an offline replay that's labelled as an example. (if asked) Every search, page read and text-model call is cached by hash, so a saved run replays exactly. Before we go on stage, pnpm run doctor checks the env, database, disk and the saved run, and makes one tiny live call to each provider; it took a second and a half on the dev laptop.",
    "[s1] So how do we know the AI can't slip a fake link through? We test the tester. Our eval re-checks every link a run would show against its saved page. Here we overwrite one saved page on purpose, and both links that cited it fail, so the run fails. These are example names from our synthetic test world. (if asked) It runs offline on that synthetic world, with 28 checks per goal, on top of 1,533 tests.",
    "[s2] And it's fast enough, and cheap enough, to run live: about a minute from goal to the people who can say yes, 43.3 seconds from first text to a Path Card on a cached run, and three to four cents to run one search from a fresh start. (if asked) The minute is the median of four live runs at once; the cost is model and search spend for one fresh run.",
    "[→ next] Anyone could build the pipeline. What's hard to copy is the trust we've built into it.",
  ].join("\n\n"),
};
export default def;
