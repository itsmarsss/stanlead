import { useRef, type ComponentType } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, useGSAP, SplitText, useStepTimeline, reducedMotion } from "../deck/timeline";
import { IconAudit, IconLayers, IconShield, IconStore } from "./why/Icons";
import { live } from "../content/numbers";

// The moat: "Hard to copy. Easy to trust." s0 lands the claim; s1–s4 bring one reason each as a
// large card. The previous large card re-lays out into a compact row on the right, so the newest
// one is always the hero. Layout is absolute and deterministic (slots below), so the step
// timeline scrubs both ways. Facts: dev/DECISIONS.md D30, D35 follow-up, D42, D31, D44 (+ D19
// writing-samples follow-up); eval/ --corrupt; lib/fetchPage.ts, lib/search.ts, lib/memory.ts,
// lib/handles.ts pickBookingUrl; README § Privacy.

const TESTS = live.tests;

type Card = { title: string; short: string; body: string; chips: string[]; Icon: ComponentType };

const CARDS: Card[] = [
  { title: "A trust layer built from real failures.", short: "every rule came from a live miss", Icon: IconLayers,
    body: "Every rule came from a live miss: a namesake's page that never named the company, a cardiologist “Dr.\u00a0Marcus Chen” matched to a founder, a team roster read as nine friendships.",
    chips: ["namesakes", "“Dr.\u00a0Marcus Chen”", "team pages"] },
  { title: "An audit that proves it.", short: "every shown link re-checked", Icon: IconAudit,
    body: "A separate checker re-derives every link we show from the saved page. We corrupt a page on purpose; the check must fail.",
    chips: [`${TESTS} tests passing`, "corrupted page fails"] },
  { title: "Private by design.", short: "no logins, never sends for you", Icon: IconShield,
    body: "Never opens LinkedIn pages, and people-data brokers are blocked in code. Who you know stays yours: untap to forget.",
    chips: ["Nothing to import", "No logins", "Never sends for you"] },
  { title: "Built on Stan.", short: "store, voice and booking", Icon: IconStore,
    body: "Reads what she sells and who buys it from her Stan Store, writes in the voice of her Stan bio, and sends the brand to her Stan page to book.",
    chips: ["offers + audience read", "voice from her bio", "booking on Stan"] },
];

// Geometry (1920x1080 canvas).
const TOP = 292, FEAT = { left: 144, top: TOP, width: 940, height: 680 };
const LIST = { left: 1124, width: 652, gap: 20 };
const ROWS = CARDS.length - 1;
const ROW_H = (FEAT.height - LIST.gap * (ROWS - 1)) / ROWS;
const slot = (j: number) => ({ left: LIST.left, top: TOP + j * (ROW_H + LIST.gap), width: LIST.width, height: ROW_H });

const FEAT_LOOK = { backgroundColor: "#FFFFFF", boxShadow: "0 0 0 3px rgba(99,85,255,0.9), 0 30px 70px rgba(19,31,96,0.18)" };
const LIST_LOOK = { backgroundColor: "#F2F4F8", boxShadow: "0 0 0 0px rgba(99,85,255,0), 0 0px 0px rgba(19,31,96,0)" };

const IC = 140, IC_SMALL = 100;

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    const q = gsap.utils.selector(root);
    const l1 = new SplitText(q(".m-l1"), { type: "chars" });
    const l2 = new SplitText(q(".m-l2"), { type: "chars" });

    gsap.set(q(".m-card"), { opacity: 0, y: 70, scale: 0.94, ...FEAT_LOOK });
    gsap.set(q(".m-card .d"), { drawSVG: "0%" });
    gsap.set(q(".m-card .pop"), { scale: 0, transformOrigin: "50% 50%" });
    gsap.set(q(".m-slot"), { opacity: 0, scale: 0.97 });

    // s0: the two halves of the claim.
    tl.from(q(".kicker"), { opacity: 0, y: 16, duration: 0.5 })
      .from(l1.chars, { yPercent: 100, opacity: 0, stagger: 0.025, duration: 0.6 }, 0.1)
      .from(l2.chars, { yPercent: 70, opacity: 0, rotationX: -70, transformOrigin: "50% 100%", stagger: 0.025,
        duration: 0.6, ease: "back.out(1.8)" }, 0.6)
      .fromTo(q(".m-swash"), { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.5, ease: "power2.inOut" }, 1.05)
      .addLabel("s0");

    const cards = q(".m-card");
    // Compact row: title (at half size) and the short line, centred as one block in the row.
    const rowTop = (card: Element) => {
      const h = (card.querySelector(".m-ttl") as HTMLElement).offsetHeight * 0.5 + 10 + 32;
      return Math.round((ROW_H - h) / 2);
    };
    for (const card of cards) {
      const t = rowTop(card);
      gsap.set(card.querySelector(".m-short"), { top: t + (card.querySelector(".m-ttl") as HTMLElement).offsetHeight * 0.5 + 10 });
    }
    for (let i = 0; i < CARDS.length; i++) {
      const at = `s${i}`;
      const c = cards[i];
      const cq = gsap.utils.selector(c);

      if (i === 0) {
        // The claim steps up into a one-line header; empty rows sketch the list to come.
        const shift = (q(".m-l1")[0] as HTMLElement).offsetWidth + 44;
        tl.to(q(".m-head"), { y: -190, scale: 0.5, duration: 0.7, ease: "power3.inOut" }, at)
          .to(q(".m-l2wrap"), { x: shift, y: -HEAD_LINE, duration: 0.7, ease: "power3.inOut" }, at)
          .to(q(".m-swash"), { opacity: 0, duration: 0.25 }, at)
          .to(q(".m-slot"), { opacity: 1, scale: 1, stagger: 0.06, duration: 0.5 }, `${at}+=0.35`);
      } else {
        // The previous hero compacts into its row in the list.
        const p = cards[i - 1];
        const pq = gsap.utils.selector(p);
        const s = slot(i - 1);
        tl.to(p, { ...s, ...LIST_LOOK, duration: 0.75, ease: "power3.inOut" }, at)
          .to(pq(".m-body, .m-chips, .m-big"), { opacity: 0, duration: 0.25, ease: "power1.out" }, at)
          .to(pq(".m-ic"), { x: 28 - 64, y: (ROW_H - IC_SMALL) / 2 - 56, scale: IC_SMALL / IC, duration: 0.75, ease: "power3.inOut" }, at)
          .to(pq(".m-ttl"), { x: 156 - 64, y: rowTop(p) - 232, scale: 0.5, duration: 0.75, ease: "power3.inOut" }, at)
          .to(pq(".m-num"), { opacity: 1, duration: 0.4 }, `${at}+=0.5`)
          .fromTo(pq(".m-short"), { opacity: 0, x: -12 }, { opacity: 1, x: 0, duration: 0.4 }, `${at}+=0.5`);
      }

      // The new hero enters, its icon draws, the words rise.
      const words = new SplitText(cq(".m-ttl"), { type: "words" }).words;
      const enter = `${at}+=${i === 0 ? 0.2 : 0.3}`;
      tl.to(c, { opacity: 1, y: 0, scale: 1, duration: 0.7, ease: "power3.out" }, enter)
        .from(cq(".m-ic"), { scale: 0.6, rotation: -8, duration: 0.7, ease: "back.out(2)" }, `${enter}+=0.1`)
        .to(cq(".d"), { drawSVG: "100%", stagger: 0.08, duration: 0.55, ease: "power2.inOut" }, `${enter}+=0.2`)
        .to(cq(".pop"), { scale: 1, stagger: 0.06, duration: 0.45, ease: "back.out(3)" }, `${enter}+=0.5`)
        .from(words, { yPercent: 100, opacity: 0, stagger: 0.04, duration: 0.5 }, `${enter}+=0.15`)
        .from(cq(".m-body"), { opacity: 0, y: 24, duration: 0.5 }, `${enter}+=0.35`)
        .from(cq(".m-chip"), { opacity: 0, y: 16, scale: 0.85, stagger: 0.07, duration: 0.45, ease: "back.out(2)" }, `${enter}+=0.5`)
        .from(cq(".m-big"), { opacity: 0, y: -30, duration: 0.7 }, `${enter}+=0.25`)
        .addLabel(`s${i + 1}`);
    }
  });

  // Idle motion on the icons, in its own context so it never fights a build.
  useGSAP(() => {
    if (reducedMotion()) return;
    const q = gsap.utils.selector(root);
    gsap.to(q(".idle-float"), { y: -4, duration: 1.4, yoyo: true, repeat: -1, ease: "sine.inOut" });
    gsap.to(q(".idle-scan"), { x: -8, y: -10, duration: 1.6, yoyo: true, repeat: -1, ease: "sine.inOut" });
    gsap.timeline({ repeat: -1, repeatDelay: 2 })
      .to(q(".idle-shackle"), { y: -4, duration: 0.25, ease: "power2.out" })
      .to(q(".idle-shackle"), { y: 0, duration: 0.35, ease: "bounce.out" });
    gsap.to(q(".idle-spark"), { rotation: 90, scale: 0.6, duration: 1.2, yoyo: true, repeat: -1, ease: "sine.inOut" });
  }, { scope: root });

  return (
    <div ref={root} className="slide">
      <div className="kicker" style={{ position: "absolute", left: 144, top: 100 }}>Why it's hard to copy</div>

      {/* The claim: two lines at s0, one header line from s1. */}
      <div className="m-head" style={{ position: "absolute", left: 144, top: 340, transformOrigin: "0 0" }}>
        <div className="m-l1" style={{ ...HEAD, color: "var(--navy)" }}>Hard to copy.</div>
        <div className="m-l2wrap" style={{ position: "relative" }}>
          <div className="m-l2" style={{ ...HEAD, color: "var(--purple)" }}>Easy to trust.</div>
          <svg width="760" height="40" viewBox="0 0 760 40" style={{ position: "absolute", left: 0, top: HEAD_LINE - 6, overflow: "visible" }}>
            <path className="m-swash" d="M6 26 C180 6 420 4 754 18" stroke="var(--purple-soft)" strokeWidth="10" strokeLinecap="round" fill="none" />
          </svg>
        </div>
      </div>

      {/* Empty rows the compacted cards settle into. */}
      {Array.from({ length: ROWS }, (_, j) => (
        <div key={j} className="m-slot" style={{ position: "absolute", ...slot(j), borderRadius: 24,
          border: "2px dashed var(--lavender)", background: "var(--lavender-2)" }} />
      ))}

      {CARDS.map((c, i) => <CardView key={i} c={c} i={i} />)}
    </div>
  );
}

const HEAD_LINE = 172;
const HEAD = { fontSize: 164, fontWeight: 800, letterSpacing: "-.045em", lineHeight: `${HEAD_LINE}px`, whiteSpace: "nowrap",
  perspective: 600, width: "max-content" } as const;

function CardView({ c, i }: { c: Card; i: number }) {
  const n = String(i + 1).padStart(2, "0");
  return (
    <div className="m-card" style={{ position: "absolute", ...FEAT, borderRadius: 28, overflow: "hidden", zIndex: 2 + i }}>
      <div className="m-big" style={{ position: "absolute", right: 44, top: 14, fontSize: 200, fontWeight: 800,
        letterSpacing: "-.06em", color: "var(--lavender)", lineHeight: 1 }}>{n}</div>
      <div className="m-ic" style={{ position: "absolute", left: 64, top: 56, width: IC, height: IC, borderRadius: 34,
        background: "var(--lavender)", padding: 18, transformOrigin: "0 0", overflow: "hidden" }}>
        <c.Icon />
      </div>
      <div className="mono m-num" style={{ position: "absolute", right: 28, bottom: 22, fontSize: 22, fontWeight: 600,
        color: "var(--purple-soft)", opacity: 0 }}>{n} / {String(CARDS.length).padStart(2, "0")}</div>
      <div className="m-short" style={{ position: "absolute", left: 156, top: 0, fontSize: 24, lineHeight: "32px", fontWeight: 500,
        color: "var(--muted)", whiteSpace: "nowrap", opacity: 0 }}>{c.short}</div>
      <div style={{ position: "absolute", left: 64, top: 232, width: 812, display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
        <div className="m-ttl" style={{ width: 812, fontSize: 56, fontWeight: 800, letterSpacing: "-.03em", lineHeight: 1.1,
          color: "var(--navy)", transformOrigin: "0 0" }}>{c.title}</div>
        <p className="m-body" style={{ marginTop: 22, width: 800, fontSize: 32, lineHeight: 1.36, fontWeight: 500, color: "var(--ink)" }}>{c.body}</p>
        <div className="m-chips" style={{ marginTop: 30, display: "flex", gap: 12, flexWrap: "wrap", width: 812 }}>
          {c.chips.map((t, k) => (
            <span key={t} className="m-chip" style={{ padding: "10px 22px", borderRadius: 999, fontSize: 24, fontWeight: 700,
              background: k === 0 ? "var(--purple)" : "var(--lavender)", color: k === 0 ? "#fff" : "var(--purple-dark)" }}>{t}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "moat", title: "Why it's hard to copy", steps: CARDS.length + 1, Slide,
  notes: [
    "s0: Anyone can wire a model to a search box over a weekend. What's hard to copy is the part that makes it safe to use: hard to copy, easy to trust.",
    "s1: The trust layer. Every rule came from a live miss: a namesake's page that never named the company; a cardiologist, Dr. Marcus Chen, matched to a SaaS founder; a team page whose roster read as friendships. Each is now a check in code.",
    `s2: And we prove it. A separate checker re-derives every link we show from the saved page. We corrupt a page on purpose and the check has to fail. ${TESTS} tests, all passing.`,
    "s3: Private by design. No logins, nothing to import to get started, and StanLead never sends anything for you. It never opens LinkedIn pages, people-data brokers are blocked in code, and who you know stays yours: untap someone and StanLead forgets them. (Memory is per person, never pooled across users.)",
    "s4: And it's built on Stan. It reads what she sells and who buys it from her Stan Store, writes in the voice of her Stan bio, and sends the brand to her Stan page to book.",
  ].join("\n"),
};
export default def;
