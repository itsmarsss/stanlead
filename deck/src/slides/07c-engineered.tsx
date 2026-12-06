import { useEffect, useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, reducedMotion, SplitText, useGSAP, useStepTimeline } from "../deck/timeline";
import { live } from "../content/numbers";
import { budgetsSecs, costCents, doctorLive, doctorLocal, doctorTotalSecs, evalCorrupt, evalPass, tests } from "./engineered/facts";
import "./engineered/engineered.css";

// Backup slide for Q&A. The headline stays on the left; each click swaps one idea in:
// s0 the doctor preflight ticks through, s1 a live run fails and the packet reroutes to the
// saved run, s2 the real eval output passes and the test count climbs, s3 the eval's --corrupt
// run fails as it must, s4 three measured tiles, each with its own source.

const CAPS = [
  { idx: "01 · Preflight", say: <>One command checks it all<br />before we walk on.</>,
    sub: <><code>pnpm run doctor</code> exits 1 if anything critical fails.</> },
  { idx: "02 · Safety net", say: <>Every step has a time limit,<br />and a fallback behind it.</>,
    sub: <>Over its limit, a step keeps what it found and the run moves on.</> },
  { idx: "03 · Proof", say: <>Any hallucinated link<br />fails the eval.</>,
    sub: <>Runs offline on a synthetic world of pages.</> },
  { idx: "04 · Proof, tested", say: <>We corrupt a page.<br />The eval must catch it.</>,
    sub: <>On purpose. It does: both links that cited the page fail, and the run exits 1.</> },
  { idx: "05 · Measured", say: <>Fast and cheap enough<br />to run live, in front of you.</>,
    sub: <>Each number carries its own source.</> },
];

// Counter proxies, drawn every frame (a reduced-motion jump sets values without callbacks).
type Key = "d0" | "d1" | "d2" | "d3" | "d4" | "total" | "tests" | "failed" | "t60" | "clo" | "chi" | "t43";
const int = (v: number) => String(Math.round(v));
const FMT: Record<Key, (v: number) => string> = {
  d0: int, d1: int, d2: int, d3: int, d4: int, failed: int,
  total: v => v.toFixed(1), tests: v => Math.round(v).toLocaleString("en-US"), t60: v => String(Math.round(v)),
  clo: v => String(Math.round(v)), chi: v => String(Math.round(v)), t43: v => v.toFixed(1),
};
const N = ({ k }: { k: Key }) => <span data-k={k}>0</span>;

const Tick = ({ size = 30, color = "var(--mint)" }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden>
    <path className="eng-tick" d="M5 15.5 L12 22 L25 8" fill="none" stroke={color} strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// s1 geometry, in the SVG's own pixels (860 x 760, drawn 1:1 inside a card).
const X0 = 50;
const Y = { live: 165, cached: 470, mock: 690 };
const END = { x: 760, y: 470, r: 52 };
const EL = END.x - END.r;                      // where tracks meet the end node
const BRANCH_X = 460, FAIL_X = 500;
const PILLS = [116, 256, 396, 590];
const P = {
  live: `M${X0} ${Y.live} H650 C730 ${Y.live} 660 ${END.y} ${EL} ${END.y}`,
  cached: `M${X0} ${Y.cached} H${EL}`,
  mock: `M${X0} ${Y.mock} H560 C660 ${Y.mock} 640 ${END.y} ${EL} ${END.y}`,
  reroute: `M${X0} ${Y.live} H${BRANCH_X} C${BRANCH_X + 80} ${Y.live} ${BRANCH_X + 80} ${Y.cached} ${BRANCH_X + 160} ${Y.cached} H${EL - 6}`,
};

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  const vals = useRef<Record<Key, number>>({ d0: 0, d1: 0, d2: 0, d3: 0, d4: 0, total: 0, tests: 0, failed: 0, t60: 0, clo: 0, chi: 0, t43: 0 }).current;

  // Idle loops live in their own context, outside the step timeline.
  useGSAP(() => {
    if (reducedMotion()) return;
    gsap.to(".eng-halo", { scale: 1.5, opacity: 0, transformOrigin: "50% 50%", duration: 1.4, ease: "power1.out", repeat: -1 });
  }, { scope: root });

  useEffect(() => {
    const last: Partial<Record<Key, string>> = {};
    const draw = () => {
      const el = root.current;
      if (!el) return;
      for (const k of Object.keys(FMT) as Key[]) {
        const s = String(FMT[k](vals[k]));
        if (s === last[k]) continue;
        last[k] = s;
        el.querySelectorAll(`[data-k="${k}"]`).forEach(n => { n.textContent = s; });
      }
    };
    gsap.ticker.add(draw);
    return () => gsap.ticker.remove(draw);
  }, [vals]);

  useStepTimeline(root, step, tl => {
    const q = gsap.utils.selector(root);
    const one = <T extends Element = HTMLElement>(s: string) => q(s)[0] as unknown as T;
    const caps = q(".eng-cap"), bars = q(".eng-bar i"), panels = q(".eng-panel");
    (Object.keys(FMT) as Key[]).forEach(k => { vals[k] = 0; });

    const capIn = (i: number, at: number | string) => {
      tl.fromTo(caps[i], { autoAlpha: 0, y: 28 }, { autoAlpha: 1, y: 0, duration: 0.6 }, at)
        .to(bars[i], { scaleX: 1, duration: 0.6, ease: "power2.inOut" }, at);
    };
    const swap = (from: number, to: number) => {
      tl.to(caps[from], { autoAlpha: 0, y: -22, duration: 0.3, ease: "power2.in" })
        .to(panels[from], { autoAlpha: 0, y: -36, scale: 0.98, duration: 0.35, ease: "power2.in" }, "<")
        .to(bars[from], { opacity: 0.35, duration: 0.3 }, "<");
      capIn(to, ">-0.05");
      tl.fromTo(panels[to], { autoAlpha: 0, y: 50 }, { autoAlpha: 1, y: 0, duration: 0.7 }, "<");
    };

    // ---- Entrance + s0: the doctor.
    const split = SplitText.create(q(".eng-h"), { type: "lines,words", mask: "lines" });
    tl.from(q(".eng-k"), { y: 20, autoAlpha: 0, duration: 0.5 }, 0)
      .from(split.words, { yPercent: 115, duration: 0.8, stagger: 0.06, ease: "power4.out" }, 0.05)
      .from(q(".eng-bar"), { autoAlpha: 0, x: -12, stagger: 0.05, duration: 0.4 }, 0.3);
    capIn(0, 0.4);
    tl.fromTo(panels[0], { autoAlpha: 0, y: 60, scale: 0.97 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.7 }, 0.1)
      .from(q(".eng-p0 .eng-prompt .c"), { autoAlpha: 0, duration: 0.01, stagger: 0.012 }, 0.3);
    const rows0 = q(".eng-p0 .eng-row, .eng-p0 .eng-div");
    tl.from(rows0, { autoAlpha: 0, x: -14, duration: 0.25, stagger: 0.05 }, 0.5)
      .fromTo(q(".eng-p0 .eng-tick"), { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.25, stagger: 0.05, ease: "power2.out" }, 0.55);
    doctorLive.forEach((d, i) => tl.to(vals, { [`d${i}`]: d.ms, duration: 0.4, ease: "power2.out" }, 0.55 + (doctorLocal.length + 1 + i) * 0.05));
    tl.from(q(".eng-p0 .eng-foot"), { autoAlpha: 0, y: 10, duration: 0.3 }, 1.0)
      .to(vals, { total: doctorTotalSecs, duration: 0.4, ease: "power2.out" }, "<")
      .addLabel("s0");

    // ---- s1: the safety net. A live run fails; the packet reroutes to the cached run.
    swap(0, 1);
    const reroute = one<SVGPathElement>(".eng-reroute");
    const L = reroute.getTotalLength();
    const DUR = 1.25, t0 = tl.duration() - 0.35;
    tl.fromTo(q(".eng-base"), { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.6, stagger: 0.1, ease: "power2.inOut" }, t0 - 0.4)
      .from(q(".eng-pill"), { scale: 0, transformOrigin: "50% 50%", stagger: 0.05, duration: 0.4, ease: "back.out(2.4)" }, t0 - 0.2)
      .fromTo(q(".eng-packet"), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.15 }, t0)
      .fromTo(q(".eng-packet"), { motionPath: { path: reroute, align: reroute, alignOrigin: [0.5, 0.5], start: 0, end: 0 } },
        { motionPath: { path: reroute, align: reroute, alignOrigin: [0.5, 0.5], start: 0, end: 1 }, duration: DUR, ease: "none" }, t0)
      .fromTo(reroute, { drawSVG: "0%" }, { drawSVG: "100%", duration: DUR, ease: "none" }, t0);
    PILLS.slice(0, 3).forEach((x, i) => tl.to(q(".eng-pill rect")[i], { fill: "#EBEDFF", stroke: "#6355FF", duration: 0.2 }, t0 + ((x - X0) / L) * DUR));
    const tFail = t0 + ((BRANCH_X - X0) / L) * DUR;
    tl.from(q(".eng-fail"), { scale: 0, transformOrigin: "50% 50%", duration: 0.45, ease: "back.out(3)" }, tFail)
      .to(q(".eng-pill")[3], { opacity: 0.3, duration: 0.3 }, tFail)
      .to(q(".eng-lbl-cached"), { fill: "#6355FF", duration: 0.3 }, tFail + 0.2)
      .to(q(".eng-end-c"), { fill: "#6355FF", stroke: "#6355FF", duration: 0.3 }, t0 + DUR - 0.05)
      .fromTo(q(".eng-end .eng-tick"), { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.35 }, t0 + DUR)
      .from(q(".eng-arrow"), { autoAlpha: 0, x: -16, duration: 0.3, ease: "back.out(2)" }, t0 + DUR - 0.1)
      .from(q(".eng-end-l"), { autoAlpha: 0, y: 12, duration: 0.4 }, t0 + DUR)
      .fromTo(q(".eng-end-c"), { scale: 1 }, { scale: 1.12, transformOrigin: "50% 50%", duration: 0.18, yoyo: true, repeat: 1, ease: "power2.out" }, t0 + DUR)
      .to(q(".eng-packet"), { autoAlpha: 0, duration: 0.2 }, t0 + DUR)
      .addLabel("s1");

    // ---- s2: the real eval output prints and passes, then the test count.
    swap(1, 2);
    const t2 = tl.duration() - 0.3;
    tl.from(q(".eng-p2 .eng-prompt .c"), { autoAlpha: 0, duration: 0.01, stagger: 0.02 }, t2)
      .from(q(".eng-p2 .eng-line"), { autoAlpha: 0, x: -14, duration: 0.3, stagger: 0.12 }, t2 + 0.4)
      .from(q(".eng-p2 .eng-pass"), { autoAlpha: 0, y: 8, duration: 0.35 }, ">-0.05")
      .from(q(".eng-tests"), { autoAlpha: 0, y: 30, duration: 0.6 }, t2 + 0.3)
      .to(vals, { tests: tests.count, duration: 1.1, ease: "power3.out" }, t2 + 0.35)
      .addLabel("s2");

    // ---- s3: --corrupt overwrites a page; the check fails and the run exits 1.
    swap(2, 3);
    const t3 = tl.duration() - 0.3;
    tl.fromTo(q(".eng-c3-tag"), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, t3)
      .from(q(".eng-p3 .eng-prompt .c"), { autoAlpha: 0, duration: 0.01, stagger: 0.008 }, t3)
      .from(q(".eng-p3 .eng-line"), { autoAlpha: 0, x: -14, duration: 0.25, stagger: 0.09 }, t3 + 0.3)
      .to(vals, { failed: evalCorrupt.check.failed, duration: 0.3, ease: "none" }, t3 + 0.6)
      .from(q(".eng-p3 .eng-fail-v"), { autoAlpha: 0, y: 8, duration: 0.3 }, t3 + 0.95)
      .fromTo(q(".eng-p3 .eng-term"), { x: 0 }, { keyframes: { x: [0, -10, 9, -6, 4, 0] }, duration: 0.4, ease: "none" }, "<")
      .addLabel("s3");

    // ---- s4: three measured tiles count up.
    swap(3, 4);
    const t4 = tl.duration() - 0.4;
    tl.to(q(".eng-c3-tag"), { autoAlpha: 0, duration: 0.3 }, t4 - 0.3)
      .from(q(".eng-tile"), { autoAlpha: 0, y: 40, duration: 0.6, stagger: 0.12 }, t4)
      .to(vals, { t60: live.goalToPeopleSecs, duration: 0.9, ease: "power2.out" }, t4 + 0.1)
      .to(vals, { clo: costCents.lo, chi: costCents.hi, duration: 0.9, ease: "power2.out" }, t4 + 0.22)
      .to(vals, { t43: live.textBridgeSecs, duration: 0.9, ease: "power2.out" }, t4 + 0.34)
      .addLabel("s4");
  });

  return (
    <div ref={root} className="slide" style={{ padding: 0 }}>
      <div className="eng-left">
        <div className="kicker eng-k">Engineering</div>
        <h2 className="h2 eng-h">Built to work<br /><span className="hl">live.</span></h2>
      </div>
      <div className="eng-rail">{CAPS.map((_, i) => <div key={i} className="eng-bar"><i /></div>)}</div>
      <div className="eng-caps">
        {CAPS.map(c => (
          <div key={c.idx} className="eng-cap">
            <div className="eng-idx">{c.idx}</div>
            <div className="eng-say">{c.say}</div>
            <div className="eng-sub">{c.sub}</div>
          </div>
        ))}
      </div>

      <div className="eng-stage">
        <div className="eng-glow" />
        <Doctor />
        <Tracks />
        <Eval />
        <Corrupt />
        <Tiles />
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

const Chars =({ text }: { text: string }) => <>{[...text].map((ch, i) => <span key={i} className="c">{ch}</span>)}</>;

function Doctor() {
  return (
    <div className="eng-panel eng-p0" style={{ top: 102 }}>
      <div className="eng-float">
        <div className="eng-term">
          <div className="eng-dots"><b /><b /><b /><span>preflight</span></div>
          <div className="eng-prompt"><span className="d">$</span><span><Chars text="pnpm run doctor" /></span></div>
          {doctorLocal.map(n => <div key={n} className="eng-row"><Tick /><span className="n">{n}</span></div>)}
          <div className="eng-div">one tiny live call each</div>
          {doctorLive.map((d, i) => (
            <div key={d.name} className="eng-row"><Tick /><span className="n">{d.name}</span>
              <span className="ms"><N k={`d${i}` as Key} /><span className="u">ms</span></span></div>
          ))}
          <div className="eng-foot"><span className="ok">0 critical failures · ready</span>
            <span className="t"><N k="total" /><span className="u">s</span></span></div>
        </div>
      </div>
    </div>
  );
}

function Tracks() {
  const label = (y: number, a: string, b: string, cls = "") => (
    <text x={X0} y={y - 52}><tspan className={`tl ${cls}`}>{a}</tspan><tspan className="tm" dx={16}>{b}</tspan></text>
  );
  return (
    <div className="eng-panel eng-p1" style={{ top: 84 }}>
      <div className="card eng-trackcard">
        <svg className="eng-tracks" width={860} height={760} viewBox="0 0 860 760">
          {label(Y.live, "Live run", "each step on a timer")}
          {label(Y.cached, "Saved run", "a real run, replayed", "eng-lbl-cached")}
          {label(Y.mock, "Offline replay", "labelled as an example")}
          <g fill="none" strokeLinecap="round">
            <path className="eng-base" d={P.live} stroke="#B5BCFF" strokeWidth={8} />
            <path className="eng-base" d={P.cached} stroke="#B5BCFF" strokeWidth={8} />
            <path className="eng-base" d={P.mock} stroke="#B5BCFF" strokeWidth={8} strokeDasharray="2 16" />
            <path className="eng-reroute" d={P.reroute} stroke="#6355FF" strokeWidth={12} />
          </g>
          <path className="eng-arrow" d={`M${EL - 30} ${END.y - 22} L${EL - 4} ${END.y} L${EL - 30} ${END.y + 22}`}
            fill="none" stroke="#6355FF" strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
          {PILLS.map((x, i) => (
            <g key={x} className="eng-pill" transform={`translate(${x} ${Y.live})`}>
              <rect x={-58} y={-30} width={116} height={60} rx={30} fill="#FFFFFF" stroke="#B5BCFF" strokeWidth={4} />
              <text className="pt" textAnchor="middle" y={11}>{budgetsSecs[i]} s</text>
            </g>
          ))}
          <g className="eng-fail" transform={`translate(${FAIL_X} ${Y.live})`}>
            <circle r={32} fill="#FF5050" />
            <path d="M-11 -11 L11 11 M11 -11 L-11 11" stroke="#fff" strokeWidth={6} strokeLinecap="round" />
            <text className="xt" x={26} y={74}>error</text>
          </g>
          <g className="eng-end" transform={`translate(${END.x} ${END.y})`}>
            <circle className="eng-end-c" r={END.r} fill="#FFFFFF" stroke="#B5BCFF" strokeWidth={5} />
            <g transform="translate(-30 -30) scale(2)"><Tick color="#FFFFFF" /></g>
            <text className="et eng-end-l" textAnchor="middle" y={END.r + 46}><tspan x={0}>still on</tspan><tspan x={0} dy={38}>screen</tspan></text>
          </g>
          <g className="eng-packet">
            <circle className="eng-halo" r={20} fill="#6355FF" opacity={0.35} />
            <circle r={18} fill="#6355FF" stroke="#FFFFFF" strokeWidth={5} />
          </g>
        </svg>
      </div>
    </div>
  );
}

function Eval() {
  return (
    <div className="eng-panel eng-p2" style={{ top: 70 }}>
      <div className="eng-term eng-out">
        <div className="eng-dots"><b /><b /><b /><span>real output · Dec 6</span></div>
        <div className="eng-prompt"><span className="d">$</span><span><Chars text="pnpm eval --no-report" /></span></div>
        <div className="eng-line cm"># offline: fake world, fake network, free</div>
        <div className="eng-line">{evalPass.caught[0]}</div>
        <div className="eng-line warn"><Out text={evalPass.caught[1]} /></div>
        <div className="eng-line">{evalPass.summary}</div>
        <div className="eng-pass">{evalPass.verdict}</div>
      </div>
      <div className="eng-tests">
        <div className="eng-big"><N k="tests" /></div>
        <div><div className="eng-tests-l">tests,<br />all passing</div><div className="eng-tests-s">{`${tests.files} files · pnpm test, Dec 6`}</div></div>
      </div>
    </div>
  );
}

function Corrupt() {
  const c = evalCorrupt;
  return (
    <div className="eng-panel eng-p3" style={{ top: 64 }}>
      <div className="eng-term eng-out">
        <div className="eng-dots"><b /><b /><b /><span>real output · Dec 6</span></div>
        <div className="eng-prompt"><span className="d">$</span><span><Chars text="pnpm eval --corrupt --no-report" /></span></div>
        <div className="eng-line cm"># overwrite one saved page after the run</div>
        <div className="eng-line warn"><Out text={c.overwrote} /></div>
        <div className="eng-line eng-tbl hd"><span>Check</span><span>checked</span><span>failed</span></div>
        <div className="eng-line eng-tbl"><span>{c.check.name}</span><span>{c.check.checked}</span><span className="bad"><N k="failed" /></span></div>
        {c.fails.map(f => <div key={f} className="eng-line bad"><Out text={f} /></div>)}
        <div className="eng-pass bad eng-fail-v">{c.verdict}<div className="ex">{c.exit}</div></div>
      </div>
    </div>
  );
}

function Tiles() {
  const tiles = [
    { num: <>~<N k="t60" /><span className="u">s</span></>, lab: <>Goal <span className="arr">→</span> people</>, src: <>median of 4 live runs,<br />all at once</> },
    { num: <><N k="clo" />–<N k="chi" /><span className="u">¢</span></>, lab: <>Per run</>, src: <>3–4¢ a run · measured Dec 5<br />on live runs</> },
    { num: <><N k="t43" /><span className="u">s</span></>, lab: <>Text <span className="arr">→</span> Path Card</>, src: <>first text to card link<br />simulated phone, cached run</> },
  ];
  return (
    <div className="eng-panel eng-p4" style={{ top: 84, height: 760 }}>
      {tiles.map((t, i) => (
        <div key={i} className="eng-tile card" style={{ top: i * 262 }}>
          <div className="num">{t.num}</div>
          <div><div className="lab">{t.lab}</div><div className="src">{t.src}</div></div>
        </div>
      ))}
    </div>
  );
}

const def: SlideDef = {
  id: "engineered", title: "Built to work live (backup)", section: "Engineering", backup: true, steps: 5, Slide,
  notes: "Backup for Q&A. Doctor: pnpm run doctor checks env, database, disk and the pinned run, and makes one tiny live call to each provider: 1.5 s on the dev laptop, exit 1 on any critical failure. "
    + "Safety net: every step has its own time limit and keeps what it found when it runs out; if the live run errors, we switch to a saved real run, then an offline replay labelled as an example. "
    + "Proof: the offline eval re-checks every link against its page and fails on any hallucinated link (that run caught a made-up link the model invented); 1,041 tests in 76 files, all passing. "
    + "Then the strongest part: --corrupt overwrites a page on purpose, both links that cited it fail, and the run exits 1. Measured: about 60 s goal to people (live, median of 4 at once), 3–4 cents a run (live, Dec 5), 43.3 s by text on a simulated phone with a cached run.",
};
export default def;
