import { useRef, type CSSProperties, type ReactNode } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { useStepTimeline } from "../deck/timeline";
import { lineRise, rise, focus, push } from "../deck/motion";
import { Disc } from "./problem/Disc";

// Slide 2: she can't reach the person who can say yes.
// s0 Kay and Maya, far apart. s1 a real-looking iMessage goes to Maya: "Read 9:41", no reply.
// s2 the camera leans in, Jordan appears between them, one purple line runs Kay → Jordan → Maya.

const KAY = { x: 330, y: 600 };
const MAYA = { x: 1590, y: 600 };
const JORDAN = { x: 820, y: 800 };
const ROUTE = `M${KAY.x} ${KAY.y} C560 ${KAY.y} 640 ${JORDAN.y} ${JORDAN.x} ${JORDAN.y} C1060 ${JORDAN.y} 1280 ${MAYA.y} ${MAYA.x} ${MAYA.y}`;
const IMESSAGE = "#0A84FF";   // Apple's iMessage blue: the one place the slide steps outside the Stan palette

const abs = (s: CSSProperties): CSSProperties => ({ position: "absolute", ...s });
const name: CSSProperties = { fontSize: 36, fontWeight: 600, lineHeight: 1.25 };
const sub: CSSProperties = { fontSize: 26, fontWeight: 500, color: "var(--muted)", lineHeight: 1.35 };

function Caption({ style, title, line, className }: { style: CSSProperties; title: string; line: ReactNode; className: string }) {
  return <div className={className} style={abs(style)}><div style={name}>{title}</div><div style={sub}>{line}</div></div>;
}

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    // s0: the claim, and the two people it's about
    lineRise(tl, ".p2-h", 0);
    rise(tl, [".p2-kay", ".p2-maya", ".p2-cap-kay", ".p2-cap-maya"], 0.15, { duration: 0.9, stagger: 0.06 });
    tl.addLabel("s0");

    // s1: the cold DM slides across to Maya. Read. No reply.
    tl.from(".p2-msg", { x: -420, opacity: 0, duration: 1.1, ease: "out" }, "s0")
      .from(".p2-bubble", { scale: 0.96, transformOrigin: "100% 100%", duration: 1.1, ease: "out" }, "s0");
    rise(tl, ".p2-read", "s0+=1.0", { duration: 0.6, y: 8 });
    tl.addLabel("s1");

    // s2: the camera leans in; Jordan was there all along, and one line runs through them
    push(tl, ".p2-cam", "s1", { scale: 1.04, origin: `${JORDAN.x}px ${JORDAN.y}px`, duration: 1.6 });
    focus(tl, ".p2-msg", "s1", { opacity: 0.5, blur: 0 });
    rise(tl, [".p2-jordan", ".p2-cap-jordan"], "s1", { duration: 0.9 });
    tl.fromTo(".p2-route", { drawSVG: "0%" }, { drawSVG: "100%", duration: 1.3, ease: "inout" }, "s1");
    rise(tl, ".p2-close", "s1+=0.2", { duration: 0.9 });
    tl.addLabel("s2");
  });

  return (
    <div ref={root} className="slide">
      <h2 className="p2-h" style={abs({ left: 144, top: 150, margin: 0, fontSize: 104, fontWeight: 700,
        letterSpacing: "-0.035em", lineHeight: 1.02 })}>
        She can’t reach the person<br /><span className="hl">who can say yes.</span>
      </h2>

      <p className="p2-close" style={abs({ right: 144, top: 900, width: 760, margin: 0, textAlign: "right", fontSize: 48, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1.2 })}>
        She can’t remember who.
      </p>

      <div className="p2-cam" style={abs({ inset: 0 })}>
        <svg viewBox="0 0 1920 1080" width={1920} height={1080} aria-hidden="true" style={abs({ inset: 0, overflow: "visible" })}>
          <path className="p2-route" d={ROUTE} fill="none" stroke="var(--purple)" strokeWidth="4" strokeLinecap="round" />
        </svg>

        <Disc className="p2-kay" x={KAY.x} y={KAY.y} size={150} initials="KB" />
        <Disc className="p2-maya" x={MAYA.x} y={MAYA.y} size={150} initials="ML" />
        <Disc className="p2-jordan" x={JORDAN.x} y={JORDAN.y} size={184} initials="JP" tone="accent" />

        <Caption className="p2-cap-kay" style={{ left: KAY.x - 75, top: KAY.y + 97 }} title="Kay Brooks" line="Creator" />
        <Caption className="p2-cap-maya" style={{ right: 1920 - (MAYA.x + 75), top: MAYA.y + 97, textAlign: "right" }}
          title="Maya Lee" line="Glow Recipe" />
        <Caption className="p2-cap-jordan" style={{ left: JORDAN.x - 300, width: 600, top: JORDAN.y + 106, textAlign: "center" }}
          title="Jordan Park" line="Her friend" />

        {/* the cold DM, sent and read */}
        <div className="p2-msg" style={abs({ right: 1920 - 1480, top: 424, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 10 })}>
          <div className="p2-bubble" style={{ whiteSpace: "nowrap", padding: "24px 36px", borderRadius: "44px 44px 12px 44px",
            background: IMESSAGE, color: "var(--paper)", fontSize: 36, fontWeight: 500, lineHeight: 1.3 }}>
            Hi Maya! Huge fan of Glow Recipe.<br />Open to a collab?
          </div>
          <div className="p2-read" style={{ ...sub, fontSize: 24, paddingRight: 10 }}>
            <span style={{ fontWeight: 600 }}>Read</span> 9:41
          </div>
        </div>
      </div>

      <div className="example-tag">Example · names are illustrative</div>
    </div>
  );
}

const def: SlideDef = {
  id: "problem", title: "The problem", section: "The problem", steps: 3, Slide,
  notes: `[s0] Meet Kay, our example creator. She has 40k followers and she wants her first brand deal. The person who can say yes is Maya, who runs creator partnerships at Glow Recipe.

[s1] So Kay does what everyone does: she sends a cold DM. Read at 9:41. No reply. That's how most cold pitches to a brand end.

[s2] Here's the thing. Kay already knows Jordan, and Jordan knows Maya. A friend's intro gets read in a way a cold DM doesn't. She just can't remember who that friend is.

[→ next] Ask her to list everyone she knows who knows someone at that brand, and she'll draw a blank. Show her the faces, though, and she'll spot Jordan in a second.`,
};
export default def;
