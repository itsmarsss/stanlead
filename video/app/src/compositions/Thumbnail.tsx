// 1280×720 thumbnail: the honesty idea as a graphic (no mock names, no live counts beside UI).
import React from "react";
import { AbsoluteFill } from "remotion";
import { BridgeMark, Kicker } from "../components/primitives";
import { C, FONT } from "../theme";

// 12 proposed links around a target; 3 kept (mint), 9 thrown out (faint, dashed).
const NODES = Array.from({ length: 12 }, (_, i) => {
  const ring = i % 3 === 0 ? 150 : i % 3 === 1 ? 225 : 300;
  const a = (i / 12) * Math.PI * 2 + (i % 3) * 0.35 - 0.6;
  return { x: Math.cos(a) * ring, y: Math.sin(a) * ring, kept: i === 1 || i === 6 || i === 10 };
});

export function Thumbnail() {
  return (
    <AbsoluteFill style={{ background: C.navy, fontFamily: FONT, color: C.white, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: "radial-gradient(700px 500px at 0% 100%, rgba(99,85,255,.35), transparent 70%)" }} />
      <svg viewBox="-360 -360 720 720" width={820} height={820} style={{ position: "absolute", right: -150, top: -50 }}>
        {[150, 225, 300].map((r) => <circle key={r} r={r} fill="none" stroke={C.mint} strokeOpacity={0.18} strokeWidth={1.2} />)}
        {NODES.map((n, i) => (
          <line key={`l${i}`} x1={0} y1={0} x2={n.x} y2={n.y} stroke={n.kept ? C.mint : C.mist} strokeOpacity={n.kept ? 0.9 : 0.16} strokeWidth={n.kept ? 3 : 1.5} strokeDasharray={n.kept ? undefined : "3 8"} />
        ))}
        {NODES.map((n, i) => (
          <circle key={`n${i}`} cx={n.x} cy={n.y} r={n.kept ? 15 : 11} fill={n.kept ? C.mint : "rgba(255,255,255,.04)"} stroke={n.kept ? C.mint : "rgba(242,244,248,.3)"} strokeWidth={2} />
        ))}
        <circle r={34} fill={C.purple} />
        <circle r={52} fill="none" stroke={C.purple} strokeOpacity={0.4} strokeWidth={2} />
      </svg>
      <div style={{ position: "absolute", left: 72, top: 64, display: "flex", alignItems: "center", gap: 18 }}>
        <BridgeMark size={52} />
        <div style={{ fontWeight: 800, fontSize: 46, letterSpacing: "-0.03em" }}>Bridge</div>
      </div>
      <div style={{ position: "absolute", left: 72, bottom: 72, width: 700 }}>
        <Kicker size={22} style={{ marginBottom: 18 }}>Proof, not plausibility</Kicker>
        <div style={{ fontWeight: 800, fontSize: 74, lineHeight: 1.04, letterSpacing: "-0.025em" }}>
          We threw out <span style={{ color: C.mint }}>3 of every 4</span> links our AI proposed
        </div>
      </div>
    </AbsoluteFill>
  );
}
