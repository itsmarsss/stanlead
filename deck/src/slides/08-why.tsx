import { useRef, type ComponentType } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, Flip, useStepTimeline } from "../deck/timeline";
import { lineRise, rise } from "../deck/motion";
import { IconAudit, IconLayers, IconShield, IconStore } from "./why/Icons";
import { live } from "../content/numbers";

// The moat: "Hard to copy. Easy to trust." s0 lands the claim; s1–s4 bring one reason each as
// the large card on the left. Signature: when the next reason arrives, the current card Flips
// into a compact row on the right (Flip.fit onto an invisible slot, width/height only, so the
// card never scales and its type never wobble). Built once into the step timeline, so it
// scrubs both ways. Facts: dev/DECISIONS.md D30, D35 follow-up, D42, D31, D44 (+ D19
// writing-samples follow-up); eval/ --corrupt; lib/fetchPage.ts, lib/search.ts, lib/memory.ts,
// lib/handles.ts pickBookingUrl; README § Privacy.

const TESTS = live.tests;

type Card = { title: string; short: string; body: string; caption?: string; Icon: ComponentType };

const CARDS: Card[] = [
  { title: "A trust layer built from real failures.", short: "Every rule came from a live miss", Icon: IconLayers,
    body: "A namesake's page. A cardiologist, “Dr. Marcus Chen”, matched to a founder. A team roster read as friendships. Each is now a check in code." },
  { title: "An audit that proves it.", short: "Every shown link re-checked", Icon: IconAudit,
    body: "A separate checker re-derives every link we show from the saved page. A page corrupted on purpose must fail.",
    caption: `${TESTS} tests, all passing` },
  { title: "Private by design.", short: "No logins, never sends for you", Icon: IconShield,
    body: "No logins, and it never sends for you. It never opens LinkedIn pages, and people-data brokers are blocked in code. Untap someone and they're forgotten." },
  { title: "Built on Stan.", short: "Her store, her voice, her booking page", Icon: IconStore,
    body: "Reads what she sells and who buys it from her Stan Store, writes in the voice of her Stan bio, and sends the brand to her Stan page to book." },
];

// Geometry: 12-column grid between x 144 and 1776 (col 114, gutter 24). Card = cols 1–7,
// rows = cols 8–12.
const COL = 114, GUT = 24, col = (n: number) => n * COL + (n - 1) * GUT;
const TOP = 316, H = 640;
const FEAT = { left: 144, top: TOP, width: col(7), height: H };
const ROWS = CARDS.length - 1, ROW_GAP = 16, ROW_H = (H - ROW_GAP * (ROWS - 1)) / ROWS;
const slot = (j: number) => ({ left: 144 + col(7) + GUT, top: TOP + j * (ROW_H + ROW_GAP), width: col(5), height: ROW_H });

const IC = 72, IC_SMALL = 48, PAD = 64, TTL_TOP = 172, ROW_X = 112;

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    const q = gsap.utils.selector(root);
    const cards = q(".m-card") as HTMLElement[];
    const slots = q(".m-slot") as HTMLElement[];

    // Measure every compaction before anything is transformed: each card starts in the large
    // position, so Flip.fit gives the move onto its row as x/y/width/height.
    const fits = cards.slice(0, ROWS).map((c, j) =>
      Flip.fit(c, slots[j], { getVars: true, scale: false }) as gsap.TweenVars);
    // Compact row: the half-size title and the short line, centred as one block.
    const rowTop = cards.map(c => {
      const th = (c.querySelector(".m-ttl") as HTMLElement).offsetHeight * 0.5;
      const top = Math.round((ROW_H - (th + 8 + 30)) / 2);
      gsap.set(c.querySelector(".m-short"), { top: top + th + 8 });
      return top;
    });

    gsap.set(q(".m-card .d"), { drawSVG: "0%" });

    // s0: the claim and one line under it.
    lineRise(tl, q(".m-head")[0], 0);
    rise(tl, q(".m-lead"), 0, { duration: 0.9 });
    tl.addLabel("s0");

    for (let i = 0; i < CARDS.length; i++) {
      const at = `s${i}`;
      const c = cards[i];
      const cq = gsap.utils.selector(c);

      if (i === 0) {
        tl.to(q(".m-lead"), { opacity: 0, y: -8, duration: 0.4, ease: "power2.in" }, at);
      } else {
        // Signature: the current card folds into its row. Everything starts together.
        const p = cards[i - 1];
        const pq = gsap.utils.selector(p);
        const move = { duration: 0.9, ease: "inout" };
        tl.to(p, { ...fits[i - 1], ...move }, at)
          .to(pq(".m-ic"), { x: 36 - PAD, y: (ROW_H - IC_SMALL) / 2 - PAD, scale: IC_SMALL / IC, ...move }, at)
          .to(pq(".m-ttl"), { x: ROW_X - PAD, y: rowTop[i - 1] - TTL_TOP, scale: 0.5, ...move }, at)
          // Its content clears the hero slot first; title and icon reappear once they sit in the row.
          .to(pq(".m-body, .m-cap, .m-ttl, .m-ic"), { opacity: 0, duration: 0.15, ease: "power2.in" }, at)
          .to(pq(".m-ttl, .m-ic"), { opacity: 1, duration: 0.3, ease: "out" }, `${at}+=0.6`)
          .fromTo(pq(".m-short"), { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.5, ease: "out" }, `${at}+=0.65`);
      }

      // The new card: the surface rises at once; its content starts together once the outgoing
      // card has cleared the slot, so only one card is ever readable there.
      const inner = i === 0 ? at : `${at}+=0.3`;
      rise(tl, c, at, { duration: 0.9 });
      tl.to(cq(".d"), { drawSVG: "100%", duration: 1.2, ease: "out" }, inner);
      lineRise(tl, cq(".m-ttl")[0], inner, { duration: 1.0 });
      rise(tl, cq(".m-body, .m-cap"), inner, { duration: 1.0 });
      tl.addLabel(`s${i + 1}`);
    }
  });

  return (
    <div ref={root} className="slide">
      <h2 className="m-head" style={{ position: "absolute", left: 144, top: 150, fontSize: 104, fontWeight: 800,
        letterSpacing: "-.035em", lineHeight: 0.98, color: "var(--navy)", whiteSpace: "nowrap" }}>
        Hard to copy. <span style={{ color: "var(--purple)" }}>Easy to trust.</span>
      </h2>
      <p className="m-lead" style={{ position: "absolute", left: 144, top: 330, width: 760, fontSize: 36, lineHeight: 1.35,
        fontWeight: 500, color: "var(--muted)" }}>
        Anyone can wire a model to search. The hard part is making it safe to trust.
      </p>

      {/* Invisible targets for the Flip compaction. */}
      {Array.from({ length: ROWS }, (_, j) => (
        <div key={j} className="m-slot" aria-hidden style={{ position: "absolute", ...slot(j), visibility: "hidden" }} />
      ))}

      {CARDS.map((c, i) => <CardView key={i} c={c} i={i} />)}
    </div>
  );
}

function CardView({ c, i }: { c: Card; i: number }) {
  return (
    <div className="m-card" style={{ position: "absolute", ...FEAT, borderRadius: 24, overflow: "hidden", zIndex: 2 + i,
      background: "var(--paper)", boxShadow: "var(--ui-shadow)" }}>
      <div className="m-ic" style={{ position: "absolute", left: PAD, top: PAD, width: IC, height: IC, transformOrigin: "0 0" }}>
        <c.Icon />
      </div>
      <div className="m-short" style={{ position: "absolute", left: ROW_X, top: 0, fontSize: 24, lineHeight: "30px", fontWeight: 500,
        color: "var(--muted)", whiteSpace: "nowrap", opacity: 0 }}>{c.short}</div>
      <div style={{ position: "absolute", left: PAD, top: TTL_TOP, width: 800 }}>
        <div className="m-ttl" style={{ width: 760, fontSize: 56, fontWeight: 800, letterSpacing: "-.03em", lineHeight: 1.08,
          color: "var(--navy)", transformOrigin: "0 0" }}>{c.title}</div>
        <p className="m-body" style={{ marginTop: 28, width: 720, fontSize: 34, lineHeight: 1.35, fontWeight: 500, color: "var(--ink)" }}>{c.body}</p>
      </div>
      {c.caption && (
        <div className="m-cap" style={{ position: "absolute", left: PAD, bottom: 56, fontSize: 24, fontWeight: 500, color: "var(--muted)",
          fontVariantNumeric: "tabular-nums" }}>{c.caption}</div>
      )}
    </div>
  );
}

const def: SlideDef = {
  id: "moat", title: "Why it's hard to copy", section: "Why it's hard to copy", steps: CARDS.length + 1, Slide,
  notes: [
    "s0: Anyone can wire a model to a search box over a weekend. What's hard to copy is the part that makes it safe to use: hard to copy, easy to trust.",
    "s1: The trust layer. Every rule came from a live miss: a namesake's page that never named the company; a cardiologist, Dr. Marcus Chen, matched to a SaaS founder; a team page whose roster read as friendships. Each is now a check in code.",
    `s2: And we prove it. A separate checker re-derives every link we show from the saved page. We corrupt a page on purpose and the check has to fail. ${TESTS} tests, all passing.`,
    "s3: Private by design. No logins, nothing to import to get started, and StanLead never sends anything for you. It never opens LinkedIn pages, people-data brokers are blocked in code, and who you know stays yours: untap someone and StanLead forgets them. (Memory is per person, never pooled across users.)",
    "s4: And it's built on Stan. It reads what she sells and who buys it from her Stan Store, writes in the voice of her Stan bio, and sends the brand to her Stan page to book.",
  ].join("\n"),
};
export default def;
