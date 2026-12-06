// Beats 4–6: research their side (dive through page cards), the stale catch, the honesty gate.
import React from "react";
import { basis, camAt, withDrift, ramp, E, V3, project, toCam, clamp01, rnd, lerp3, add, vertical } from "../engine/math";
import { Space, Dust, Node, Thread, Plane, Shatter, G, rgba, threadPoint } from "../engine/Space";
import { Words, StepLabel, PageCard, Chip, pop } from "../kit";
import { KAY, CLUSTER, MAYA, LENA, PAGES, TARGETS, STALE, REJECTED, RUN } from "../world";
import { POSE, at } from "../cams";
import { Cluster, makeBeat, anchor, fade, devPos } from "./common";

// ─── fallback target card (billboard glass card above a target node) ────────────────────────
export const TargetCard3D: React.FC<{ pos: V3; i: number; rise: number; fill: number; sink?: number; stamp?: number; rank?: number }> = ({ pos, i, rise, fill, sink = 0, stamp = 0 }) => {
  const T = TARGETS[i];
  if (rise <= 0.001) return null;
  const p: V3 = [pos[0] + CARD_DX[i], pos[1] + CARD_DY[i] - rise * 40 + sink * 60, pos[2]];
  return (
    <Plane pos={p} w={430 * K} h={158 * K} billboard fixed opacity={clamp01(rise * 1.4) * (1 - sink * 0.55)} blur={false} zBias={400}>
      <div style={{ width: 430, height: 158, transform: `scale(${K})`, transformOrigin: "0 0", boxSizing: "border-box", padding: "22px 26px", borderRadius: 24, color: G.mist, fontFamily: G.font, position: "relative",
        background: "linear-gradient(155deg, rgba(190,200,255,0.24), rgba(60,70,170,0.18))", border: `1.5px solid ${sink > 0.2 ? "rgba(200,205,230,0.25)" : rgba(G.mint, 0.45)}`,
        boxShadow: `0 24px 60px rgba(2,4,20,0.5), 0 0 40px ${rgba(G.mint, 0.12 * (1 - sink))}`, filter: sink > 0 ? `saturate(${1 - sink * 0.8})` : undefined }}>
        <div style={{ fontSize: 32, fontWeight: 750, letterSpacing: "-0.015em" }}>{T.name}</div>
        <div style={{ fontSize: 20, fontWeight: 500, color: G.purpleSoft, marginTop: 4 }}>{T.role} · {T.org}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 16 }}>
          <div style={{ flex: 1, height: 8, borderRadius: 4, background: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
            <div style={{ width: `${T.fit * 100 * fill}%`, height: "100%", borderRadius: 4, background: `linear-gradient(90deg, ${G.purple}, ${G.mint})` }} />
          </div>
          <div style={{ fontSize: 20, fontWeight: 700, color: G.mint, width: 64, textAlign: "right" }}>{Math.round(T.fit * 100 * fill)}%</div>
        </div>
        {stamp > 0.001 && (
          <div style={{ position: "absolute", left: -22, top: -30, padding: "10px 22px", borderRadius: 12, border: `4px solid ${G.red}`, color: G.red, fontSize: 30, fontWeight: 800, letterSpacing: "0.02em",
            background: "rgba(30,8,24,0.75)", transform: `rotate(-8deg) scale(${1 + (1 - Math.min(1, stamp)) * 0.9})`, opacity: clamp01(stamp * 2), boxShadow: `0 0 30px ${rgba(G.red, 0.35)}` }}>{STALE.stamp}</div>
        )}
      </div>
    </Plane>
  );
};

const K = 1.35;
const CARD_DX = [0, -150, 150];
const CARD_DY = [-420, -250, -250];
const TPOS = (sink = 0): V3[] => [MAYA, devPos(sink), LENA];

/** The paste moment. Fades in over the last 0.5 s of B03 (t = -0.5..0 on B04's clock). */
export const InputCard: React.FC<{ t: number; W: number; H: number }> = ({ t, W, H }) => {
  const inputO = fade(t, -0.5, 0) * (1 - fade(t, 2.3, 2.9));
  if (inputO <= 0) return null;
  const url = RUN.me.store;
  const goal = RUN.goalTyped;
  const nUrl = Math.round(url.length * ramp(t, 0.35, 1.15, E.soft));
  const nGoal = Math.round(goal.length * ramp(t, 1.2, 2.0, E.soft));
  return (
    <div style={{ position: "absolute", left: W / 2, top: H * 0.46, zIndex: 300003, transform: `translate(-50%,-50%) scale(${0.94 + 0.06 * inputO - fade(t, 2.3, 2.9) * 0.15})`, opacity: inputO, fontFamily: G.font }}>
      <div style={{ width: Math.min(900, W - 80), boxSizing: "border-box", padding: "30px 40px", borderRadius: 34, background: "linear-gradient(155deg, rgba(190,200,255,0.22), rgba(60,70,170,0.2))", border: "1.5px solid rgba(220,225,255,0.35)", boxShadow: "0 30px 90px rgba(0,0,0,0.5)", color: G.mist }}>
        <div style={{ fontSize: 22, fontWeight: 600, color: G.purpleSoft }}>Your Stan Store</div>
        <div style={{ fontSize: 46, fontWeight: 700, marginTop: 6, letterSpacing: "-0.02em", minHeight: 58 }}>{url.slice(0, nUrl)}<span style={{ opacity: nUrl < url.length && t < 1.2 ? 1 : 0, color: G.mint }}>|</span></div>
        <div style={{ height: 1, background: "rgba(255,255,255,0.15)", margin: "20px 0" }} />
        <div style={{ fontSize: 22, fontWeight: 600, color: G.purpleSoft }}>Your goal</div>
        <div style={{ fontSize: 40, fontWeight: 650, marginTop: 6, minHeight: 50 }}>{goal.slice(0, nGoal)}<span style={{ opacity: t > 1.2 && nGoal < goal.length ? 1 : 0, color: G.mint }}>|</span></div>
      </div>
    </div>
  );
};

// ─── Beat 4 · Research their side ──────────────────────────────────────────────────────────
const LINE_A: V3 = [700, -200, -700];
const LINE_B: V3 = [1650, -460, 2500];
const CARDS = PAGES.map((d, i) => {
  const side = i % 2 ? 1 : -1;
  const base = lerp3(LINE_A, LINE_B, (i + 0.6) / PAGES.length);
  return { d, side, pos: add(base, [side * (430 + rnd(`pc${i}`) * 200), (rnd(`py${i}`) - 0.5) * 460, 0]) as V3, yaw: -side * (0.38 + rnd(`pw${i}`) * 0.15), pitch: (rnd(`pp${i}`) - 0.5) * 0.12 };
});

export const Beat04 = makeBeat("b04", ({ t, gt, fallbackUI, type }) => {
  const cam = withDrift(camAt([at(0, POSE.title), at(2.6, POSE.dive0, E.inOut), at(8.8, POSE.arrive, E.cam), at(15, POSE.targets, E.soft)], t), gt, 0.5);
  const b = basis(cam);
  const glow = ramp(t, 9.2, 10.4, E.inOut);
  const space = (
    <Space basis={b}>
      <Dust t={gt} center={[1100, -300, 2000]} spread={[6000, 3600, 11000]} count={260} />
      <Node pos={KAY} r={13} color={G.mint} glow={0.8} />
      <Cluster gt={gt} opacity={0.75 + 0.25 * fade(t, 3, 8)} labels={ramp(t, 7.4, 8.8) * (fallbackUI ? 1 : 1 - ramp(t, 9.2, 9.7))} threads={0.6 + 0.4 * ramp(t, 3.6, 9.2, E.inOut)} targetGlow={glow} />
      {CARDS.map((c, i) => {
        const CW = 660, CH = 270;
        const Z = toCam(b, c.pos)[2];
        const mark = ramp(-Z, -2300, -1500, E.inOut);
        const o = clamp01((Z - 150) / 500) * fade(t, 1.8, 3.2);
        return (
          <Plane key={i} pos={c.pos} w={CW} h={CH} yaw={c.yaw} pitch={c.pitch} opacity={o}>
            <PageCard data={c.d} w={CW} h={CH} mark={mark} />
          </Plane>
        );
      })}
      {fallbackUI && TPOS().map((p, i) => <TargetCard3D key={i} pos={p} i={i} rise={pop(t, 9.7 + i * 0.22, 120, 14)} fill={ramp(t, 10.1 + i * 0.22, 11.5 + i * 0.22, E.out)} />)}
    </Space>
  );
  const front = (
    <>
      <InputCard t={t} W={b.W} H={b.H} />
      {type && <StepLabel n={1} text="who can say yes" t={t} at={9.4} />}
    </>
  );
  return { space, front, anchors: { maya: anchor(b, MAYA), dev: anchor(b, devPos(0)), lena: anchor(b, LENA), kay: anchor(b, KAY) } };
});

// ─── Beat 5 · Stale catch ──────────────────────────────────────────────────────────────────
export const Beat05 = makeBeat("b05", ({ t, gt, fallbackUI, type }) => {
  const cam = withDrift(camAt([at(0, POSE.targets), at(2.2, POSE.stale, E.inOut), at(6, { ...POSE.stale, pos: [1660, -560, 3860] }, E.soft)], t), gt, 0.5);
  const b = basis(cam);
  const sink = ramp(t, 3.3, 5.2, E.inOut);
  const stamp = t > 2.5 ? Math.max(0, pop(t, 2.5, 260, 16)) : 0;
  const dev = devPos(sink);
  const postIn = ramp(t, 0.5, 1.4, E.expo);
  const postPos: V3 = [DEVX() - 120 + (1 - postIn) * -500, devPos(0)[1] + 430, devPos(0)[2] - 600];
  const space = (
    <Space basis={b}>
      <Dust t={gt} center={[1100, -300, 2000]} spread={[6000, 3600, 11000]} count={260} />
      <Cluster gt={gt} labels={fallbackUI ? 1 : 0} threads={1} targetGlow={1} devSink={sink} />
      {fallbackUI && TPOS(sink).map((p, i) => <TargetCard3D key={i} pos={p} i={i} rise={1} fill={1} sink={i === STALE.index ? sink : 0} stamp={i === STALE.index ? stamp : 0} />)}
    </Space>
  );
  const postO = postIn * (1 - fade(t, 4.4, 5.4));
  const front = (
    <>
      {type && <StepLabel n={1} text="who can say yes" t={t} at={-1} />}
      {fallbackUI && postO > 0 && (
        <div style={{ position: "absolute", left: 110 + (1 - postIn) * -260, top: 770, zIndex: 300003, opacity: postO, transform: `perspective(1600px) rotateY(${(1 - postIn) * 18 + 6}deg)`, transformOrigin: "0 50%" }}>
          <PageCard data={{ domain: STALE.domain, path: "/posts", title: STALE.source, line: STALE.reason, mark: STALE.highlight }} w={680} h={240} mark={ramp(t, 1.5, 2.2, E.inOut)} tone="red" />
        </div>
      )}
    </>
  );
  return { space, front, anchors: { maya: anchor(b, MAYA), dev: anchor(b, dev), lena: anchor(b, LENA) } };
});
const DEVX = () => devPos(0)[0];

// ─── Beat 6 · The honesty gate (hero): the Maya ↔ Lena link shatters ─────────────────────────
const PAGE_POS: V3 = [2330, -880, 5500];
const BEND: V3 = [0, -230, -60];
export const Beat06 = makeBeat("b06", ({ t, gt, fallbackUI, type }) => {
  const cam = withDrift(camAt([
    // shatter lands on t = 4.0 (the music hit); 9.4–11.6 is kept calm for the editor's live-run insert
    at(0, POSE.stale), at(1.9, POSE.gatePage, E.cam), at(3.0, { ...POSE.gatePage, pos: [2330, -985, 4430] }, E.soft),
    at(3.85, POSE.gateBreak, E.inOut), at(13, { ...POSE.gateBreak, pos: [2060, -420, 4080], look: [2150, -380, 5870], roll: -0.015 }, E.inOut),
  ], t), gt, 0.45);
  // 9:16: back off for the break so Maya and Lena both stay in the narrow frame
  if (vertical()) cam.pos = [cam.pos[0], cam.pos[1], cam.pos[2] - 900 * ramp(t, 3.1, 3.9, E.inOut)];
  const b = basis(cam);
  const PW = vertical() ? 680 : 960, PH = vertical() ? 640 : 470;
  const draw = ramp(t, 0.15, 1.3, E.inOut);
  const red = ramp(t, 3.1, 3.5, E.inOut);
  const BREAK = 4.0;
  const tremble = t > 3.4 && t < BREAK ? Math.sin(t * 90) * 6 * ramp(t, 3.4, BREAK) : 0;
  const a: V3 = [MAYA[0], MAYA[1] + tremble, MAYA[2]];
  const l: V3 = [LENA[0], LENA[1] - tremble, LENA[2]];
  const shatterT = Math.max(0, (t - BREAK) * 0.72);
  const labelVis = 1 - fade(t, 1.0, 1.5) + fade(t, 3.2, 3.8);
  const pageO = fade(t, 0.9, 1.5) * (1 - fade(t, 3.0, 3.5));
  const claimed = ramp(t, 1.2, 1.8, E.expo);
  const scan = ramp(t, 1.95, 2.95, E.inOut); // scan head through the page lines
  const verdict = pop(t, 3.0, 200, 14);
  const mid = threadPoint(MAYA, LENA, BEND, 0.5);
  const mp = project(b, mid);
  const flash = t > BREAK ? Math.exp(-(t - BREAK) * 5) : 0;
  const space = (
    <Space basis={b}>
      <Dust t={gt} center={[1800, -400, 5000]} spread={[5000, 3000, 6000]} count={240} />
      <Cluster gt={gt} labels={0} threads={1} targetGlow={0.5} devSink={1} dim={0.25 + 0.3 * fade(t, 0.8, 2)} />
      {t < BREAK && <Thread a={a} b={l} bend={BEND} to={draw} color={red > 0.5 ? G.red : "#B8A8FF"} width={3.4 + red * 1.4} glow={1.4 + red * 0.6} />}
      {t >= BREAK && <Shatter a={MAYA} b={LENA} bend={BEND} t={shatterT} count={360} color={G.red} spread={1.5} width={3.2} />}
      <Node pos={MAYA} r={15} color={G.mist} glow={0.9} label={TARGETS[0].name} sub={TARGETS[0].org} labelScale={1.3} labelOpacity={labelVis} />
      <Node pos={LENA} r={15} color={G.mist} glow={0.9 + red * 0.3} label={TARGETS[2].name} sub={TARGETS[2].org} labelScale={1.3} labelOpacity={labelVis} />
      <Plane pos={PAGE_POS} w={PW} h={PH} billboard opacity={pageO} zBias={3000}>
        <div style={{ width: PW, height: PH, boxSizing: "border-box", borderRadius: 28, padding: "30px 36px", color: G.mist, position: "relative", overflow: "hidden",
          background: "linear-gradient(155deg, rgba(190,200,255,0.22), rgba(50,60,160,0.22))", border: "1.5px solid rgba(220,225,255,0.3)", boxShadow: "0 30px 90px rgba(2,4,20,0.6)" }}>
          <div style={{ fontSize: 22, fontWeight: 600, color: G.purpleSoft }}>{REJECTED.domain}<span style={{ opacity: 0.6 }}>{REJECTED.path}</span></div>
          <div style={{ fontSize: 34, fontWeight: 750, marginTop: 8 }}>{REJECTED.title}</div>
          <div style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 14 }}>
            {REJECTED.page.map((line, i) => {
              const k = clamp01(scan * REJECTED.page.length - i);
              const scanning = k > 0 && k < 1;
              return (
                <div key={i} style={{ fontSize: 29, lineHeight: 1.36, padding: "6px 14px", borderRadius: 10, position: "relative", transformOrigin: "0 50%", transform: scanning ? "scale(1.04)" : undefined,
                  background: scanning ? "rgba(255,255,255,0.10)" : "transparent", color: k >= 1 ? "rgba(242,244,248,0.5)" : "rgba(242,244,248,0.9)" }}>
                  {line}
                  {k >= 1 && <span style={{ position: "absolute", right: -6, top: 4, fontSize: 22, fontWeight: 800, color: G.red, opacity: ramp(k, 0.99, 1) }}>✕</span>}
                </div>
              );
            })}
          </div>
          {/* scan bar */}
          {scan > 0 && scan < 1 && <div style={{ position: "absolute", left: 0, right: 0, top: 140 + scan * (PH - 170), height: 3, background: "#ffffff", boxShadow: "0 0 20px rgba(255,255,255,0.8)", opacity: 0.75 }} />}
        </div>
      </Plane>
    </Space>
  );
  const front = (
    <>
      {/* the claimed quote, pinned above the page */}
      {claimed > 0 && pageO > 0 && (
        <div style={{ position: "absolute", left: b.W / 2, top: vertical() ? 140 : 46, zIndex: 300003, transform: `translate(-50%, ${(1 - claimed) * -20}px)`, opacity: claimed * pageO, width: Math.min(1500, b.W - 100), textAlign: "center" }}>
          <div style={{ fontSize: 26, fontWeight: 700, color: G.purpleSoft, letterSpacing: "0.04em", textTransform: "uppercase" }}>The proposed link says</div>
          <div style={{ fontSize: 50, fontWeight: 700, color: G.mist, marginTop: 8, lineHeight: 1.18, letterSpacing: "-0.02em" }}>“{REJECTED.claimed}”</div>
        </div>
      )}
      {verdict > 0 && (
        <div style={{ position: "absolute", left: b.W / 2, top: b.H - (vertical() ? 260 : 140), zIndex: 300004, transform: `translate(-50%,-50%) scale(${0.6 + 0.4 * verdict})`, opacity: clamp01(verdict * 2) * (1 - fade(t, 5.0, 5.5)) }}>
          <Chip color={G.red} style={{ fontSize: 44, padding: "18px 38px", color: "#fff", background: "rgba(60,10,30,0.85)" }}>✕ {REJECTED.reason}</Chip>
        </div>
      )}
      {flash > 0.01 && <div style={{ position: "absolute", left: mp.x - 500, top: mp.y - 500, width: 1000, height: 1000, zIndex: 300000, borderRadius: "50%", mixBlendMode: "plus-lighter", background: `radial-gradient(circle, ${rgba("#ffffff", 0.7 * flash)} 0%, ${rgba(G.red, 0.35 * flash)} 25%, transparent 60%)` }} />}
      {type && fallbackUI && (
        <div style={{ position: "absolute", left: 0, right: 0, top: b.H - (vertical() ? 520 : 250), zIndex: 300003, display: "flex", flexDirection: "column", alignItems: "center", gap: 22 }}>
          {/* the rule, stated neutrally: nothing here "passes" */}
          <div style={{ fontSize: 40, fontWeight: 700, color: G.mist, letterSpacing: "-0.02em", opacity: ramp(t, 5.2, 5.8, E.expo), transform: `translateY(${(1 - ramp(t, 5.2, 5.8, E.expo)) * 20}px)` }}>A link survives only with:</div>
          <div style={{ display: "flex", gap: 22, flexWrap: "wrap", justifyContent: "center", maxWidth: b.W - 80 }}>
            {REJECTED.rule.map((r, i) => {
              const k = ramp(t, 5.6 + i * 0.3, 6.4 + i * 0.3, E.expo);
              const breathe = 0.5 + 0.5 * Math.sin(gt * 1.6 + i * 1.1); // slow glow so the hold never freezes
              return (
                <div key={i} style={{ opacity: k, transform: `translateY(${(1 - k) * 30}px)` }}>
                  <Chip color={G.purpleSoft} style={{ fontSize: 38, padding: "14px 30px", boxShadow: `0 0 ${18 + breathe * 22}px ${rgba(G.purpleSoft, 0.12 + breathe * 0.16)}, 0 12px 30px rgba(0,0,0,0.35)` }}>
                    <span style={{ display: "inline-block", width: 22, height: 22, borderRadius: 11, border: `3px solid ${G.purpleSoft}`, boxSizing: "border-box" }} />{r}
                  </Chip>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
  return { space, front, anchors: { maya: anchor(b, MAYA), lena: anchor(b, LENA), page: anchor(b, PAGE_POS), break: { x: mp.x, y: mp.y, s: mp.s, visible: mp.visible } } };
});

export { CLUSTER };
