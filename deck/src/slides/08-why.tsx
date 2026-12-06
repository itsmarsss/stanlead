import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, Flip, useStepTimeline } from "../deck/timeline";
import { lineRise, rise, ticker } from "../deck/motion";
import { live } from "../content/numbers";

// The moat, as a typographic slide. s0: the claim and four numbered statements, revealed together.
// s1: "Checked, and counted." grows into the focus point (Flip.fit onto an invisible slot) while
// the others step back, and its numbers count in.
//
// Facts, each checked in the repo (Dec 6):
//   Built on Stan: parseStorefront + storeOwner (lib/handles.ts), store bio and product
//     descriptions as writing samples (samplesOf / storeSamples, lib/steps/1-profile.ts),
//     pickBookingUrl (lib/handles.ts); D44: the parse was tried on three real stores.
//   Live misses: D30 (namesakes), D35 follow-up (a doctor sharing a founder's name), D42 (team
//     roster lines read as links).
//   Counted: 41 LintRule values (lib/messages.lint.ts); 28 checks the eval prints per goal (eval/checks.ts result rows), all
//     run (24 in outputChecks + checkTargetView + checkExpected); 35 decision entries D14–D49 in
//     dev/DECISIONS.md (D36 unused, the D28 template excluded); eval/ --corrupt.
//   Private: README § Privacy, lib/fetchPage.ts (never requests linkedin.com), D31 brokers in
//     lib/search.ts, lib/memory.ts (untap forgets).

const TESTS = live.tests;
const COUNTS = { lintRules: 41, evalChecks: 28, decisions: 35 };

type Item = { title: string; line: string };
const ITEMS: Item[] = [
  { title: "Built on Stan.",
    line: "Reads what she sells and who it's for from her Stan Store, checks the store is hers, writes from her Stan bio and product descriptions, and sends the brand to her Stan page." },
  { title: "A trust layer built from live misses.",
    line: "Our rules came from live misses: a namesake's page, a doctor who shares a founder's name, a team roster read as friendships." },
  { title: "Checked, and counted.",
    line: "Our eval re-checks every link a run would show against its saved page. Corrupt one page and it fails." },
  { title: "Private by design.",
    line: "Nothing to import to get started. No logins. Never sends for you. LinkedIn: only what a search engine shows, never the page. People-data brokers blocked in code." },
];
const FOCUS = 2;   // the statement that grows at s1

// 12-column grid between x 144 and 1776 (col 114, gutter 24).
const COL = 114, GUT = 24, span = (n: number) => n * COL + (n - 1) * GUT, at = (c: number) => 144 + c * (COL + GUT);
const CELL_W = span(6) - GUT, ROW_TOP = [356, 660];
const cell = (i: number) => ({ left: at((i % 2) * 6), top: ROW_TOP[Math.floor(i / 2)], width: CELL_W });
const GROW = 1.4, FOCUS_AT = { left: 144, top: 322 };

const STATS = [
  { v: COUNTS.lintRules, label: "writing rules on every message" },
  { v: COUNTS.evalChecks, label: "checks on every saved run" },
  { v: COUNTS.decisions, label: "decisions logged" },
];

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    const q = gsap.utils.selector(root);
    const block = q(".m-block")[FOCUS] as HTMLElement;
    const slot = q(".m-slot")[0] as HTMLElement;
    // The slot is the block at 1.4x, so Flip.fit gives one uniform scale and a move.
    gsap.set(slot, { width: block.offsetWidth * GROW, height: block.offsetHeight * GROW });
    const grow = Flip.fit(block, slot, { getVars: true }) as gsap.TweenVars;

    // s0: the claim, then the four statements together (items staggered 0.06).
    lineRise(tl, q(".m-head")[0], 0);
    rise(tl, q(".m-item"), 0.15, { duration: 0.9, stagger: 0.06 });
    tl.fromTo(q(".m-rule"), { scaleX: 0 }, { scaleX: 1, duration: 1.0, ease: "out", stagger: 0.06 }, 0.15);
    tl.addLabel("s0");

    // s1: the others clear, the focus statement grows into place, its numbers count in.
    const others = q(".m-item").filter((_, i) => i !== FOCUS);
    tl.to([...others, ...q(".m-rule"), q(".m-num")[FOCUS]], { opacity: 0, y: -12, duration: 0.4, ease: "power2.in" }, "s0")
      .to(block, { ...grow, duration: 0.9, ease: "inout" }, "s0+=0.1");
    rise(tl, q(".m-stat"), "s0+=0.55", { duration: 0.9, stagger: 0.06 });
    const nums = q(".m-n") as HTMLElement[];
    ticker(tl, nums[0], parseInt(TESTS.replace(/,/g, ""), 10), "s0+=0.55", { duration: 1.2 });
    STATS.forEach((s, i) => ticker(tl, nums[i + 1], s.v, "s0+=0.55", { duration: 1.2 }));
    tl.addLabel("s1");
  });

  return (
    <div ref={root} className="slide">
      <h2 className="m-head" style={{ position: "absolute", left: 144, top: 150, fontSize: 104, fontWeight: 700,
        letterSpacing: "-.035em", lineHeight: 0.98, color: "var(--navy)", whiteSpace: "nowrap" }}>
        Hard to copy. <span style={{ color: "var(--purple)" }}>Easy to trust.</span>
      </h2>

      {ITEMS.map((it, i) => (
        <div key={i} className="m-item" style={{ position: "absolute", ...cell(i) }}>
          <div className="m-rule" style={{ height: 1, background: "rgb(19 31 96 / .14)", transformOrigin: "0 50%" }} />
          <div className="m-num" style={{ marginTop: 22, fontSize: 24, fontWeight: 500, color: "var(--muted)",
            fontVariantNumeric: "tabular-nums" }}>{String(i + 1).padStart(2, "0")}</div>
          <div className="m-block" style={{ marginTop: 10, width: 720, transformOrigin: "0 0" }}>
            <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: "-.02em", lineHeight: 1.15, color: "var(--navy)" }}>{it.title}</div>
            <p style={{ marginTop: 12, fontSize: 26, lineHeight: 1.4, fontWeight: 500, color: "var(--muted)" }}>{it.line}</p>
          </div>
        </div>
      ))}
      <div className="m-slot" aria-hidden style={{ position: "absolute", ...FOCUS_AT, visibility: "hidden" }} />

      {/* s1: the numbers behind "Checked, and counted." */}
      <div className="m-stat" style={{ position: "absolute", left: 144, top: 560 }}>
        <div className="m-n" style={{ fontSize: 168, fontWeight: 700, letterSpacing: "-.04em", lineHeight: 1, color: "var(--navy)",
          fontVariantNumeric: "tabular-nums" }}>{TESTS}</div>
        <div style={{ marginTop: 16, fontSize: 24, fontWeight: 500, color: "var(--muted)" }}>tests, all passing</div>
      </div>
      {STATS.map((s, i) => (
        <div key={i} className="m-stat" style={{ position: "absolute", left: at(6 + i * 2), top: 619, width: span(2) }}>
          <div className="m-n" style={{ fontSize: 96, fontWeight: 700, letterSpacing: "-.035em", lineHeight: 1, color: "var(--navy)",
            fontVariantNumeric: "tabular-nums" }}>{s.v}</div>
          <div style={{ marginTop: 26, fontSize: 24, lineHeight: 1.3, fontWeight: 500, color: "var(--muted)" }}>{s.label}</div>
        </div>
      ))}
    </div>
  );
}

const def: SlideDef = {
  id: "moat", title: "Why it's hard to copy", section: "Why it's hard to copy", steps: 2, Slide,
  notes: [
    "s0: Hard to copy, easy to trust. First, it's built on Stan: it reads what she sells and who it's for from her Stan Store, checks the store is really hers, writes from her own bio and product descriptions, and opens her Stan page for the brand. The AI researches, ranks and writes; code is the referee. Its rules came from live misses: a namesake's page, a doctor who shares a founder's name, a team roster read as friendships. And it's private: nothing to import, no logins, it never sends for you, it never opens LinkedIn pages, and people-data brokers are blocked.",
    `s1: And it's checked and counted. Our eval re-checks every link a run would show against its saved page; corrupt one page on purpose and it fails. ${TESTS} tests, all passing. ${COUNTS.lintRules} writing rules on every message, ${COUNTS.evalChecks} checks on every saved run, ${COUNTS.decisions} decisions logged. (Memory is per user; untap someone to forget them.)`,
  ].join("\n"),
};
export default def;
