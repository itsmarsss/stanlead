import { useRef, type ComponentType } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, useGSAP, SplitText, useStepTimeline, reducedMotion } from "../deck/timeline";
import { live } from "../content/numbers";
import { IconEye, IconLive, IconPhone, IconProof, IconStore } from "./why/Icons";

// "Voice is table stakes. Proof isn't." s0 strikes the commodity line into a grey pile and lands
// the claim; s1–s5 bring one differentiator each as a featured card. The previous featured card
// re-lays out into a compact row in the list on the right, so the newest one is always the hero.
// Layout is absolute and deterministic (slots below), so the step timeline scrubs both ways.

type Card = { title: string; short: string; body: string; chips: string[]; Icon: ComponentType };

const CARDS: Card[] = [
  { title: "Proof, not plausibility.", short: "every link quote-checked in code", Icon: IconProof,
    body: "Every link is quote-checked against its source. What fails is rejected, and the count stays on screen.",
    chips: [`${live.rejected} rejected`, `${live.verified} verified`, `${live.pagesRead} pages read`] },
  { title: "It works live.", short: "measured live runs, fallback chain", Icon: IconLive,
    body: "Measured on cold live runs. A preflight doctor, deterministic targets on a warm cache, and a fallback chain.",
    chips: [live.rounds.split(",")[0], "preflight doctor", "fallback chain"] },
  { title: "The judge participates.", short: "text it from your own phone", Icon: IconPhone,
    body: "Text Bridge from your own phone and get a path back: who to ask, what to say, a Path Card link.",
    chips: [`${live.textBridgeSecs} s, first text → Path Card`, "warm cache"] },
  { title: "Built on Stan.", short: "Stan Store in, media kit out", Icon: IconStore,
    body: "Her Stan Store link is the input. The Path Card is her media kit, and the brand books a call on her Stan page.",
    chips: ["Stan Store in", "Path Card out", "Book a call"] },
  { title: "Recognition, not import.", short: "no contacts, you recognise", Icon: IconEye,
    body: "We never ask for contacts. Bridge maps the brand's side from public pages; you recognise who you know.",
    chips: ["no contact upload", "you tap who you know"] },
];

// Geometry (1920x1080 canvas).
const TOP = 292, FEAT = { left: 144, top: TOP, width: 940, height: 680 };
const LIST = { left: 1124, width: 652, height: 155, gap: 20 };
const slot = (j: number) => ({ left: LIST.left, top: TOP + j * (LIST.height + LIST.gap), width: LIST.width, height: LIST.height });

const FEAT_LOOK = { backgroundColor: "#FFFFFF", boxShadow: "0 0 0 3px rgba(99,85,255,0.9), 0 30px 70px rgba(19,31,96,0.18)" };
const LIST_LOOK = { backgroundColor: "#F2F4F8", boxShadow: "0 0 0 0px rgba(99,85,255,0), 0 0px 0px rgba(19,31,96,0)" };

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    const q = gsap.utils.selector(root);
    const line1 = new SplitText(q(".w-line1"), { type: "words" });
    const proof = new SplitText(q(".w-proof"), { type: "chars" });

    gsap.set(q(".w-card"), { opacity: 0, y: 70, scale: 0.94, ...FEAT_LOOK });
    gsap.set(q(".w-card .d"), { drawSVG: "0%" });
    gsap.set(q(".w-card .pop"), { scale: 0, transformOrigin: "50% 50%" });
    gsap.set(q(".w-slot"), { opacity: 0, scale: 0.97 });

    // s0: commodity line, struck and swept into the pile; the claim lands.
    tl.from(q(".kicker"), { opacity: 0, y: 16, duration: 0.5 })
      .from(line1.words, { yPercent: 110, opacity: 0, stagger: 0.05, duration: 0.55 }, 0.05)
      .fromTo(q(".w-strike"), { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.35, ease: "power2.inOut" }, 0.85)
      .to(q(".w-line1"), { color: "var(--muted)", duration: 0.3 }, 0.9)
      .to(q(".w-line1wrap"), { x: 1010, y: -205, scale: 0.24, opacity: 0, duration: 0.55, ease: "power3.in" }, 1.3)
      .from(q(".w-pile-label"), { opacity: 0, y: -8, duration: 0.35 }, 1.65)
      .from(q(".w-chip"), { opacity: 0, y: -24, scale: 0.6, rotation: (i: number) => (i ? 6 : -6), stagger: 0.1,
        duration: 0.5, ease: "back.out(2)" }, 1.7)
      .from(proof.chars, { yPercent: 70, opacity: 0, rotationX: -70, transformOrigin: "50% 100%", stagger: 0.03,
        duration: 0.6, ease: "back.out(1.8)" }, 1.45)
      .from(q(".w-lead"), { opacity: 0, y: 20, duration: 0.5 }, 1.95)
      .addLabel("s0");

    const cards = q(".w-card");
    for (let i = 0; i < CARDS.length; i++) {
      const at = `s${i}`;
      const c = cards[i];
      const cq = gsap.utils.selector(c);

      if (i === 0) {
        // Headline steps up into a header; empty slots sketch the grid to come.
        tl.to(q(".w-proofwrap"), { y: -302, scale: 0.44, duration: 0.7, ease: "power3.inOut" }, at)
          .to(q(".w-lead"), { opacity: 0, y: -20, duration: 0.3 }, at)
          .to(q(".w-slot"), { opacity: 1, scale: 1, stagger: 0.06, duration: 0.5 }, `${at}+=0.35`);
      } else {
        // The previous hero compacts into its row in the list.
        const p = cards[i - 1];
        const pq = gsap.utils.selector(p);
        tl.to(p, { ...slot(i - 1), ...LIST_LOOK, duration: 0.75, ease: "power3.inOut" }, at)
          .to(pq(".w-body, .w-chips, .w-big"), { opacity: 0, duration: 0.25, ease: "power1.out" }, at)
          .to(pq(".w-ic"), { x: -36, y: -36, scale: 0.59, duration: 0.75, ease: "power3.inOut" }, at)
          .to(pq(".w-ttl"), { x: 86, y: -232, scale: 0.55, duration: 0.75, ease: "power3.inOut" }, at)
          .to(pq(".w-num"), { opacity: 1, duration: 0.4 }, `${at}+=0.5`)
          .fromTo(pq(".w-short"), { opacity: 0, x: -12 }, { opacity: 1, x: 0, duration: 0.4 }, `${at}+=0.5`);
      }

      // The new hero enters, its icon draws, the words rise.
      const words = new SplitText(cq(".w-ttl"), { type: "words" }).words;
      const enter = `${at}+=${i === 0 ? 0.2 : 0.3}`;
      tl.to(c, { opacity: 1, y: 0, scale: 1, duration: 0.7, ease: "power3.out" }, enter)
        .from(cq(".w-ic"), { scale: 0.6, rotation: -8, duration: 0.7, ease: "back.out(2)" }, `${enter}+=0.1`)
        .to(cq(".d"), { drawSVG: "100%", stagger: 0.08, duration: 0.55, ease: "power2.inOut" }, `${enter}+=0.2`)
        .to(cq(".pop"), { scale: 1, stagger: 0.06, duration: 0.45, ease: "back.out(3)" }, `${enter}+=0.5`)
        .from(words, { yPercent: 100, opacity: 0, stagger: 0.05, duration: 0.5 }, `${enter}+=0.15`)
        .from(cq(".w-body"), { opacity: 0, y: 24, duration: 0.5 }, `${enter}+=0.35`)
        .from(cq(".w-chip2"), { opacity: 0, y: 16, scale: 0.85, stagger: 0.07, duration: 0.45, ease: "back.out(2)" }, `${enter}+=0.5`)
        .from(cq(".w-big"), { opacity: 0, y: -30, duration: 0.7 }, `${enter}+=0.25`)
        .addLabel(`s${i + 1}`);
    }
  });

  // Idle motion on the icons, outside the step timeline so it never fights a build.
  useGSAP(() => {
    if (reducedMotion()) return;
    const q = gsap.utils.selector(root);
    gsap.fromTo(q(".idle-ring"), { scale: 1, opacity: 0.9 }, { scale: 2.6, opacity: 0, duration: 1.4, repeat: -1, ease: "power1.out" });
    gsap.timeline({ repeat: -1, repeatDelay: 1.8 })
      .to(q(".idle-buzz"), { rotation: 5, duration: 0.06, yoyo: true, repeat: 7, ease: "none" })
      .fromTo(q(".idle-arc"), { opacity: 1 }, { opacity: 0.2, duration: 0.12, yoyo: true, repeat: 3 }, 0);
    gsap.to(q(".idle-spark"), { rotation: 90, scale: 0.6, duration: 1.2, yoyo: true, repeat: -1, ease: "sine.inOut" });
    gsap.fromTo(q(".idle-ripple"), { scale: 1, opacity: 0.9 }, { scale: 2.3, opacity: 0, duration: 2, repeat: -1,
      stagger: { each: 1, repeat: -1 }, ease: "power1.out" });
    gsap.to(q(".idle-seal"), { rotation: 8, duration: 1.6, yoyo: true, repeat: -1, ease: "sine.inOut" });
  }, { scope: root });

  return (
    <div ref={root} className="slide">
      <div className="kicker" style={{ position: "absolute", left: 144, top: 100 }}>Why Bridge</div>

      {/* The commodity line, struck through and swept into the pile. */}
      <div className="w-line1wrap" style={{ position: "absolute", left: 144, top: 300, transformOrigin: "0 0" }}>
        <div className="h1 w-line1" style={{ color: "var(--navy)", whiteSpace: "nowrap" }}>Voice is table stakes.</div>
        <svg width="1090" height="20" viewBox="0 0 1090 20" style={{ position: "absolute", left: -10, top: 52, overflow: "visible" }}>
          <path className="w-strike" d="M0 12 L1090 6" stroke="var(--no)" strokeWidth="9" strokeLinecap="round" fill="none" />
        </svg>
      </div>

      {/* Everyone has it. */}
      <div style={{ position: "absolute", right: 144, top: 96, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 14 }}>
        <div className="mono w-pile-label" style={{ fontSize: 20, letterSpacing: ".1em", textTransform: "uppercase", color: "var(--muted)" }}>
          Everyone has it
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          {["Voice input", "AI-written messages"].map(t => (
            <span key={t} className="w-chip" style={{ display: "inline-block", padding: "10px 22px", borderRadius: 999, background: "var(--mist)",
              color: "var(--muted)", fontSize: 26, fontWeight: 600, textDecoration: "line-through", textDecorationThickness: 2 }}>{t}</span>
          ))}
        </div>
      </div>

      {/* The claim. */}
      <div className="w-proofwrap" style={{ position: "absolute", left: 144, top: 450, transformOrigin: "0 0" }}>
        <div className="w-proof" style={{ fontSize: 210, fontWeight: 800, letterSpacing: "-.045em", lineHeight: 1.05,
          color: "var(--purple)", whiteSpace: "nowrap", perspective: 600 }}>Proof isn't.</div>
      </div>
      <p className="lead w-lead" style={{ position: "absolute", left: 150, top: 720 }}>Five things that are ours.</p>

      {/* Empty rows the compacted cards settle into. */}
      {[0, 1, 2, 3].map(j => (
        <div key={j} className="w-slot" style={{ position: "absolute", ...slot(j), borderRadius: 24,
          border: "2px dashed var(--lavender)", background: "var(--lavender-2)" }} />
      ))}

      {CARDS.map((c, i) => <CardView key={i} c={c} i={i} />)}
    </div>
  );
}

function CardView({ c, i }: { c: Card; i: number }) {
  const n = String(i + 1).padStart(2, "0");
  return (
    <div className="w-card" style={{ position: "absolute", ...FEAT, borderRadius: 28, overflow: "hidden", zIndex: 2 + i }}>
      <div className="w-big" style={{ position: "absolute", right: 44, top: 20, fontSize: 220, fontWeight: 800,
        letterSpacing: "-.06em", color: "var(--lavender)", lineHeight: 1 }}>{n}</div>
      <div className="w-ic" style={{ position: "absolute", left: 64, top: 64, width: 168, height: 168, borderRadius: 40,
        background: "var(--lavender)", padding: 22, transformOrigin: "0 0", overflow: "hidden" }}>
        <c.Icon />
      </div>
      <div className="mono w-num" style={{ position: "absolute", right: 28, top: 26, fontSize: 22, fontWeight: 600, color: "var(--purple-soft)", opacity: 0 }}>
        {n} / 05
      </div>
      <div className="w-ttl" style={{ position: "absolute", left: 64, top: 270, fontSize: 60, fontWeight: 800, letterSpacing: "-.03em",
        lineHeight: 1.12, color: "var(--navy)", whiteSpace: "nowrap", transformOrigin: "0 0" }}>{c.title}</div>
      <div className="w-short" style={{ position: "absolute", left: 150, top: 90, fontSize: 24, fontWeight: 500, color: "var(--muted)",
        whiteSpace: "nowrap", opacity: 0 }}>{c.short}</div>
      <p className="w-body" style={{ position: "absolute", left: 64, top: 368, width: 760, fontSize: 34, lineHeight: 1.38,
        fontWeight: 500, color: "var(--ink)" }}>{c.body}</p>
      <div className="w-chips" style={{ position: "absolute", left: 64, bottom: 60, display: "flex", gap: 12, flexWrap: "wrap", width: 720 }}>
        {c.chips.map((t, k) => (
          <span key={t} className={`w-chip2${k === 0 ? " mono" : ""}`} style={{ padding: "10px 22px", borderRadius: 999, fontSize: 24, fontWeight: 700,
            background: k === 0 ? "var(--purple)" : "var(--lavender)", color: k === 0 ? "#fff" : "var(--purple-dark)" }}>{t}</span>
        ))}
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "why", title: "Why Bridge", steps: 6, Slide,
  notes: [
    "s0: Every team today has voice input and AI-written messages; by the third demo you're numb to both. Voice is table stakes. Proof isn't.",
    `s1: Proof, not plausibility. Every link is quote-checked against its source in code, and the rejects stay on screen: ${live.rejected} thrown out, ${live.verified} verified.`,
    "s2: It works live. Cold live runs, a preflight doctor, deterministic targets on a warm cache, and a fallback chain if anything breaks.",
    "s3: The judge participates. Text Bridge from your own phone and you get a path back.",
    "s4: Built on Stan. Her Stan Store link is the input, and the Path Card is her media kit with Book a call on her Stan page.",
    "s5: Recognition, not import. We never ask for contacts; she recognises the people in the orbit.",
  ].join("\n"),
};
export default def;
