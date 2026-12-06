// The graphic cards, ported from video/cards.html: chapter, opener + hook, stat, end, teaser hook.
// Horizontal (1920×1080) follows cards.html's em grid (1em = 19.2 px). Vertical (1080×1920) keeps
// all text in the top two thirds and off the right edge (platform UI lives there).
import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { C, EASE_OUT, FONT } from "../theme";
import { CREDITS, FPS, Segment, wordTime } from "../timeline";
import { BridgeMark, Kicker, NavyBackdrop, Rise, useLeave, useProgress } from "./primitives";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const EM = 19.2;

/** Text-safe region: full frame for 16:9, top two thirds minus the right edge for 9:16. */
function SafeArea({ v, children, align = "left", style }: { v: boolean; children: React.ReactNode; align?: "left" | "center"; style?: React.CSSProperties }) {
  return (
    <div style={{
      position: "absolute", left: v ? 84 : 8 * EM, right: v ? 150 : 8 * EM, top: v ? 120 : 0, height: v ? 1160 : 1080,
      display: "flex", flexDirection: "column", justifyContent: "center",
      alignItems: align === "center" ? "center" : "flex-start", textAlign: align, ...style,
    }}>{children}</div>
  );
}

// ─── Chapter card ───────────────────────────────────────────────────────────────────────────
export function ChapterCard({ n, kicker, title, v }: { n: number; kicker: string; title: string; v: boolean }) {
  const f = useCurrentFrame();
  const bar = useProgress(2, 14);
  const drift = 1 + interpolate(f, [0, 60], [0, 0.012], clamp);
  if (v) {
    return (
      <AbsoluteFill style={{ fontFamily: FONT, color: C.white }}>
        <NavyBackdrop vertical />
        <SafeArea v style={{ transform: `scale(${drift})`, transformOrigin: "left center" }}>
          <Rise delay={0} dur={14} dist={30}><div style={{ fontWeight: 800, fontSize: 300, lineHeight: 0.8, color: C.mint, textShadow: "0 0 75px rgba(48,255,180,.35)" }}>{n}</div></Rise>
          <div style={{ width: 360 * bar, height: 8, background: C.purple, margin: "56px 0 44px", borderRadius: 4 }} />
          <Rise delay={4} dur={14}><Kicker size={30}>{kicker}</Kicker></Rise>
          <Rise delay={6} dur={14}><div style={{ fontWeight: 800, fontSize: 84, lineHeight: 1.06, letterSpacing: "-0.02em", marginTop: 18 }}>{title}</div></Rise>
        </SafeArea>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.white }}>
      <NavyBackdrop />
      <div style={{ position: "absolute", inset: 0, padding: `0 ${6 * EM}px 0 ${7 * EM}px`, display: "flex", alignItems: "center", gap: 3 * EM, transform: `scale(${drift})`, transformOrigin: "left center" }}>
        <Rise delay={0} dur={14} dist={30}>
          <div style={{ fontWeight: 800, fontSize: 18 * EM, lineHeight: 0.8, color: C.mint, textShadow: "0 0 90px rgba(48,255,180,.35)", fontVariantNumeric: "tabular-nums" }}>{n}</div>
        </Rise>
        <div style={{ width: 0.5 * EM, alignSelf: "stretch", margin: `${12 * EM}px 0`, background: C.purple, transform: `scaleY(${bar})`, transformOrigin: "top", borderRadius: 4 }} />
        <div>
          <Rise delay={3} dur={14}><Kicker style={{ marginBottom: 0.8 * 1.8 * EM }}>{kicker}</Kicker></Rise>
          <Rise delay={6} dur={14}><div style={{ fontWeight: 800, fontSize: 88, lineHeight: 1.08, letterSpacing: "-0.02em", whiteSpace: "nowrap" }}>{title}</div></Rise>
        </div>
      </div>
    </AbsoluteFill>
  );
}

// ─── S01: Bridge mark + tagline, then the hook card ─────────────────────────────────────────
export function Opener({ seg }: { seg: Segment }) {
  const v = seg.layout === "v";
  const dur = seg.frames / FPS;
  // Hand off to the hook card when sentence 2 starts (VO-synced), held between 2.0 and 4.0 s.
  const s1 = seg.sentenceStarts[1] ?? 3.2;
  const split = Math.round(Math.min(4.0, Math.max(2.0, s1 - 0.15)) * FPS);
  const line2 = Math.round(Math.min(dur - 1.6, Math.max(split / FPS + 1.0, (seg.sentenceStarts[2] ?? split / FPS + 1.8) - 0.1)) * FPS);
  const f = useCurrentFrame();
  const leave = useLeave(split - 8, 10);
  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.white }}>
      <NavyBackdrop vertical={v} rings={f < split} />
      {f < split + 4 && (
        <SafeArea v={v} align={v ? "left" : "center"} style={leave}>
          <div style={{ display: "flex", alignItems: "center", gap: v ? 28 : 40 }}>
            <BridgeMark size={v ? 132 : 168} draw delay={0} />
            <Rise delay={6} dur={16} dist={20}><div style={{ fontWeight: 800, fontSize: v ? 132 : 168, letterSpacing: "-0.03em", lineHeight: 1 }}>Bridge</div></Rise>
          </div>
          <Rise delay={14} dur={18} dist={20}>
            <div style={{ fontSize: v ? 56 : 52, lineHeight: 1.25, fontWeight: 500, color: C.mist, opacity: 0.88, marginTop: v ? 48 : 44, maxWidth: v ? 800 : 1400 }}>
              Reach anyone through people you already know
            </div>
          </Rise>
        </SafeArea>
      )}
      {f >= split - 2 && (
        <>
          <ProposedLinks v={v} drawAt={split + 4} strikeAt={Math.round(((seg.sentenceStarts[2] ?? line2 / FPS) + 0.35) * FPS)} />
          <HookBody v={v} start={split} line2={line2} />
        </>
      )}
    </AbsoluteFill>
  );
}

/**
 * "3 of every 4", drawn: 8 dashed candidate links from a creator node to brand-side nodes (no
 * names). On "We threw out three of every four" six strike out red and fade; two stay mint.
 */
const LINKS = Array.from({ length: 8 }, (_, i) => {
  const a = ((-58 + (i * 116) / 7) * Math.PI) / 180;
  const r = 440 + (i % 2) * 36;
  return { x: Math.cos(a) * r, y: Math.sin(a) * r, kept: i === 2 || i === 5 };
});
function ProposedLinks({ v, drawAt, strikeAt }: { v: boolean; drawAt: number; strikeAt: number }) {
  const f = useCurrentFrame();
  const e = (start: number, dur: number) => interpolate(f - start, [0, dur], [0, 1], { ...clamp, easing: EASE_OUT });
  const box: React.CSSProperties = v
    ? { position: "absolute", left: 250, top: 150, width: 640 * 0.62, height: 720 * 0.62 }
    : { position: "absolute", left: 1230, top: 180, width: 640, height: 720 };
  let struck = 0;
  return (
    <svg viewBox="-60 -360 640 720" style={{ ...box, overflow: "visible" }} aria-hidden>
      {LINKS.map((l, i) => {
        const draw = e(drawAt + i * 4, 12);
        const kept = l.kept;
        const si = kept ? 0 : struck++;
        const strike = kept ? 0 : e(strikeAt + si * 3, 6);
        const fade = kept ? 0 : e(strikeAt + si * 3 + 10, 12);
        const keep = kept ? e(strikeAt + 20, 10) : 0;
        if (draw <= 0) return null;
        const stroke = kept ? (keep > 0 ? C.mint : C.mist) : strike > 0 ? "#FF7A85" : C.mist;
        const op = kept ? 0.55 + 0.45 * keep : (0.55 + 0.4 * strike) * (1 - 0.8 * fade);
        const mx = l.x * 0.62, my = l.y * 0.62;
        return (
          <g key={i} opacity={op}>
            <line x1={0} y1={0} x2={l.x * draw} y2={l.y * draw} stroke={stroke} strokeWidth={kept && keep > 0 ? 4 : 2.5}
              strokeDasharray={kept && keep > 0.5 ? undefined : "3 10"} strokeLinecap="round" />
            <circle cx={l.x} cy={l.y} r={14 * draw} fill={kept && keep > 0 ? C.mint : "rgba(255,255,255,.05)"} stroke={stroke} strokeWidth={2.5} />
            {strike > 0 && (
              <g transform={`translate(${mx} ${my}) scale(${strike})`} stroke="#FF7A85" strokeWidth={4} strokeLinecap="round">
                <line x1={-9} y1={-9} x2={9} y2={9} /><line x1={9} y1={-9} x2={-9} y2={9} />
              </g>
            )}
          </g>
        );
      })}
      <circle r={26 * e(drawAt - 6, 10)} fill={C.mint} />
    </svg>
  );
}

function HookBody({ v, start, line2 }: { v: boolean; start: number; line2: number }) {
  const h1: React.CSSProperties = { textWrap: "balance", fontWeight: 800, fontSize: v ? 88 : 104, lineHeight: 1.04, letterSpacing: "-0.02em", maxWidth: v ? 860 : 1000 };
  return (
    <SafeArea v={v} style={v ? { top: 600, height: 680 } : undefined}>
      <Rise delay={start} dur={16}><Kicker size={v ? 30 : 35}>Proof, not plausibility</Kicker></Rise>
      <Rise delay={start + 4} dur={18}><div style={{ ...h1, marginTop: v ? 30 : 0.4 * 6.4 * EM }}>Our own AI proposed these connections.</div></Rise>
      <Rise delay={line2} dur={18}><div style={{ ...h1, color: C.mint, marginTop: v ? 36 : 12 }}>We threw out 3 of every 4.</div></Rise>
    </SafeArea>
  );
}

// ─── S09: stat card, numbers count up as they're spoken ─────────────────────────────────────
function CountUp({ to, at, size, color, reserve }: { to: number; at: number; size: number; color: string; reserve?: string }) {
  const f = useCurrentFrame();
  const p = interpolate(f - at, [0, 30], [0, 1], { ...clamp, easing: EASE_OUT });
  const n = Math.round(to * p);
  return (
    <div style={{ position: "relative", fontWeight: 800, fontSize: size, lineHeight: 1, fontVariantNumeric: "tabular-nums", color, letterSpacing: "-0.02em" }}>
      {/* invisible final value reserves the width so nothing reflows while counting */}
      <span style={{ visibility: "hidden" }}>{reserve ?? to}</span>
      <span style={{ position: "absolute", left: 0, top: 0 }}>{n}</span>
    </div>
  );
}

export function StatCard({ seg }: { seg: Segment }) {
  const v = seg.layout === "v";
  const w = seg.words;
  const t215 = wordTime(w, /^(two|215)/) ?? 1.2;
  const t9 = wordTime(w, /^(nine|9)$/, t215) ?? t215 + 1.4;
  const t29 = wordTime(w, /^(twenty|29)/, t9) ?? t9 + 1.2;
  const fr = (s: number) => Math.max(4, Math.round((s - 1.25) * FPS)); // count lands as the number is said
  const stats = [
    { to: 215, l: "pages read", at: fr(t215), c: C.white },
    { to: 9, l: "links kept", at: fr(t9), c: C.white },
    { to: 29, l: "rejected", at: fr(t29), c: C.mint },
  ];
  const foot = "4 cold live runs, Dec 6 2026";
  if (v) {
    return (
      <AbsoluteFill style={{ fontFamily: FONT, color: C.white }}>
        <NavyBackdrop vertical />
        <SafeArea v>
          <Rise delay={0}><Kicker size={30}>The honesty gate</Kicker></Rise>
          <div style={{ display: "flex", flexDirection: "column", gap: 28, marginTop: 44 }}>
            {stats.map((s) => (
              <Rise key={s.l} delay={s.at - 6} dur={14}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 28 }}>
                  <CountUp to={s.to} at={s.at} size={200} color={s.c} reserve="215" />
                  <div style={{ fontSize: 44, color: C.mist, opacity: 0.85, fontWeight: 500 }}>{s.l}</div>
                </div>
              </Rise>
            ))}
          </div>
          <Rise delay={14}><div style={{ fontSize: 32, color: C.mist, opacity: 0.75, marginTop: 52 }}>{foot}</div></Rise>
        </SafeArea>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.white }}>
      <NavyBackdrop />
      <SafeArea v={false}>
        <Rise delay={0}><Kicker>The honesty gate</Kicker></Rise>
        <div style={{ display: "flex", gap: 5 * EM, marginTop: 2.4 * EM }}>
          {stats.map((s) => (
            <Rise key={s.l} delay={s.at - 6} dur={14}>
              <CountUp to={s.to} at={s.at} size={13 * EM} color={s.c} />
              <div style={{ fontSize: 2.2 * EM, color: C.mist, opacity: 0.85, marginTop: 0.3 * 2.2 * EM, fontWeight: 500 }}>{s.l}</div>
            </Rise>
          ))}
        </div>
      </SafeArea>
      {/* footnote: in early so it's readable for the whole card (script: 2 s+) */}
      <Rise delay={14} style={{ position: "absolute", left: 8 * EM, bottom: 4 * EM }}>
        <div style={{ fontSize: 32, color: C.mist, opacity: 0.72 }}>{foot}</div>
      </Rise>
    </AbsoluteFill>
  );
}

// ─── S15: end card (and the compact end mark for the teaser) ────────────────────────────────
const TAGLINE = "Reach people through people you already know";
const NEXT = "Next: your collaborations via creator platform APIs, with your permission";

export function EndCard({ seg, compact }: { seg: Segment; compact?: boolean }) {
  const v = seg.layout === "v";
  const markSize = v ? 140 : 9 * EM;
  const Mark = (
    <div style={{ display: "flex", alignItems: "center", gap: 0.5 * markSize }}>
      <BridgeMark size={markSize} draw={!!compact} delay={0} />
      <Rise delay={compact ? 6 : 0} dur={compact ? 16 : 12} dist={compact ? 20 : 12}><div style={{ fontWeight: 800, fontSize: markSize, letterSpacing: "-0.03em", lineHeight: 1 }}>Bridge</div></Rise>
    </div>
  );
  if (compact) {
    return (
      <AbsoluteFill style={{ fontFamily: FONT, color: C.white }}>
        <NavyBackdrop vertical={v} />
        <SafeArea v={v}>
          {Mark}
          <Rise delay={14}><div style={{ fontSize: v ? 48 : 44, color: C.mist, opacity: 0.85, marginTop: 40, lineHeight: 1.3, fontWeight: 500 }}>{TAGLINE}</div></Rise>
        </SafeArea>
      </AbsoluteFill>
    );
  }
  const sub = { fontSize: v ? 42 : 2.2 * EM, lineHeight: 1.4, color: C.mist, opacity: 0.85, maxWidth: v ? 840 : 34 * 2.2 * EM };
  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.white }}>
      <NavyBackdrop vertical={v} />
      <SafeArea v={v}>
        <Rise delay={0} dur={12} dist={12}>{v
          ? <div style={{ fontSize: 34, fontWeight: 600, color: C.mint, marginBottom: 28, lineHeight: 1.3 }}>{TAGLINE}</div>
          : <Kicker size={30} style={{ marginBottom: 36 }}>{TAGLINE}</Kicker>}</Rise>
        {Mark}
        <Rise delay={4} dur={14}><div style={{ ...sub, marginTop: v ? 32 : 0.6 * 2.2 * EM }}>A source for every link, and someone who knows you, vouching for you.</div></Rise>
        <Rise delay={8} dur={14}>
          <div style={{ display: "flex", flexDirection: v ? "column" : "row", gap: v ? 10 : 36, marginTop: v ? 48 : 1.6 * 2.4 * EM, fontSize: v ? 36 : 2.1 * EM, alignItems: v ? "flex-start" : "baseline" }}>
            <span style={{ color: C.mist }}>{CREDITS.team}</span>
            <span style={{ color: C.mint, fontWeight: 600 }}>{CREDITS.repo}</span>
            {CREDITS.appUrl && <span style={{ color: C.white, fontWeight: 600 }}>{CREDITS.appUrl}</span>}
          </div>
        </Rise>
        <Rise delay={12} dur={14}>
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 16, marginTop: v ? 44 : 2.6 * EM,
            padding: v ? "16px 24px" : "14px 26px", borderRadius: 999, border: "1px solid rgba(242,244,248,.18)",
            background: "rgba(255,255,255,.04)", fontSize: v ? 30 : 28, color: C.mist, maxWidth: v ? 840 : undefined, lineHeight: 1.3,
          }}>
            <span style={{ width: 10, height: 10, borderRadius: 99, background: C.purple, boxShadow: `0 0 12px ${C.purple}`, flexShrink: 0 }} />
            {NEXT}
          </div>
        </Rise>
        {v && <Rise delay={16}><div style={{ fontSize: 26, color: C.mist, opacity: 0.6, marginTop: 40, lineHeight: 1.5 }}>Built at HackAI 3.0 · Toronto<br />{CREDITS.music}</div></Rise>}
      </SafeArea>
      {!v && (
        <Rise delay={16} style={{ position: "absolute", left: 8 * EM, bottom: 3.33 * EM }}>
          <div style={{ fontSize: 1.5 * EM, color: C.mist, opacity: 0.6 }}>Built at HackAI 3.0 · Toronto<span style={{ margin: "0 18px", opacity: 0.6 }}>·</span>{CREDITS.music}</div>
        </Rise>
      )}
    </AbsoluteFill>
  );
}

// ─── Teaser hook (first 2 s of Teaser15) ────────────────────────────────────────────────────
export function TeaserHook({ lines, seg }: { lines: string[]; seg: Segment }) {
  const v = seg.layout === "v";
  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.white }}>
      <NavyBackdrop vertical={v} />
      <SafeArea v={v}>
        {lines.map((l, i) => (
          <Rise key={l} delay={i === 0 ? -6 : 14} dur={12} dist={22}>
            <div style={{ fontWeight: 800, fontSize: v ? 104 : 6.4 * EM, lineHeight: 1.04, letterSpacing: "-0.02em", color: i === 0 ? C.white : C.mint, marginTop: i ? 24 : 0, textWrap: "balance" } as React.CSSProperties}>{l}</div>
          </Rise>
        ))}
      </SafeArea>
    </AbsoluteFill>
  );
}
