// Beats 8, 9, 11: recognition on the orbit, the path racing and locking, the constellation close.
import React from "react";
import { basis, camAt, withDrift, ramp, E, V3, project, clamp01, lerp, Basis, toCam, vertical } from "../engine/math";
import { Space, Dust, Node, Thread, Plane, G, rgba, threadPoint, useBasis } from "../engine/Space";
import { StepLabel, PageCard, Chip, pop, Lockup, archPoint, Words } from "../kit";
import { KAY, MAYA, LENA, ORBIT, RING_R, ringPos, jordanPos, orbitPos, TARGETS, PATH, MESSAGE, CREDIT_LINES, DEV_NEAR, LENA_NEAR, satellite } from "../world";
import { POSE, at } from "../cams";
import { Cluster, makeBeat, anchor, fade, devPos } from "./common";

/** A tilted orbit ring drawn as a faint projected ellipse. */
const RingLine: React.FC<{ center: V3; r: number; opacity: number; color?: string }> = ({ center, r, opacity, color = G.purpleSoft }) => {
  const b = useBasis();
  if (opacity <= 0.01) return null;
  const pts: string[] = [];
  for (let k = 0; k <= 120; k++) {
    const p = project(b, ringPos(center, r, (k / 120) * Math.PI * 2));
    if (p.visible) pts.push(`${pts.length ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
  }
  return (
    <svg width={b.W} height={b.H} style={{ position: "absolute", inset: 0, zIndex: 5 }}>
      <path d={pts.join("")} fill="none" stroke={color} strokeOpacity={0.1 * opacity} strokeWidth={8} />
      <path d={pts.join("")} fill="none" stroke={color} strokeOpacity={0.32 * opacity} strokeWidth={1.4} />
    </svg>
  );
};

// ─── Beat 8 · Recognition ──────────────────────────────────────────────────────────────────
export const Beat08 = makeBeat("b08", ({ t, gt, type }) => {
  const cam = withDrift(camAt([at(0, { ...POSE.gateBreak, pos: [2100, -470, 4300] }), at(2.6, POSE.orbit, E.cam), at(9, { ...POSE.orbit, pos: [1880, -1080, 4850], look: [1880, -400, 6050] }, E.soft)], t), gt, 0.5);
  const jZ = basis(cam);
  const Zj = toCam(jZ, jordanPos(gt))[2];
  const b = basis({ ...cam, focus: lerp(cam.focus, Zj, ramp(t, 2.4, 4.4, E.inOut)) });
  const TAP = 4.6;
  const jordan = ramp(t, TAP + 0.05, TAP + 0.8, E.out);
  const jp = jordanPos(gt);
  const ja = project(b, jp);
  const chip = pop(t, TAP + 0.5, 170, 14);
  const space = (
    <Space basis={b}>
      <Dust t={gt} center={[1800, -500, 5200]} spread={[5000, 3500, 6000]} count={220} />
      <RingLine center={MAYA} r={RING_R[0]} opacity={fade(t, 0.6, 2.2)} />
      <RingLine center={MAYA} r={RING_R[1]} opacity={fade(t, 0.9, 2.5) * 0.7} />
      <Cluster gt={gt} labels={1} orbitLabels={fade(t, 1.2, 2.6)} threads={1} targetGlow={0.3} devSink={1} dim={0.2} jordan={jordan} orbitBlur={ramp(t, 2.6, 4.2, E.inOut) * 4.5} satLabels={0} />
    </Space>
  );
  const front = (
    <>
      {/* tap: finger-press dot + two ripples on Jordan */}
      {t > TAP - 0.35 && t < TAP + 1.6 && ja.visible && (
        <svg width={b.W} height={b.H} style={{ position: "absolute", inset: 0, zIndex: 300003 }}>
          <circle cx={ja.x} cy={ja.y} r={34 * (1 - 0.25 * ramp(t, TAP - 0.1, TAP, E.inOut))} fill="#fff" opacity={0.22 * ramp(t, TAP - 0.35, TAP - 0.1) * (1 - ramp(t, TAP + 0.1, TAP + 0.4))} />
          {[0, 0.18].map((d, i) => {
            const k = ramp(t, TAP + d, TAP + d + 1.0, E.out);
            return k > 0 && k < 1 ? <circle key={i} cx={ja.x} cy={ja.y} r={20 + k * 110} fill="none" stroke={G.mint} strokeWidth={3 * (1 - k)} opacity={1 - k} /> : null;
          })}
        </svg>
      )}
      {chip > 0 && ja.visible && (
        <div style={{ position: "absolute", left: ja.x + 34, top: ja.y - 92, zIndex: 300004, transform: `scale(${chip})`, transformOrigin: "0 100%" }}>
          <Chip color={G.mint}><span style={{ width: 12, height: 12, borderRadius: 6, background: G.mint, boxShadow: `0 0 10px ${G.mint}` }} />Know well</Chip>
        </div>
      )}
      {type && <StepLabel n={2} text="who can introduce you" t={t} at={0.9} />}
    </>
  );
  return { space, front, anchors: { maya: anchor(b, MAYA), jordan: { x: ja.x, y: ja.y, s: ja.s, visible: ja.visible }, kay: anchor(b, KAY) } };
});

// ─── Beat 9 · The path ─────────────────────────────────────────────────────────────────────
const HOP1_BEND: V3 = [0, -1100, 0];
const HOP2_BEND: V3 = [0, -140, 0];
export const Beat09 = makeBeat("b09", ({ t, gt, fallbackUI, type }) => {
  const endB8 = { ...POSE.orbit, pos: [1880, -1080, 4850] as V3, look: [1880, -400, 6050] as V3 };
  const cam = withDrift(camAt([at(0, endB8), at(1.5, POSE.pathWide, E.inOut), at(4.6, { ...POSE.pathWide, pos: [380, -190, -1180] }, E.soft), at(7.0, POSE.hop, E.cam), at(14, { ...POSE.hop, pos: [1540, -960, 4050] }, E.soft)], t), gt, 0.5);
  // 9:16: back the wide shot off ~800 units so Kay (far left) sits inside the narrow frame's safe margin
  if (vertical()) cam.pos = [cam.pos[0], cam.pos[1], cam.pos[2] - 800 * ramp(t, 0, 1.5, E.inOut) * (1 - ramp(t, 4.6, 7.0, E.inOut))];
  const b = basis(cam);
  const jp = jordanPos(gt);
  const h1 = ramp(t, 1.9, 3.3, E.inOut);
  const h2 = ramp(t, 3.3, 4.1, E.inOut);
  const LOCK = 4.15;
  const lock = t > LOCK ? Math.exp(-(t - LOCK) * 3) : 0;
  const jPing = t > 3.3 ? Math.exp(-(t - 3.3) * 4) : 0;
  const receipt = pop(t, 6.2, 120, 15);
  const mid = threadPoint(jp, MAYA, HOP2_BEND, 0.5);
  const recPos: V3 = [mid[0] - 60, mid[1] - 330 - receipt * 40, mid[2] - 120];
  const space = (
    <Space basis={b}>
      <Dust t={gt} center={[900, -300, 2500]} spread={[7000, 4200, 11000]} count={260} />
      <Cluster gt={gt} orbitLabels={0.5} threads={1} targetGlow={0.3} devSink={1} dim={0.2 * fade(t, 1, 3)} jordan={1} orbitBlur={3} skipJordan satLabels={0} labels={0} />
      <Thread a={KAY} b={jp} bend={HOP1_BEND} to={h1} color={G.mint} width={3.2 + lock * 2} glow={1.2 + lock} />
      <Thread a={jp} b={MAYA} bend={HOP2_BEND} to={h2} color={G.mint} width={3.2 + lock * 2} glow={1.2 + lock} />
      <Node pos={KAY} r={15} color={G.mint} glow={1 + lock} label="Kay Brooks" sub="you" labelSide="right" labelScale={1.1} ring={lock} />
      <Node pos={jp} r={14} color={G.mint} glow={1 + jPing + lock} ring={Math.max(jPing, lock)} label="Jordan Park" sub={PATH.hop1} labelScale={1.05} labelSide="above" />
      <Node pos={MAYA} r={16} color={G.mist} glow={0.9 + lock * 1.2} ring={ramp(t, 4.0, 4.4) * 0.9} label={TARGETS[0].name} sub={`${TARGETS[0].role} · ${TARGETS[0].org}`} labelScale={1.05} />
      <Plane pos={recPos} w={720} h={250} billboard fixed opacity={clamp01(receipt * 1.4)} blur={false} zBias={600}>
        <PageCard data={{ domain: "creatorweek.example", path: "/2025/panels", title: "Receipt for this hop", line: PATH.receipt, mark: PATH.receipt }} w={720} h={250} mark={ramp(t, 6.8, 7.8, E.inOut)} />
      </Plane>
    </Space>
  );
  // the ask, typing itself (fallback; the UI agent's message component can replace it via overlay)
  const msgIn = ramp(t, 8.0, 8.7, E.expo);
  const typed = MESSAGE.toB.slice(0, Math.round(MESSAGE.toB.length * ramp(t, 8.5, 13.2, E.soft)));
  const ka = project(b, KAY), ja = project(b, jp);
  const front = (
    <>
      {lock > 0.02 && ka.visible && (
        <svg width={b.W} height={b.H} style={{ position: "absolute", inset: 0, zIndex: 300001 }}>
          {[ka, ja].map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={30 + (1 - lock) * 160} fill="none" stroke={G.mint} strokeWidth={4 * lock} opacity={lock} />)}
        </svg>
      )}
      {fallbackUI && msgIn > 0 && (
        <div style={{ position: "absolute", right: 90, bottom: 90, width: 760, zIndex: 300003, opacity: msgIn, transform: `translateY(${(1 - msgIn) * 40}px)` }}>
          <div style={{ padding: "26px 32px", borderRadius: 28, background: "linear-gradient(155deg, rgba(190,200,255,0.24), rgba(50,60,160,0.3))", border: "1.5px solid rgba(220,225,255,0.32)", boxShadow: "0 30px 90px rgba(0,0,0,0.5)", color: G.mist }}>
            <div style={{ fontSize: 22, fontWeight: 650, color: G.mint }}>To Jordan · in your voice</div>
            <div style={{ fontSize: 26, lineHeight: 1.45, marginTop: 12, minHeight: 230 }}>{typed}</div>
          </div>
        </div>
      )}
      {type && <StepLabel n={3} text="what to say" t={t} at={6.5} />}
    </>
  );
  return { space, front, anchors: { kay: anchor(b, KAY), jordan: anchor(b, jp), maya: anchor(b, MAYA), receipt: anchor(b, recPos) } };
});

// ─── Beat 11 · Close: pull back to a constellation that resolves into the lockup ─────────────
function allNodes(gt: number): V3[] {
  const pts: V3[] = [KAY, MAYA, devPos(0), LENA];
  ORBIT.forEach((_, i) => pts.push(orbitPos(i, gt)));
  DEV_NEAR.forEach((_, i) => pts.push(satellite(devPos(0), i, DEV_NEAR.length, gt)));
  LENA_NEAR.forEach((_, i) => pts.push(satellite(LENA, i, LENA_NEAR.length, gt)));
  return pts;
}
const MS = 360;
export const Beat11 = makeBeat("b11", ({ t, gt, fallbackUI, type }) => {
  const cam = withDrift(camAt([at(0, POSE.pathWide), at(4.4, POSE.far, E.cam)], t), gt, 0.4);
  const b: Basis = basis(cam);
  const MC: [number, number] = [b.W / 2, b.H * 0.42];
  const MORPH0 = 3.4, MORPH1 = 5.3, LOCK = 5.4;
  const spaceO = 1 - fade(t, MORPH0, MORPH0 + 0.8);
  const nodes = allNodes(gt);
  const sc = MS / 64;
  const targetXY = (i: number, n: number): [number, number] => {
    // the first two points become the dots, the rest spread along the arch
    if (i === 0) return [MC[0] + (14 - 32) * sc, MC[1] + (44 - 32) * sc];
    if (i === 1) return [MC[0] + (50 - 32) * sc, MC[1] + (44 - 32) * sc];
    const [x, y] = archPoint((i - 2) / (n - 3));
    return [MC[0] + (x - 32) * sc, MC[1] + (y - 32) * sc];
  };
  const order = [0, 1, ...nodes.map((_, i) => i).slice(2)]; // Kay → left dot, Maya → right dot
  const jp = jordanPos(gt);
  const space = (
    <Space basis={b} vignette={1}>
      <Dust t={gt} center={[900, -300, 2500]} spread={[9000, 5000, 14000]} count={300} opacity={spaceO * 0.9 + 0.1} />
      <div style={{ opacity: spaceO }}>
        <Cluster gt={gt} labels={1 - fade(t, 0.5, 2.5)} orbitLabels={0} threads={1} targetGlow={0.4} jordan={1} />
        <Thread a={KAY} b={jp} bend={HOP1_BEND} color={G.mint} width={3.2} head={false} />
        <Thread a={jp} b={MAYA} bend={HOP2_BEND} color={G.mint} width={3.2} head={false} />
        <Node pos={KAY} r={15} color={G.mint} glow={1} label="Kay Brooks" labelOpacity={1 - fade(t, 0.5, 2.5)} labelSide="left" />
      </div>
    </Space>
  );
  const m = (i: number) => ramp(t, MORPH0 + (i % 7) * 0.06, MORPH1, E.inOut);
  const dots = nodes.map((p, idx) => {
    const i = order[idx];
    const pr = project(b, p);
    const [tx, ty] = targetXY(idx, nodes.length);
    const k = m(i);
    const x = lerp(pr.x, tx, k), y = lerp(pr.y, ty, k);
    const r = lerp(3, idx < 2 ? 5.5 * sc : 3.2 * sc, k);
    return { x, y, r, k, col: idx === 0 ? G.mint : G.mist };
  });
  const morphVis = t > MORPH0 - 0.3 && t < LOCK + 0.4;
  const solid = ramp(t, MORPH1 - 0.35, LOCK, E.inOut);
  const front = (
    <>
      {type && fallbackUI && <div style={{ position: "absolute", left: 0, right: 0, top: 820, zIndex: 300003 }}><Words text="Text it, too." t={t} at={0.4} out={2.6} size={64} highlight={["Text"]} /></div>}
      {morphVis && (
        <svg width={b.W} height={b.H} style={{ position: "absolute", inset: 0, zIndex: 300001 }}>
          {dots.map((d, i) => (
            <g key={i} opacity={1 - (t > LOCK ? ramp(t, LOCK, LOCK + 0.4) : 0)}>
              <circle cx={d.x} cy={d.y} r={d.r * 3} fill={d.col} opacity={0.12} />
              <circle cx={d.x} cy={d.y} r={d.r} fill={d.col} />
            </g>
          ))}
          <path d={Array.from({ length: 49 }, (_, k) => { const [x, y] = archPoint(k / 48); return `${k ? "L" : "M"}${MC[0] + (x - 32) * sc} ${MC[1] + (y - 32) * sc}`; }).join("")} fill="none" stroke="#fff" strokeWidth={6 * sc} strokeLinecap="round" opacity={solid} />
        </svg>
      )}
      <Lockup t={t} at={LOCK} center={MC} bigSize={MS} tagline={CREDIT_LINES.tagline} />
    </>
  );
  return { space, front, anchors: { kay: anchor(b, KAY), maya: anchor(b, MAYA) } };
});
