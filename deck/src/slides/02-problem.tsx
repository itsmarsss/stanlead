import { useRef, type CSSProperties, type ReactNode } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, useGSAP, SplitText, useStepTimeline, reducedMotion } from "../deck/timeline";
import { CreatorFace, LeadFace, FriendFace, Bubble } from "./problem/Avatars";

// Slide 2: she can't reach the person who can say yes.
// s0 the two people, s1 the cold DM bounces off, s2 the warm path through someone she knows.

const C = { x: 380, y: 660 };    // creator
const L = { x: 1540, y: 660 };   // partnerships lead
const F = { x: 960, y: 452 };    // the friend she forgot
const COLD = "M505 672 C760 628 1160 628 1415 672";
const WARM = `M470 588 C590 440 790 ${F.y} ${F.x} ${F.y} C1130 ${F.y} 1330 440 1450 588`;
const X = { x: 960, y: 639 };    // where the cold route breaks (t = .5 on COLD)
const PILE = { x: 1195, y: 772 };

function Label({ x, y, w = 720, children, className, style }:
  { x: number; y: number; w?: number; children: ReactNode; className?: string; style?: CSSProperties }) {
  return <div className={className} style={{ position: "absolute", left: x - w / 2, top: y, width: w, textAlign: "center", ...style }}>{children}</div>;
}

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    const words = SplitText.create(".p2-h", { type: "words", mask: "words" }).words;
    const close = SplitText.create(".p2-close", { type: "words" }).words;

    gsap.set(".p2-dm", { x: 505, y: 672, scale: 0, opacity: 0, transformOrigin: "50% 50%" });
    gsap.set([".p2-pop", ".p2-x"], { transformOrigin: "50% 50%" });

    // s0: headline + the two people
    tl.from(".p2-kicker", { y: 20, opacity: 0, duration: 0.5 })
      .from(words, { yPercent: 110, duration: 0.8, stagger: 0.04, ease: "expo.out" }, "<0.05")
      .from(".p2-creator .p2-pop", { scale: 0.5, opacity: 0, duration: 0.8, ease: "back.out(1.6)" }, "-=0.6")
      .from(".p2-lead .p2-pop", { scale: 0.5, opacity: 0, duration: 0.8, ease: "back.out(1.6)" }, "<0.12")
      .from(".p2-who", { y: 24, opacity: 0, duration: 0.6, stagger: 0.12 }, "<0.15")
      .from(".p2-gap", { opacity: 0, duration: 0.6 }, "<0.2")
      .addLabel("s0");

    // s1: the cold DM flies, bounces off, lands on the ignored pile; the route gets an X
    tl.fromTo(".p2-coldmask", { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.55, ease: "power2.inOut" })
      .to(".p2-dm", { scale: 1, opacity: 1, duration: 0.3, ease: "back.out(2)" }, "<")
      .to(".p2-dm", { motionPath: { path: COLD, start: 0, end: 0.86 }, duration: 0.75, ease: "power1.in" }, ">-0.05")
      .to(".p2-dm", { scaleX: 0.86, scaleY: 1.1, duration: 0.08, ease: "power1.out" })
      .to(".p2-dm-live", { opacity: 0, duration: 0.3 }, "<")
      .to(".p2-dm", { scaleX: 0.92, scaleY: 0.92, duration: 0.2 })
      .to(".p2-dm", { x: PILE.x - 4, duration: 0.6, ease: "power1.out" }, "<")
      .to(".p2-dm", { y: PILE.y - 2, rotation: -2, duration: 0.6, ease: "bounce.out" }, "<")
      .from(".p2-ghost", { y: -40, opacity: 0, duration: 0.4, stagger: 0.08, ease: "back.out(2)" }, "<0.1")
      .fromTo(".p2-x", { scale: 0, rotation: -35, opacity: 0 },
        { scale: 1, rotation: 0, opacity: 1, duration: 0.8, ease: "elastic.out(1, 0.45)" }, "<0.1")
      .to(".p2-coldpath", { opacity: 0.35, duration: 0.4 }, "<")
      .from(".p2-seen", { y: 14, opacity: 0, duration: 0.4 }, "<0.15")
      .from(".p2-coldlabel", { y: 14, opacity: 0, duration: 0.4 }, "<")
      .addLabel("s1");

    // s2: the warm path through someone she already knows
    tl.to([".p2-cold", ".p2-seen", ".p2-coldlabel"], { opacity: 0.28, duration: 0.45 })
      .from(".p2-friend .p2-pop", { scale: 0, opacity: 0, duration: 0.7, ease: "back.out(2)" }, "<")
      .from(".p2-friendlabel", { y: 16, opacity: 0, duration: 0.5 }, "<0.15")
      .fromTo([".p2-warm", ".p2-warmglow"], { drawSVG: "0%" }, { drawSVG: "100%", duration: 1.0, ease: "power2.inOut" }, "<-0.1")
      .to(".p2-lead-dim", { opacity: 0, duration: 0.5 }, "-=0.35")
      .fromTo(".p2-lead-ring", { scale: 0.85, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.6, ease: "back.out(2)" }, "<")
      .to(".p2-lead .p2-pop", { scale: 1.06, duration: 0.18, yoyo: true, repeat: 1, ease: "power2.out" }, "<")
      .from(close, { y: 22, opacity: 0, duration: 0.5, stagger: 0.025 }, "-=0.2")
      .addLabel("s2");
  });

  // Idle life, independent of the build: gentle float, marching dashes, glow pulse.
  useGSAP(() => {
    if (reducedMotion()) return;
    gsap.to(".p2-float", { y: -8, duration: 2.6, ease: "sine.inOut", yoyo: true, repeat: -1, stagger: { each: 0.9 } });
    gsap.to(".p2-coldpath", { strokeDashoffset: -68, duration: 1.4, ease: "none", repeat: -1 });
    gsap.to(".p2-warmglow-pulse", { opacity: 0.55, duration: 1.3, ease: "sine.inOut", yoyo: true, repeat: -1 });
    gsap.to(".p2-friend-ring", { scale: 1.18, opacity: 0, duration: 2, ease: "power1.out", repeat: -1, transformOrigin: "50% 50%" });
  }, { scope: root });

  return (
    <div ref={root} className="slide">
      <div className="kicker p2-kicker">The problem</div>
      <h2 className="h2 p2-h" style={{ fontSize: 96, marginTop: 22, lineHeight: 1.05 }}>
        She can’t reach the person<br /><span className="hl">who can say yes.</span>
      </h2>

      <svg viewBox="0 0 1920 1080" width={1920} height={1080} aria-hidden="true"
        style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}>
        <defs>
          <linearGradient id="p2-warm-grad" gradientUnits="userSpaceOnUse" x1="470" y1="0" x2="1450" y2="0">
            <stop offset="0" stopColor="#6355FF" /><stop offset=".55" stopColor="#4D3DF2" /><stop offset="1" stopColor="#30FFB4" />
          </linearGradient>
          <filter id="p2-blur" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="10" /></filter>
          <mask id="p2-coldreveal" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
            <path className="p2-coldmask" d={COLD} fill="none" stroke="#fff" strokeWidth="24" />
          </mask>
        </defs>

        {/* cold route */}
        <g className="p2-cold">
          <g mask="url(#p2-coldreveal)">
            <path className="p2-coldpath" d={COLD} fill="none" stroke="var(--muted)" strokeWidth="7"
              strokeDasharray="20 14" strokeLinecap="round" />
          </g>
          <g transform={`translate(${X.x} ${X.y})`}>
            <g className="p2-x" style={{ opacity: 0 }}>
              <circle r="40" fill="var(--paper)" stroke="var(--no)" strokeWidth="6" />
              <path d="M-15 -15 L15 15 M15 -15 L-15 15" stroke="var(--no)" strokeWidth="8" strokeLinecap="round" />
            </g>
          </g>
          <g transform={`translate(${PILE.x + 22} ${PILE.y - 30}) rotate(5)`}><Bubble cls="p2-ghost" tone="ghost" bare /></g>
          <g transform={`translate(${PILE.x - 14} ${PILE.y - 15}) rotate(-4)`}><Bubble cls="p2-ghost" tone="ghost" bare /></g>
          <g className="p2-dm">
            <Bubble cls="p2-dm-ghost" tone="ghost" />
            <g className="p2-dm-live"><Bubble cls="p2-dm-l" /></g>
          </g>
        </g>

        {/* warm route */}
        <path className="p2-warmglow" d={WARM} fill="none" stroke="url(#p2-warm-grad)" strokeWidth="30"
          strokeLinecap="round" filter="url(#p2-blur)" opacity="0.35" />
        <g className="p2-warmglow-pulse" opacity="0.15">
          <path className="p2-warmglow" d={WARM} fill="none" stroke="url(#p2-warm-grad)" strokeWidth="30"
            strokeLinecap="round" filter="url(#p2-blur)" />
        </g>
        <path className="p2-warm" d={WARM} fill="none" stroke="url(#p2-warm-grad)" strokeWidth="12" strokeLinecap="round" />

        {/* people */}
        <g className="p2-friend" transform={`translate(${F.x} ${F.y})`}>
          <g className="p2-float"><g className="p2-pop">
            <circle className="p2-friend-ring" r="66" fill="none" stroke="var(--purple-soft)" strokeWidth="4" />
            <circle r="72" fill="var(--paper)" />
            <FriendFace id="p2-f" />
          </g></g>
        </g>
        <g className="p2-creator" transform={`translate(${C.x} ${C.y})`}>
          <g className="p2-float"><g className="p2-pop">
            <circle r="132" fill="var(--lavender-2)" />
            <CreatorFace id="p2-c" />
          </g></g>
        </g>
        <g className="p2-lead" transform={`translate(${L.x} ${L.y})`}>
          <g className="p2-float"><g className="p2-pop">
            <circle className="p2-lead-ring" r="124" fill="none" stroke="var(--mint)" strokeWidth="8" style={{ opacity: 0 }} />
            <circle r="132" fill="var(--lavender-2)" opacity=".6" />
            <LeadFace id="p2-l" />
            <circle className="p2-lead-dim" r="110" fill="var(--paper)" opacity=".5" />
          </g></g>
        </g>
      </svg>

      {/* labels */}
      <Label x={C.x} y={808} w={560} className="p2-who">
        <div style={{ fontSize: 48, fontWeight: 800 }}>You</div>
        <div style={{ fontSize: 32, fontWeight: 600, color: "var(--muted)" }}>creator · 40k followers<sup style={{ fontSize: 18 }}>*</sup></div>
      </Label>
      <Label x={L.x} y={808} w={560} className="p2-who">
        <div style={{ fontSize: 48, fontWeight: 800 }}>Partnerships lead</div>
        <div style={{ fontSize: 32, fontWeight: 600, color: "var(--muted)" }}>at the brand</div>
      </Label>
      <Label x={X.x} y={X.y + 58} w={400} className="mono p2-coldlabel" style={{ fontSize: 28, fontWeight: 600, color: "var(--muted)" }}>
        cold DM
      </Label>
      <Label x={PILE.x} y={PILE.y + 70} w={420} className="mono p2-seen" style={{ fontSize: 26, fontWeight: 600, color: "var(--no)" }}>
        Seen · no reply
      </Label>
      <Label x={F.x} y={F.y + 84} w={600} className="p2-friendlabel" style={{ fontSize: 32, fontWeight: 700, color: "var(--purple)" }}>
        someone you already know
      </Label>
      <Label x={960} y={930} w={1700} className="p2-close" style={{ fontSize: 46, fontWeight: 700, lineHeight: 1.2 }}>
        She knows someone who knows them. <span className="hl">She just can’t remember who.</span>
      </Label>
      <div className="foot p2-gap">* Illustrative: Bridge's synthetic test creator has 40k followers.</div>
    </div>
  );
}

const def: SlideDef = {
  id: "problem", title: "The problem", steps: 3, Slide,
  notes: `[s0] Meet a creator with 40k followers. She wants her first brand deal, and the person who can say yes is the partnerships lead at the brand.
[s1] So she sends a cold DM. Seen, no reply. Then another. Cold outreach to a brand mostly goes nowhere.
[s2] But she almost certainly knows someone who knows that partnerships lead. A warm intro gets answered. She just can’t remember who it is. That's what Bridge finds.`,
};
export default def;
