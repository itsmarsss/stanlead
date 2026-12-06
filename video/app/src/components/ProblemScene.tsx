// S02: the problem, built entirely in motion graphics. Beat 1: a DM to a brand, "Seen", the
// typing dots appear and vanish, no reply. Beat 2: you and the brand as nodes; the direct dashed
// path stalls short. Beat 3: the people you know appear; one lights up and the Bridge curve runs
// through them to the brand. Synced to the VO's second sentence and the word "vouched".
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, EASE_IN_OUT, EASE_OUT, FONT } from "../theme";
import { FPS, Segment, wordTime } from "../timeline";
import { NavyBackdrop } from "./primitives";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

function Person({ x, y, r = 44, fill, stroke, figure, appear, glow = 0 }: { x: number; y: number; r?: number; fill: string; stroke: string; figure: string; appear: number; glow?: number }) {
  if (appear <= 0) return null;
  return (
    <g transform={`translate(${x} ${y}) scale(${appear})`} opacity={Math.min(1, appear * 1.2)}>
      {glow > 0 && <circle r={r + 18 + glow * 10} fill="none" stroke={C.mint} strokeOpacity={0.35 * glow} strokeWidth={2} />}
      {glow > 0 && <circle r={r + 40} fill={C.mint} opacity={0.10 * glow} />}
      <circle r={r} fill={fill} stroke={stroke} strokeWidth={2} />
      <clipPath id={`clip-${x}-${y}`}><circle r={r - 1} /></clipPath>
      <g clipPath={`url(#clip-${x}-${y})`} fill={figure}>
        <circle cy={-r * 0.2} r={r * 0.3} />
        <ellipse cy={r * 0.75} rx={r * 0.6} ry={r * 0.5} />
      </g>
    </g>
  );
}

function Label({ x, y, text, p, color = C.mist }: { x: number; y: number; text: string; p: number; color?: string }) {
  return (
    <text x={x} y={y + (1 - p) * 10} textAnchor="middle" fontFamily={FONT} fontSize={26} fontWeight={600} fill={color} opacity={p * 0.9}>{text}</text>
  );
}

export function ProblemScene({ seg }: { seg: Segment }) {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const v = seg.layout === "v";
  const t = f / FPS;
  const s1 = seg.sentenceStarts[1] ?? 2.6;
  const N = Math.max(2.3, s1 - 0.3); // network beat
  const F = Math.max(N + 1.5, (wordTime(seg.words, /^vouch/) ?? N + 1.8) - 0.25); // friend lights
  const at = (s: number) => Math.round(s * FPS);
  const sp = (s: number, damping = 16) => spring({ frame: f - at(s), fps, config: { damping, stiffness: 170 } });
  const ease = (s: number, d: number, e = EASE_OUT) => interpolate(t, [s, s + d], [0, 1], { ...clamp, easing: e });

  // ── Beat 1: the DM
  const card = ease(0.05, 0.5);
  const bubble = sp(0.3, 18);
  const seen = ease(1.0, 0.3);
  const cardOut = ease(N - 0.15, 0.45);

  // ── Beat 2: direct path stalls
  const you = sp(N), brand = sp(N + 0.12);
  const direct = ease(N + 0.35, 0.8, EASE_IN_OUT) * 0.52;
  const fail = ease(N + 1.15, 0.35);
  // ── Beat 3: the people you know; one lights up
  const others = [[760, 410], [1170, 430], [800, 860], [1120, 870]].map(([x, y], i) => ({ x, y, a: sp(N + 0.8 + i * 0.1) }));
  const friendA = sp(N + 0.85);
  const lit = ease(F, 0.4);
  const curve = ease(F + 0.15, 0.9, EASE_IN_OUT);
  const arrive = ease(F + 1.0, 0.5);
  const ux = 520, bx = 1400, ny = 640, fx = 960, fy = 400;
  const curveD = `M${ux} ${ny} C ${ux + 170} ${ny} ${fx - 200} ${fy} ${fx} ${fy} S ${bx - 170} ${ny} ${bx} ${ny}`;

  const stage: React.CSSProperties = v
    ? { position: "absolute", left: 0, top: 640 - 540 * (1080 / 1920) * 1.0, width: 1920, height: 1080, transform: `scale(${1080 / 1920})`, transformOrigin: "0 0" }
    : { position: "absolute", inset: 0 };

  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.white }}>
      <NavyBackdrop rings={false} vertical={v} />
      <div style={stage}>
        {/* Beat 1 */}
        {cardOut < 1 && (
          <div style={{
            position: "absolute", left: 960 - 400, top: 540 - 210, width: 800, borderRadius: 28, background: C.white, color: C.appInk,
            boxShadow: "0 40px 120px rgba(4,8,40,.5)", padding: "28px 34px 34px",
            opacity: card * (1 - cardOut), transform: `translateY(${(1 - card) * 24}px) scale(${1 - cardOut * 0.04})`, filter: cardOut > 0 ? `blur(${cardOut * 8}px)` : undefined,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 18, paddingBottom: 22, borderBottom: `1px solid ${C.appLine}` }}>
              <div style={{ width: 56, height: 56, borderRadius: 16, background: C.purple, display: "grid", placeItems: "center" }}>
                <div style={{ width: 22, height: 22, borderRadius: 6, border: "3px solid #fff" }} />
              </div>
              <div>
                <div style={{ fontSize: 26, fontWeight: 700 }}>Brand partnerships</div>
                <div style={{ fontSize: 20, color: C.appMuted, marginTop: 2 }}>Direct message</div>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", marginTop: 30, minHeight: 190 }}>
              <div style={{
                background: C.purple, color: C.white, fontSize: 32, fontWeight: 500, padding: "18px 26px", borderRadius: "26px 26px 8px 26px",
                transform: `scale(${0.85 + 0.15 * bubble})`, transformOrigin: "100% 100%", opacity: Math.min(1, bubble * 1.5),
              }}>Hi! Love your brand…</div>
              <div style={{ fontSize: 22, color: C.appMuted, marginTop: 10, opacity: seen, fontWeight: 600 }}>Seen</div>
            </div>
          </div>
        )}

        {/* Beats 2–3 */}
        <svg viewBox="0 0 1920 1080" width={1920} height={1080} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
          {/* direct dashed path that stalls */}
          {direct > 0 && (
            <g opacity={1 - fail * 0.75}>
              <line x1={ux + 60} y1={ny} x2={ux + 60 + (bx - ux - 120) * direct} y2={ny} stroke={C.mist} strokeOpacity={0.6} strokeWidth={3} strokeDasharray="4 14" strokeLinecap="round" />
              {fail > 0 && (
                <g transform={`translate(${ux + 60 + (bx - ux - 120) * 0.52 + 22} ${ny})`} opacity={fail} stroke="#FF8A8A" strokeWidth={4} strokeLinecap="round">
                  <line x1={-10} y1={-10} x2={10} y2={10} /><line x1={10} y1={-10} x2={-10} y2={10} />
                </g>
              )}
            </g>
          )}
          {/* the bridge curve through someone you know */}
          {curve > 0 && (
            <path d={curveD} fill="none" stroke={C.white} strokeWidth={5} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - curve} />
          )}
          {others.map((o) => (
            <Person key={o.x} x={o.x} y={o.y} r={30} appear={o.a} fill="rgba(255,255,255,.06)" stroke="rgba(242,244,248,.28)" figure="rgba(242,244,248,.35)" />
          ))}
          <Person x={fx} y={fy} r={38} appear={friendA}
            fill={lit > 0 ? `rgba(255,255,255,${0.06 + 0.94 * lit})` : "rgba(255,255,255,.06)"}
            stroke={lit > 0 ? C.mint : "rgba(242,244,248,.28)"} figure={lit > 0.5 ? C.navy : "rgba(242,244,248,.35)"} glow={lit} />
          <Person x={ux} y={ny} r={50} appear={you} fill={C.mint} stroke={C.mint} figure={C.navy} />
          <g>
            {brand > 0 && (
              <g transform={`translate(${bx} ${ny}) scale(${brand * (1 + 0.08 * Math.sin(arrive * Math.PI))})`}>
                {arrive > 0 && <circle r={70 + arrive * 30} fill="none" stroke={C.purple} strokeWidth={3} opacity={(1 - arrive) * 0.8} />}
                <rect x={-50} y={-50} width={100} height={100} rx={28} fill={C.purple} />
                <rect x={-17} y={-17} width={34} height={34} rx={9} fill="none" stroke="#fff" strokeWidth={5} />
              </g>
            )}
          </g>
          <Label x={ux} y={ny + 96} text="You" p={you} />
          <Label x={bx} y={ny + 96} text="Brand" p={brand} />
          <Label x={fx} y={fy - 68} text="someone you know" p={lit} color={C.mint} />
        </svg>
      </div>
    </AbsoluteFill>
  );
}
