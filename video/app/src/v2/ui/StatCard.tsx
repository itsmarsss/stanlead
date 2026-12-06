// Real numbers, on their own card (PLAN-v2 beat 7): "Across 4 live runs: 215 pages read · 29 of 38
// proposed links thrown out", with rolling digit wheels and a footnote. No names in this frame.
import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { LIVE } from "./data";
import { clamp, ease, FILM, FILM_FONT, SHADOW, Sweep, useSpring } from "./kit";

export const statCardEvents = (at = 0) => ({ in: at, roll1: at + 8, roll2: at + 8, bar: at + 30, footnote: at + 44 });

/** The final value only, arriving blur-to-sharp with a scale/opacity rise (p 0 → 1). Never shows an
 * intermediate number. */
const Roll: React.FC<{ value: number; p: number; size: number; color?: string; children?: React.ReactNode }> = ({ value, p, size, color = "#fff", children }) => (
  <span style={{
    display: "inline-flex", alignItems: "baseline", gap: 24, fontVariantNumeric: "tabular-nums", color, lineHeight: 1.05, height: size * 1.05,
    opacity: Math.min(1, p * 1.6), filter: p < 0.999 ? `blur(${(1 - p) * 18}px)` : undefined,
    transform: `translateY(${(1 - p) * 26}px) scale(${1.14 - 0.14 * p})`, transformOrigin: "0 80%",
  }}>{value}{children}</span>
);

export const StatCard: React.FC<{ at?: number }> = ({ at = 0 }) => {
  const frame = useCurrentFrame();
  const sp = useSpring();
  const ev = statCardEvents(at);
  const card = sp(ev.in, { damping: 20, stiffness: 90 });
  const r1 = ease(frame, ev.roll1, ev.roll1 + 26);
  const r2 = ease(frame, ev.roll2 + 3, ev.roll2 + 29);
  const bar = ease(frame, ev.bar, ev.bar + 30);
  const foot = sp(ev.footnote, { damping: 20 });
  const push = 1 + 0.07 * ease(frame, at, at + 150);
  const BIG = 250;
  const label = (t: string, p: number) => (
    <div style={{ fontSize: 46, fontWeight: 500, color: "rgba(255,255,255,.8)", marginTop: 6, opacity: p, transform: `translateY(${(1 - p) * 14}px)` }}>{t}</div>
  );

  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: FILM_FONT, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{
        position: "relative", width: 1720, padding: "64px 90px 56px", borderRadius: 48, overflow: "hidden",
        background: "linear-gradient(160deg, rgba(40,52,130,.55), rgba(12,18,60,.55))", border: "1px solid rgba(255,255,255,.14)",
        backdropFilter: "blur(24px)", boxShadow: SHADOW(1.6),
        transform: `translateY(${(1 - card) * 60}px) scale(${(0.94 + 0.06 * card) * push})`, opacity: Math.min(1, card * 1.4),
      }}>
        <div style={{ fontSize: 38, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: FILM.mint }}>
          Across {LIVE.runs} live runs
        </div>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 90, marginTop: 20 }}>
          <div>
            <div style={{ fontSize: BIG, fontWeight: 800, letterSpacing: "-0.04em", color: "#fff", display: "flex" }}>
              <Roll value={LIVE.pages} p={r1} size={BIG} />
            </div>
            {label("pages read", interpolate(r1, [0.2, 0.7], [0, 1], clamp))}
          </div>
          <div style={{ width: 1, alignSelf: "stretch", background: "rgba(255,255,255,.16)" }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: BIG, fontWeight: 800, letterSpacing: "-0.04em", color: "#fff", display: "flex", alignItems: "baseline", gap: 24 }}>
              <Roll value={LIVE.thrownOut} p={r2} size={BIG} color="#FF8A8F">
                <span style={{ fontSize: 100, fontWeight: 600, color: "rgba(255,255,255,.6)", letterSpacing: "-0.02em" }}>of {LIVE.proposed}</span>
              </Roll>
            </div>
            {label("proposed links thrown out", interpolate(r2, [0.2, 0.7], [0, 1], clamp))}
            <div style={{ marginTop: 26, height: 14, borderRadius: 14, background: "rgba(255,255,255,.12)", overflow: "hidden", display: "flex" }}>
              <div style={{ width: `${(LIVE.thrownOut / LIVE.proposed) * 100 * bar}%`, background: "linear-gradient(90deg, #FF6B72, #E5484D)", borderRadius: 10 }} />
              <div style={{ width: `${(LIVE.kept / LIVE.proposed) * 100 * bar}%`, background: FILM.mint, marginLeft: 4 * bar, borderRadius: 10 }} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 30, fontWeight: 600, color: "rgba(255,255,255,.6)", opacity: bar }}>
              <span style={{ color: "#FF8A8F" }}>{LIVE.thrownOut} thrown out</span><span style={{ color: FILM.mint }}>{LIVE.kept} kept</span>
            </div>
          </div>
        </div>
        <div style={{ marginTop: 40, fontSize: 28, color: "rgba(255,255,255,.55)", opacity: foot, transform: `translateY(${(1 - foot) * 10}px)` }}>
          {LIVE.footnote}
        </div>
        <Sweep at={ev.in + 14} dur={50} strength={0.35} radius={40} />
      </div>
    </div>
  );
};
