// Real numbers, on their own card (PLAN-v2 beat 7): "Across 4 live runs: 215 pages read · 29 of 38
// proposed links thrown out", with rolling digit wheels and a footnote. No names in this frame.
import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { LIVE } from "./data";
import { clamp, ease, FILM, FILM_FONT, SHADOW, Sweep, useSpring } from "./kit";

export const statCardEvents = (at = 0) => ({ in: at, roll1: at + 10, roll2: at + 22, bar: at + 40, footnote: at + 52 });

/** A number whose digits roll on wheels; p 0 → 1. */
const Roll: React.FC<{ value: number; p: number; size: number; color?: string }> = ({ value, p, size, color = "#fff" }) => {
  const digits = String(value).length;
  return (
    <span style={{ display: "inline-flex", height: size * 1.05, overflow: "hidden", fontVariantNumeric: "tabular-nums", color, lineHeight: 1.05 }}>
      {Array.from({ length: digits }, (_, i) => {
        const k = digits - 1 - i;
        // odometer: each wheel lands on its own digit; left wheels land first, right ones spin more
        const final = Math.floor(value / 10 ** k) % 10;
        const land = digits > 1 ? 0.6 + 0.4 * (i / (digits - 1)) : 1;
        const e = 1 - Math.pow(1 - Math.min(1, p / land), 3);
        const pos = p >= 0.999 ? final : ((final + 10 * i) * e) % 10;
        return (
          <span key={i} style={{ display: "flex", flexDirection: "column", transform: `translateY(${-pos * size * 1.05}px)` }}>
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d, j) => <span key={j} style={{ height: size * 1.05, lineHeight: `${size * 1.05}px`, display: "block" }}>{d}</span>)}
          </span>
        );
      })}
    </span>
  );
};

export const StatCard: React.FC<{ at?: number }> = ({ at = 0 }) => {
  const frame = useCurrentFrame();
  const sp = useSpring();
  const ev = statCardEvents(at);
  const card = sp(ev.in, { damping: 20, stiffness: 90 });
  const r1 = ease(frame, ev.roll1, ev.roll1 + 46);
  const r2 = ease(frame, ev.roll2, ev.roll2 + 46);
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
              <Roll value={LIVE.thrownOut} p={r2} size={BIG} color="#FF8A8F" />
              <span style={{ fontSize: 100, fontWeight: 600, color: "rgba(255,255,255,.6)", letterSpacing: "-0.02em" }}>of {LIVE.proposed}</span>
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
