import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, reducedMotion, useStepTimeline } from "../deck/timeline";
import { clipWipe, focus, lineRise, rise, ticker } from "../deck/motion";
import { live } from "../content/numbers";
import { budgetsSecs, costCents, doctorLive, doctorLocal, doctorTotalSecs, evalCheckCount, evalCorrupt, tests } from "./engineered/facts";
import "./engineered/engineered.css";

// Backup slide for Q&A (DESIGN.md). Headline left, one statement per step under it, one piece of
// real product surface on the right:
// s0 the doctor's checks tick through; s1 the live track fails and that line morphs into the
// saved-run path (the signature move); s2 real eval output passes, 1,422 tests; s3 the eval's
// --corrupt run fails as it must; s4 three measured numbers, each with its own source.

// One claim per step on the left; the explanation lives in the script (notes).
const CAPS = [
  ["One command checks it all."],
  ["A step fails.", "The demo doesn\u2019t."],
  ["Any hallucinated link fails the eval."],
  ["We break a page on purpose.", "The eval catches it."],
  ["Fast and cheap enough to run live."],
];

const int = (v: number) => String(Math.round(v));
const one = (v: number) => v.toFixed(1);

// s1 geometry, in the SVG's own pixels (896 x 600, drawn 1:1 inside the card).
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

    // ---- s0: headline, then the doctor's checks tick through.
    lineRise(tl, q(".eng-h")[0], 0);
    enter(0, 0);
    tl.fromTo(q(".eng-p0 .eng-tick"), { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.5, ease: "out", stagger: 0.06 }, 0.3);
    doctorLive.forEach((d, i) => tick(`.eng-ms${i}`, d.ms, 0.3 + (doctorLocal.length + i) * 0.06, int, 1.0));
    rise(tl, q(".eng-p0 .eng-foot"), 1.0);
    focus(tl, q(".eng-p0 .eng-prompt, .eng-p0 .eng-row"), 1.2, { opacity: 0.35, blur: 0 });
    tick(".eng-total", doctorTotalSecs, 1.0, one, 0.8);
    tl.addLabel("s0");

    // ---- s1: the live track fails; its line morphs into the saved-run path.
    let t = tl.duration();
    leave(0, t);
    t += 0.3;
    enter(1, t);
    tl.fromTo(q(".eng-spent"), { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.5, ease: "none" }, t + 0.3)
      .from(q(".eng-fail"), { opacity: 0, scale: 0.6, transformOrigin: "50% 50%", duration: 0.4, ease: "expo.out" }, t + 0.8)
      .fromTo(q(".eng-ahead"), { opacity: 0 }, { opacity: 1, duration: 0.25, ease: "out" }, t + 0.8)
      .to(q(".eng-ahead"), { morphSVG: P.rescued, stroke: "#6355FF", duration: 0.9, ease: "inout" }, t + 1.05)
      .to(q(".eng-saved-l"), { fill: "#6355FF", duration: 0.5, ease: "inout" }, t + 1.2)
      .to(q(".eng-end-c"), { fill: "#6355FF", stroke: "#6355FF", duration: 0.4, ease: "out" }, t + 1.75)
      .fromTo(q(".eng-end .eng-tick"), { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.4, ease: "out" }, t + 1.8);
    rise(tl, q(".eng-end-l"), t + 1.8, { duration: 0.6 });
    focus(tl, q(".eng-offline"), t + 1.2, { opacity: 0.3, blur: 0 });
    tl.addLabel("s1");

    // ---- s2: the eval as a diagram (link + page → 28 checks → PASS or FAIL); the test count.
    t = tl.duration();
    leave(1, t);
    t += 0.3;
    enter(2, t);
    rise(tl, q(".eng-p2 .eng-node"), t + 0.35, { stagger: 0.06, duration: 0.7 });
    tl.fromTo(q(".eng-p2 .eng-wire"), { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.7, ease: "inout", stagger: 0.06 }, t + 0.45);
    rise(tl, q(".eng-p2 .eng-tests"), t + 0.35);
    tick(".eng-tests-n", tests.count, t + 0.35, v => Math.round(v).toLocaleString("en-US"), 1.4);
    tl.addLabel("s2");

    // ---- s3: --corrupt overwrites a page; the check fails and the run exits 1.
    t = tl.duration();
    leave(2, t);
    t += 0.3;
    enter(3, t);
    tl.fromTo(q(".eng-c3-tag"), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6, ease: "out" }, t);
    rise(tl, q(".eng-p3 .eng-line:not(.bad)"), t + 0.35, { stagger: 0.06, duration: 0.6 });
    rise(tl, q(".eng-p3 .eng-line.bad, .eng-p3 .eng-fail-v"), t + 0.85, { stagger: 0.08, duration: 0.6 });
    focus(tl, q(".eng-p3 .eng-prompt, .eng-p3 .eng-line:not(.bad)"), t + 1.15, { opacity: 0.35, blur: 0 });
    tl.addLabel("s3");

    // ---- s4: three measured numbers.
    t = tl.duration();
    leave(3, t);
    tl.to(q(".eng-c3-tag"), { autoAlpha: 0, duration: 0.4, ease: "power2.in" }, t);
    t += 0.3;
    enter(4, t);
    rise(tl, q(".eng-row4"), t + 0.25, { stagger: 0.06 });
    tick(".eng-n60", live.goalToPeopleSecs, t + 0.25, int);
    tick(".eng-nlo", costCents.lo, t + 0.31, int);
    tick(".eng-nhi", costCents.hi, t + 0.31, int);
    tick(".eng-n43", live.textBridgeSecs, t + 0.37, one);
    tl.addLabel("s4");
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
        <Doctor />
        <Tracks />
        <Eval />
        <Corrupt />
        <Measured />
      </div>
      <div className="example-tag eng-c3-tag" style={{ visibility: "hidden" }}>Example · names are illustrative</div>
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

function Doctor() {
  return (
    <div className="eng-panel eng-p0" style={{ top: 150 }}>
      <div className="eng-term">
        <div className="eng-prompt"><span className="d">$</span> pnpm run doctor</div>
        {doctorLocal.map(n => <div key={n} className="eng-row"><Tick /><span className="n">{n}</span></div>)}
        {doctorLive.map((d, i) => (
          <div key={d.name} className="eng-row"><Tick /><span className="n">{d.name}</span>
            <span className="ms"><span className={`eng-ms${i}`}>{d.ms}</span> ms</span></div>
        ))}
        <div className="eng-foot"><span className="ok">0 critical failures</span>
          <span className="t"><span className="eng-total">{one(doctorTotalSecs)}</span> s</span></div>
      </div>
      <div className="eng-cap-ui">Timed on the dev laptop, Dec 6.</div>
    </div>
  );
}

function Tracks() {
  const label = (y: number, a: string, b: string, cls = "") => (
    <text x={X0} y={y - 40}><tspan className={`tl ${cls}`}>{a}</tspan>{b && <tspan className="tm" dx={14}>{b}</tspan>}</text>
  );
  return (
    <div className="eng-panel eng-p1" style={{ top: 170 }}>
      <div className="eng-surface">
        <svg className="eng-tracks" width={896} height={600} viewBox="0 0 896 600">
          {label(Y.live, "Live run", "")}
          {label(Y.saved, "Saved run", "a real run, replayed", "eng-saved-l")}
          <g className="eng-offline">{label(Y.offline, "Offline replay", "labelled as an example")}</g>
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
      <div className="eng-cap-ui">Cached by hash, so a saved run replays exactly.</div>
    </div>
  );
}

// The eval's rule as a block diagram: every link a run would show, with its saved page, goes
// through the checks; all backed is PASS, any unbacked link is FAIL and exit 1.
function Eval() {
  const node = (x: number, y: number, w: number, h: number, cls = "") =>
    <rect className={`eng-node ${cls}`} x={x} y={y} width={w} height={h} rx={16} />;
  return (
    <div className="eng-panel eng-p2" style={{ top: 150 }}>
      <div className="eng-surface">
        <svg className="eng-flow" width={896} height={400} viewBox="0 0 896 400">
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path className="eng-wire" d="M282 200 H332 M322 190 L332 200 L322 210" />
            <path className="eng-wire" d="M552 200 C590 200 580 110 620 110 M610 100 L620 110 L610 120" />
            <path className="eng-wire bad" d="M552 200 C590 200 580 290 620 290 M610 280 L620 290 L610 300" />
          </g>
          <g className="eng-node">
            {node(32, 130, 250, 140)}
            <text className="fl" x={157} y={192} textAnchor="middle">Every link</text>
            <text className="fm" x={157} y={228} textAnchor="middle">and its saved page</text>
          </g>
          <g className="eng-node">
            {node(332, 130, 220, 140)}
            <text className="fn" x={442} y={202} textAnchor="middle">{evalCheckCount}</text>
            <text className="fm" x={442} y={240} textAnchor="middle">checks per goal</text>
          </g>
          <g className="eng-node">
            {node(620, 60, 244, 100, "ok")}
            <text className="fl okt" x={742} y={102} textAnchor="middle">PASS</text>
            <text className="fm" x={742} y={136} textAnchor="middle">all backed</text>
          </g>
          <g className="eng-node">
            {node(620, 240, 244, 100, "no")}
            <text className="fl not" x={742} y={282} textAnchor="middle">FAIL, exit 1</text>
            <text className="fm" x={742} y={316} textAnchor="middle">any unbacked link</text>
          </g>
        </svg>
      </div>
      <div className="eng-cap-ui">Offline, on a synthetic world of pages.</div>
      <div className="eng-tests">
        <div className="eng-num eng-tests-n">{tests.count.toLocaleString("en-US")}</div>
        <div><div className="eng-lab">tests, all passing</div><div className="eng-src">{`${tests.files} files · pnpm test, Dec 6`}</div></div>
      </div>
    </div>
  );
}

function Corrupt() {
  const c = evalCorrupt;
  return (
    <div className="eng-panel eng-p3" style={{ top: 150 }}>
      <div className="eng-term eng-out">
        <div className="eng-prompt"><span className="d">$</span> pnpm eval --corrupt --no-report</div>
        <div className="eng-line cm"># overwrite one saved page after the run</div>
        <div className="eng-line warn"><Out text={c.overwrote} /></div>
        <div className="eng-line eng-tbl hd"><span>Check</span><span>checked</span><span>failed</span></div>
        <div className="eng-line eng-tbl"><span>{c.check.name}</span><span>{c.check.checked}</span><span className="red">{c.check.failed}</span></div>
        {c.fails.map(f => <div key={f} className="eng-line bad"><Out text={f} /></div>)}
        <div className="eng-pass bad eng-fail-v">{c.verdict}<div className="ex">{c.exit}</div></div>
      </div>
      <div className="eng-cap-ui">Real output, Dec 6.</div>
    </div>
  );
}

function Measured() {
  const rows = [
    { num: <>~<span className="eng-n60">{live.goalToPeopleSecs}</span> s</>, lab: "Goal to people", src: "Median of 4 live runs, all at once" },
    { num: <><span className="eng-nlo">{costCents.lo}</span>–<span className="eng-nhi">{costCents.hi}</span>¢</>, lab: "Per run", src: "3–4¢ a run · measured Dec 5, on live runs" },
    { num: <><span className="eng-n43">{one(live.textBridgeSecs)}</span> s</>, lab: "First text to Path Card", src: "Simulated phone, cached run" },
  ];
  return (
    <div className="eng-panel eng-p4" style={{ top: 170 }}>
      {rows.map((r, i) => (
        <div key={i} className="eng-row4">
          <div className="eng-num">{r.num}</div>
          <div><div className="eng-lab">{r.lab}</div><div className="eng-src">{r.src}</div></div>
        </div>
      ))}
    </div>
  );
}

const def: SlideDef = {
  id: "engineered", title: "Built to work live", section: "Engineering", steps: 5, Slide,
  notes: [
    "[s0] Before we go on stage, one command, pnpm run doctor, checks the env, the database, the disk and our saved demo run, and makes one tiny live call to search and to each model. On the dev laptop the whole thing took a second and a half, and it exits with an error if anything critical fails.",
    "[s1] Every step in a run has its own time limit, from 8 to 40 seconds. Past it, the step keeps what it found and the run moves on. If the live run errors, we switch to a saved real run, and every search, page read and text-model call is cached by hash, so it replays exactly. Behind that is an offline replay that's labelled as an example.",
    "[s2] Trust comes from the eval. It runs offline on a synthetic world of pages, re-checks every link a run would show against its saved page with 28 checks per goal, and fails on any hallucinated link. In this run it caught a link the model made up. On top of that: 1,422 tests in 112 files, all passing.",
    "[s3] And we test the tester. With --corrupt, the eval overwrites one saved page after the run. Both links that cited that page fail, and the run exits with code 1. The names here are the synthetic fixture's.",
    "[s4] It's also fast and cheap enough to run live. About 60 seconds from goal to people, the median of four live runs at once. Three to four cents a run, measured on live runs on December 5th. And 43.3 seconds from first text to Path Card, on a simulated phone with a cached run.",
    "[\u2192 next] Anyone could build the pipeline. What's hard to copy is the trust we've built into it.",
  ].join("\n\n"),
};
export default def;
