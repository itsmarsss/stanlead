// Beats 1–3: cold open (you, alone), the gap (a cold DM dies in the void), the title fold.
import React from "react";
import { basis, camAt, withDrift, ramp, E, V3, qbez, project, lerp, clamp01 } from "../engine/math";
import { Space, Dust, Node, Thread, Plane, G, rgba } from "../engine/Space";
import { Words, Lockup, archPoint, pop } from "../kit";
import { KAY, CLUSTER, EXAMPLE_LABEL, CREDIT_LINES } from "../world";
import { POSE, at } from "../cams";
import { InputCard } from "./Middle";
import { Cluster, makeBeat, anchor, fade } from "./common";

const kayBreath = (gt: number) => 0.75 + 0.22 * Math.sin(gt * 2.1);

// ─── Beat 1 · Cold open ────────────────────────────────────────────────────────────────────
export const Beat01 = makeBeat("b01", ({ t, gt, type }) => {
  const cam = withDrift(camAt([at(0, POSE.open0), at(7, POSE.open1, E.soft)], t), gt, 0.6);
  const b = basis(cam);
  const kay = pop(t, 2.1, 90, 11);
  const space = (
    <Space basis={b}>
      <Dust t={gt} opacity={fade(t, 1.2, 4.5)} center={[900, -200, 2500]} />
      <Cluster gt={gt} opacity={0.55 * fade(t, 3.4, 6.2)} labels={0} threads={0.45} />
      <Node pos={KAY} r={13} color={G.mint} glow={kayBreath(gt)} scale={kay} label="Kay Brooks" sub="you" labelOpacity={ramp(t, 2.9, 3.6)} labelSide="right" labelScale={1.1} />
    </Space>
  );
  const front = type ? (
    <>
      <div style={{ position: "absolute", left: 0, right: 0, top: b.H / 2 - 40, zIndex: 300003 }}>
        <Words text={EXAMPLE_LABEL} t={t} at={0.2} out={2.7} size={30} weight={600} color={G.purpleSoft} stagger={0.04} />
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: b.H / 2 + 160, zIndex: 300003 }}>
        <Words text="You want a brand deal." t={t} at={3.3} out={6.35} size={92} highlight={["brand", "deal"]} />
      </div>
    </>
  ) : null;
  return { space, front, anchors: { kay: anchor(b, KAY), cluster: anchor(b, CLUSTER) } };
});

// ─── Beat 2 · The gap: a cold DM arcs out, gets "Seen", and dies in the void ──────────────────
const DM_CTRL: V3 = [700, -650, 2000];
const DM_END: V3 = [CLUSTER[0] - 120, CLUSTER[1] + 40, CLUSTER[2] - 300];
export const Beat02 = makeBeat("b02", ({ t, gt }) => {
  const cam = withDrift(camAt([at(0, POSE.open1), at(5.6, POSE.gap, E.cam)], t), gt, 0.6);
  const b = basis(cam);
  // the DM flies out fast, decelerates and stalls well short of the brand
  const u = 0.58 * ramp(t, 0.9, 3.6, E.out);
  const drop = ramp(t, 3.7, 5.6, E.in);
  const p = qbez(KAY, DM_CTRL, DM_END, u);
  const dmPos: V3 = [p[0], p[1] - 70 + drop * 260, p[2]];
  const dmO = fade(t, 0.8, 1.2) * (1 - fade(t, 3.9, 5.4));
  const seen = ramp(t, 3.0, 3.5, E.expo) * (1 - fade(t, 4.3, 5.0));
  const trailTo = u / 1;
  const space = (
    <Space basis={b}>
      <Dust t={gt} center={[900, -200, 2500]} />
      <Cluster gt={gt} opacity={0.55 + 0.2 * fade(t, 1, 4)} labels={0} threads={0.45 + 0.2 * fade(t, 1, 5)} />
      <Thread a={KAY} b={DM_END} bend={[DM_CTRL[0] - (KAY[0] + DM_END[0]) / 2, DM_CTRL[1] - (KAY[1] + DM_END[1]) / 2, DM_CTRL[2] - (KAY[2] + DM_END[2]) / 2]} from={Math.max(0, trailTo - 0.3)} to={trailTo} color={G.purpleSoft} width={1.6} dash head={false} opacity={0.6 * (1 - fade(t, 3.4, 4.8))} glow={0.5} />
      <Node pos={KAY} r={13} color={G.mint} glow={kayBreath(gt)} label="Kay Brooks" sub="you" labelSide="right" labelScale={1.1} labelOpacity={1 - fade(t, 3.5, 5)} />
      <Plane pos={dmPos} w={470} h={150} billboard fixed opacity={dmO} blur={false}>
        <div style={{ width: "100%", height: "100%", position: "relative", fontFamily: G.font }}>
          <div style={{ padding: "26px 32px", borderRadius: "34px 34px 34px 10px", background: "linear-gradient(160deg, rgba(150,160,255,0.38), rgba(99,85,255,0.25))", border: "1.5px solid rgba(220,225,255,0.4)", color: G.mist, fontSize: 32, fontWeight: 600, lineHeight: 1.3, boxShadow: "0 24px 60px rgba(0,0,0,0.45)" }}>
            Hi! Love Dewline. Open to a collab?
          </div>
          <div style={{ position: "absolute", right: 14, top: 112, fontSize: 24, fontWeight: 600, color: G.purpleSoft, opacity: seen, transform: `translateY(${(1 - seen) * 8}px)` }}>Seen</div>
        </div>
      </Plane>
    </Space>
  );
  return { space, anchors: { kay: anchor(b, KAY), cluster: anchor(b, CLUSTER), dm: anchor(b, dmPos) } };
});

// ─── Beat 3 · Title: threads fold out of the void into the StanLead arch ──────────────────────
const MARK_SIZE = 360;
const FOLD_N = 9;
export const Beat03 = makeBeat("b03", ({ t, gt }) => {
  const cam = withDrift(camAt([at(0, POSE.gap), at(6, POSE.title, E.soft)], t), gt, 0.5);
  const b = basis(cam);
  const MARK_C: [number, number] = [b.W / 2, b.H * 0.42];
  const sink = fade(t, 0.2, 1.6);
  const out = fade(t, 5.1, 6.0); // hand the frame back to the space for the dive
  const kp = project(b, KAY), cp = project(b, CLUSTER);
  const sc = MARK_SIZE / 64;
  const archXY = (u: number): [number, number] => { const [x, y] = archPoint(u); return [MARK_C[0] + (x - 32) * sc, MARK_C[1] + (y - 32) * sc]; };
  const paths: React.ReactNode[] = [];
  const S = 48;
  for (let i = 0; i < FOLD_N; i++) {
    const m = ramp(t, 0.15 + i * 0.045, 1.2 + i * 0.035, E.inOut);
    const draw = ramp(t, 0.05 + i * 0.035, 0.7 + i * 0.035, E.out);
    const bow = (i - (FOLD_N - 1) / 2) * 70 - 120;
    const pts: string[] = [];
    for (let k = 0; k <= S; k++) {
      const u = (k / S) * draw;
      // start: a loose thread from you to the brand, bowed differently per strand
      const sx = lerp(kp.x, cp.x, u), sy = lerp(kp.y, cp.y, u) + Math.sin(u * Math.PI) * bow + Math.sin(u * 9 + i) * 10 * (1 - m);
      const [ax, ay] = archXY(u);
      // fold: per-point delay so the strand "zips" into the arch from both ends
      const mm = clamp01(m * 1.25 - Math.abs(u - 0.5) * 0.25);
      pts.push(`${k ? "L" : "M"}${lerp(sx, ax, mm).toFixed(1)} ${lerp(sy, ay, mm).toFixed(1)}`);
    }
    const col = i % 3 === 0 ? G.mint : i % 3 === 1 ? G.purpleSoft : G.mist;
    const merged = ramp(t, 1.15, 1.55, E.inOut);
    paths.push(
      <g key={i} opacity={(1 - merged * 0.85) * (1 - out)}>
        <path d={pts.join("")} fill="none" stroke={col} strokeOpacity={0.18} strokeWidth={10} strokeLinecap="round" />
        <path d={pts.join("")} fill="none" stroke={col} strokeOpacity={0.9} strokeWidth={2.2} strokeLinecap="round" />
      </g>,
    );
  }
  const dotL = pop(t, 1.25, 200, 12), dotR = pop(t, 1.38, 200, 12);
  const solid = ramp(t, 1.1, 1.5, E.inOut);
  const lockAt = 1.5;
  const lockOut = 5.5;
  const space = (
    <Space basis={b}>
      <Dust t={gt} center={[900, -200, 2500]} opacity={1 - 0.4 * sink} />
      <Cluster gt={gt} opacity={(0.75 - 0.35 * sink) + 0.25 * out} labels={0} threads={0.65} />
      <Node pos={KAY} r={13} color={G.mint} glow={kayBreath(gt)} opacity={1 - 0.5 * sink + 0.5 * out} />
    </Space>
  );
  const front = (
    <>
      <svg width={b.W} height={b.H} style={{ position: "absolute", inset: 0, zIndex: 300001, overflow: "visible" }}>
        <defs>
          <radialGradient id="foldGlow"><stop offset="0" stopColor={G.purple} stopOpacity={0.35} /><stop offset="1" stopColor={G.purple} stopOpacity={0} /></radialGradient>
        </defs>
        <ellipse cx={MARK_C[0]} cy={MARK_C[1] + 30} rx={520} ry={360} fill="url(#foldGlow)" opacity={ramp(t, 0.5, 1.6) * (1 - ramp(t, 2.0, 2.8)) * (1 - out)} />
        {paths}
        {/* the solid arch the strands become (until the tile takes over at lockAt) */}
        {t < lockAt + 0.2 && (
          <g opacity={solid * (1 - ramp(t, lockAt, lockAt + 0.2))}>
            <path d={Array.from({ length: 49 }, (_, k) => { const [x, y] = archXY(k / 48); return `${k ? "L" : "M"}${x} ${y}`; }).join("")} fill="none" stroke="#fff" strokeWidth={6 * sc} strokeLinecap="round" />
            <circle cx={MARK_C[0] + (14 - 32) * sc} cy={MARK_C[1] + (44 - 32) * sc} r={5.5 * sc * dotL} fill="#fff" />
            <circle cx={MARK_C[0] + (50 - 32) * sc} cy={MARK_C[1] + (44 - 32) * sc} r={5.5 * sc * dotR} fill="#fff" />
          </g>
        )}
      </svg>
      <div style={{ position: "absolute", inset: 0, zIndex: 300002, background: `radial-gradient(60% 50% at 50% 45%, ${rgba(G.night, 0.35 * sink)}, transparent 80%)`, opacity: 1 - out }} />
      <Lockup t={t} at={lockAt} center={MARK_C} bigSize={MARK_SIZE} tagline={CREDIT_LINES.tagline} out={lockOut} markGlow={0} />
      {/* overlap into B04: the paste card fades in under the lockup's exit */}
      <InputCard t={t - 6} W={b.W} H={b.H} />
    </>
  );
  return { space, front, anchors: { kay: anchor(b, KAY), cluster: anchor(b, CLUSTER) } };
});
