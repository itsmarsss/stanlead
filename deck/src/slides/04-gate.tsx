import { useRef, type CSSProperties, type ReactNode } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { useStepTimeline, SplitText } from "../deck/timeline";
import { live } from "../content/numbers";
import { GateScene } from "./gate/GateScene";
import { COLS, FLOOR_TOP, GATE_TOP, R, RINGS, PX } from "./gate/layout";

// Slide 4, the honesty gate. Light, between two dark slides. The 3D stream (gate/GateScene.tsx)
// carries the story; the DOM layer labels it and holds the live counters from content/numbers.ts.
const CHECKS = [
  ["Quote is on", "the page"],
  ["Both full names", "near it"],
  ["Page names", "the company"],
];

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    const el = root.current!;
    const split = SplitText.create(el.querySelector(".g-h")!, { type: "words" });
    tl.from(".g-kicker", { y: 16, opacity: 0, duration: 0.5 })
      .from(split.words, { yPercent: 70, opacity: 0, filter: "blur(10px)", duration: 0.8, stagger: 0.07, ease: "power4.out" }, "<0.1")
      .from(".g-src", { x: -40, opacity: 0, duration: 0.7 }, "-=0.4")
      .from(".g-src-line", { drawSVG: "0%", duration: 0.9, ease: "power2.inOut" }, "<")
      .addLabel("s0");

    tl.from(".g-check", { y: 24, opacity: 0, stagger: 0.12, duration: 0.6, ease: "back.out(1.6)" })
      .from(".g-tick", { scaleY: 0, transformOrigin: "50% 0%", stagger: 0.12, duration: 0.4 }, "<0.15")
      .from(".g-tray", { scaleX: 0, duration: 0.7, ease: "power3.inOut" }, "<0.2")
      .from(".g-lab-rej, .g-lab-ver", { y: 16, opacity: 0, stagger: 0.1, duration: 0.5 }, "<0.2")
      .from(".g-chip", { x: -24, opacity: 0, scale: 0.9, stagger: 0.15, duration: 0.55, ease: "back.out(1.8)" }, "<0.25")
      .addLabel("s1");

    tl.to(".g-chip", { opacity: 0, x: -16, duration: 0.3, stagger: 0.05 })
      .from(".g-lab-pages", { y: 16, opacity: 0, duration: 0.5 }, "<")
      .from(".g-num", { y: 30, opacity: 0, stagger: 0.12, duration: 0.6 }, "<0.1")
      .from(".g-n-pages", { textContent: 0, snap: { textContent: 1 }, duration: 1.1, ease: "power2.out" }, "<")
      .from(".g-n-rej", { textContent: 0, snap: { textContent: 1 }, duration: 1.2, ease: "power2.out" }, "<0.12")
      .from(".g-n-ver", { textContent: 0, snap: { textContent: 1 }, duration: 0.9, ease: "power2.out" }, "<0.12")
      .from(".g-rej-num", { scale: 0.7, duration: 0.9, ease: "elastic.out(1, 0.5)" }, "<")
      .from(".g-cap", { y: 14, opacity: 0, duration: 0.6 }, "-=0.6")
      .addLabel("s2");

    tl.from(".g-close", { y: 30, opacity: 0, duration: 0.7 })
      .from(".g-close-u", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.6, ease: "power3.inOut" }, "-=0.25")
      .from(".g-foot", { opacity: 0, duration: 0.5 }, "<")
      .addLabel("s3");
  });

  const ringTop = GATE_TOP - R * PX;
  return (
    <div ref={root} className="slide" style={{ padding: 0 }}>
      <div className="kicker g-kicker" style={{ position: "absolute", left: 144, top: 72 }}>Proof, not plausibility</div>
      <h2 className="h2 g-h" style={{ position: "absolute", left: 144, top: 112, fontSize: 92, whiteSpace: "nowrap" }}>
        The model proposes. <span className="hl">Code decides.</span>
      </h2>

      {/* Source of the stream */}
      <div className="g-src" style={{ position: "absolute", left: 144, top: 300 }}>
        <div className="mono" style={{ fontSize: 24, fontWeight: 600, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--muted)" }}>
          Model proposes
        </div>
        <div style={{ fontSize: 30, fontWeight: 600, color: "var(--navy)", marginTop: 6 }}>a link between two people</div>
      </div>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
        <path className="g-src-line" d={`M144 372 H ${960 + RINGS[0] * PX - 150}`} stroke="var(--purple-soft)" strokeWidth={2}
          strokeDasharray="2 10" strokeLinecap="round" fill="none" />
      </svg>

      {/* Three checks, one per ring */}
      {RINGS.map((x, k) => (
        <div key={k} className="g-check" style={{ position: "absolute", left: 960 + x * PX - 130, width: 260, top: 222, textAlign: "center" }}>
          <div style={{ display: "inline-grid", placeItems: "center", width: 40, height: 40, borderRadius: 99, background: "var(--purple)",
            color: "#fff", fontWeight: 800, fontSize: 22 }}>{k + 1}</div>
          <div style={{ fontSize: 27, lineHeight: 1.15, fontWeight: 700, color: "var(--navy)", marginTop: 8 }}>
            {CHECKS[k][0]}<br />{CHECKS[k][1]}
          </div>
          <div className="g-tick" style={{ width: 2, height: ringTop - 222 - 118, background: "var(--purple-soft)", margin: "10px auto 0" }} />
        </div>
      ))}

      {/* Rejected tray and reasons */}
      <div className="g-tray" style={{ position: "absolute", left: 960 - 360, width: 720, top: FLOOR_TOP + 2, height: 3, borderRadius: 3,
        background: "linear-gradient(90deg, transparent, rgb(255 80 80 / .55) 15%, rgb(255 80 80 / .55) 85%, transparent)" }} />
      <div style={{ position: "absolute", left: 200, top: 560, display: "grid", gap: 14, justifyItems: "end", width: 440 }}>
        <Chip>quote not on the page</Chip>
        <Chip>surname only</Chip>
      </div>

      {/* Counters: pages read · rejected · verified */}
      <Col x={COLS[0]} labelClass="g-lab-pages" label="Pages read">
        <div className="g-num" style={num(110, "var(--navy)")}><span className="g-n-pages">{live.pagesRead}</span></div>
      </Col>
      <Col x={COLS[1]} labelClass="g-lab-rej" label="Rejected" color="var(--no)">
        <div className="g-num g-rej-num" style={{ ...num(128, "var(--no)"), transformOrigin: "50% 70%" }}><span className="g-n-rej">{live.rejected}</span></div>
        <div className="g-cap" style={{ fontSize: 30, fontWeight: 600, color: "var(--navy)", whiteSpace: "nowrap", marginTop: 4 }}>
          {cap(live.thrownOutShare)} links our own model proposed were thrown out
        </div>
      </Col>
      <Col x={COLS[2]} labelClass="g-lab-ver" label="Verified" color="var(--purple)">
        <div className="g-num" style={num(110, "var(--purple)")}><span className="g-n-ver">{live.verified}</span></div>
      </Col>

      {/* Closing line */}
      <div className="g-close" style={{ position: "absolute", left: 0, right: 0, top: 958, textAlign: "center", fontSize: 40, fontWeight: 800,
        letterSpacing: "-.015em", color: "var(--navy)" }}>
        Rejects are counted and listed on screen.{" "}
        <span style={{ position: "relative", color: "var(--purple)", whiteSpace: "nowrap" }}>
          Never shown as connections.
          <span className="g-close-u" style={{ position: "absolute", left: 0, right: 0, bottom: -6, height: 5, borderRadius: 4, background: "var(--grad)" }} />
        </span>
      </div>
      <div className="foot g-foot" style={{ textAlign: "right", bottom: 22 }}>Live numbers, real pages: four cold live runs, Dec 6</div>
    </div>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const num = (size: number, color: string): CSSProperties => ({ fontSize: size, fontWeight: 800, lineHeight: 1, letterSpacing: "-.04em",
  color, fontVariantNumeric: "tabular-nums", display: "inline-block" });

function Col({ x, label, labelClass, color = "var(--muted)", children }: { x: number; label: string; labelClass: string; color?: string; children: ReactNode }) {
  return (
    <div style={{ position: "absolute", left: x - 520, width: 1040, top: FLOOR_TOP + 24, textAlign: "center" }}>
      <div className={`mono ${labelClass}`} style={{ fontSize: 24, fontWeight: 700, letterSpacing: ".14em", textTransform: "uppercase", color }}>{label}</div>
      <div style={{ marginTop: 6 }}>{children}</div>
    </div>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <div className="g-chip" style={{ display: "inline-flex", alignItems: "center", gap: 12, padding: "10px 22px 10px 14px", borderRadius: 999,
      background: "rgb(255 80 80 / .08)", border: "2px solid rgb(255 80 80 / .45)", color: "#D93636", fontSize: 28, fontWeight: 700 }}>
      <span style={{ display: "grid", placeItems: "center", width: 30, height: 30, borderRadius: 99, background: "var(--no)", color: "#fff",
        fontSize: 18, fontWeight: 800 }}>✕</span>
      {children}
    </div>
  );
}

const def: SlideDef = {
  id: "gate",
  title: "The honesty gate",
  steps: 4,
  notes: [
    "The model proposes. Code decides. Every link our model suggests between two people starts here, unproven.",
    "Three checks, in code, not in the prompt: the quote has to be on the page, both full names have to be near it, and the page has to name the target's company. Fail any one and the link is rejected, like 'surname only'.",
    `Across four cold live runs we read ${live.pagesRead} pages. ${live.verified} links passed. ${live.rejected} were rejected: ${live.thrownOutShare} links our own model proposed were thrown out.`,
    "And the rejects are counted and listed on screen. They are never shown as connections. That's proof, not plausibility.",
  ].join("\n\n"),
  Slide,
  Scene: GateScene,
};
export default def;
