// v2 edit: renders HeroV2 / BIP60V2 / Teaser15V2 from beats.ts. Each beat plays the graph agent's
// scene when it exists (src/v2/graph/scenes/*: exports Beat01…Beat11, auto-discovered), else a
// designed placeholder; B07 (real numbers) is drawn here. Captions, VO, music and SFX on top.
import React, { useMemo } from "react";
import { AbsoluteFill, Audio, interpolate, random, Sequence, staticFile, useCurrentFrame } from "remotion";
import { paginate } from "../../components/Captions";
import { FONT } from "../../theme";
import { CREATOR, EXAMPLE_LABEL, PRODUCT, REAL_NUMBERS } from "../../story/story";
import { BeatId, BuiltV2, buildV2, FPS, INSERTS, Seg, SFX_CUES, V2 } from "./beats";
import { InsertsLayer, VouchPhone } from "./Inserts";
import { layersFor, StatCardBeat, uiSfx, VouchPathCard } from "./Layers";

/** B07: the UI agent's StatCard (rolling digits + bar) or the edit's own card */
const UI_STAT = true;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const C = { navy: "#131F60", ink: "#060A22", mint: "#30FFB4", purple: "#6355FF", mist: "#F2F4F8", accent: "#D61F69" };
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);

// ─── Auto-discovery of the graph agent's beats ──────────────────────────────────────────────
type AnyFC = React.FC<Record<string, unknown>>;
declare const require: { context: (dir: string, sub: boolean, re: RegExp) => { keys(): string[]; (k: string): Record<string, unknown> } };
const GRAPH: Partial<Record<BeatId, AnyFC>> = {};
try {
  const ctx = require.context("../graph/scenes", false, /\.tsx$/);
  for (const k of ctx.keys()) {
    for (const [name, v] of Object.entries(ctx(k))) {
      const m = /^Beat(\d\d)$/.exec(name);
      if (m && typeof v === "function") GRAPH[`B${m[1]}` as BeatId] = v as AnyFC;
    }
  }
} catch { /* no scenes yet */ }
export const graphBeats = () => Object.keys(GRAPH).sort();

// ─── Backdrop + placeholder ─────────────────────────────────────────────────────────────────
function Space({ seed = 1 }: { seed?: number }) {
  const f = useCurrentFrame();
  const dots = useMemo(() => Array.from({ length: 90 }, (_, i) => ({
    x: random(`x${seed}${i}`), y: random(`y${seed}${i}`), z: 0.3 + random(`z${seed}${i}`) * 0.7,
  })), [seed]);
  return (
    <AbsoluteFill style={{ background: `radial-gradient(120% 90% at 50% 40%, ${C.navy} 0%, #0B1340 45%, ${C.ink} 100%)` }}>
      {dots.map((d, i) => {
        const x = ((d.x + f * 0.00025 * d.z) % 1) * 100, y = d.y * 100;
        return <div key={i} style={{ position: "absolute", left: `${x}%`, top: `${y}%`, width: 3 * d.z, height: 3 * d.z, borderRadius: 9, background: i % 9 === 0 ? C.mint : C.mist, opacity: 0.12 + 0.35 * d.z }} />;
      })}
    </AbsoluteFill>
  );
}

function Words({ text, at, size, color = "#fff", weight = 800, stagger = 3 }: { text: string; at: number; size: number; color?: string; weight?: number; stagger?: number }) {
  const f = useCurrentFrame();
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: `0 ${size * 0.28}px`, fontFamily: FONT, fontWeight: weight, fontSize: size, lineHeight: 1.08, letterSpacing: "-0.02em", color, textAlign: "center" }}>
      {text.split(" ").map((w, i) => {
        const p = easeOut(interpolate(f - at - i * stagger, [0, 14], [0, 1], clamp));
        return <span key={i} style={{ display: "inline-block", overflow: "hidden", paddingBottom: size * 0.12 }}><span style={{ display: "inline-block", transform: `translateY(${(1 - p) * 105}%)`, opacity: p }}>{w}</span></span>;
      })}
    </div>
  );
}

export function StanLeadMark({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden>
      <rect width="64" height="64" rx="18" fill={C.accent} />
      <path d="M14 42c4-13 10-19 18-19s14 6 18 19" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      <circle cx="14" cy="44" r="5.5" fill="#fff" />
      <circle cx="50" cy="44" r="5.5" fill="#fff" />
    </svg>
  );
}

function Placeholder({ seg, v }: { seg: Seg; v: boolean }) {
  const b = seg.beat;
  const lines = b.type ?? [b.name];
  return (
    <AbsoluteFill>
      <Space seed={Number(b.id.slice(1))} />
      <AbsoluteFill style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 28, padding: v ? "0 90px 640px" : "0 160px" }}>
        {b.label && <div style={{ fontFamily: FONT, fontWeight: 600, fontSize: v ? 30 : 28, letterSpacing: "0.14em", textTransform: "uppercase", color: C.mint }}>{b.label}</div>}
        {lines.map((l, i) => <Words key={i} text={l} at={8 + i * 18} size={(i === 0 ? 1 : 0.6) * (v ? 86 : 96)} color={i === 0 ? "#fff" : C.mist} weight={i === 0 ? 800 : 500} />)}
      </AbsoluteFill>
      <div style={{ position: "absolute", left: v ? 72 : 48, bottom: v ? 700 : 40, fontFamily: FONT, fontSize: 18, color: "rgba(242,244,248,.4)", letterSpacing: "0.08em" }}>{b.id} · {b.name} · placeholder</div>
    </AbsoluteFill>
  );
}

// ─── B07: the real numbers (own card, hard cuts) ────────────────────────────────────────────
function RealNumbers({ seg, v }: { seg: Seg; v: boolean }) {
  const f = useCurrentFrame();
  const say = seg.words.find((w) => /^twenty/i.test(w.text))?.start ?? 1.2;
  const at = Math.max(4, Math.round((say - 0.5) * FPS));
  const p = easeOut(interpolate(f - at, [0, 24], [0, 1], clamp));
  const n = Math.round(REAL_NUMBERS.thrownOut * p);
  const k = easeOut(interpolate(f, [0, 12], [0, 1], clamp));
  return (
    <AbsoluteFill style={{ background: C.navy, fontFamily: FONT, color: "#fff", display: "flex", flexDirection: "column", alignItems: v ? "flex-start" : "flex-start", justifyContent: "center", padding: v ? "0 84px 560px" : "0 160px" }}>
      <div style={{ opacity: k, fontWeight: 600, fontSize: v ? 30 : 32, letterSpacing: "0.14em", textTransform: "uppercase", color: C.mint }}>Across {REAL_NUMBERS.runs} live runs</div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 28, marginTop: 24, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 800, fontSize: v ? 200 : 240, lineHeight: 1, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums", color: C.mint }}>
          <span style={{ display: "inline-block", minWidth: "1.15em" }}>{n}</span>
          <span style={{ color: "#fff", fontSize: "0.42em", letterSpacing: "-0.01em" }}> of {REAL_NUMBERS.proposed}</span>
        </div>
      </div>
      <div style={{ opacity: k, fontSize: v ? 46 : 52, fontWeight: 600, marginTop: 8 }}>proposed links thrown out</div>
      <div style={{ opacity: k * 0.85, fontSize: v ? 34 : 36, color: C.mist, marginTop: 26 }}>{REAL_NUMBERS.pages} pages read · {REAL_NUMBERS.kept} links kept</div>
      <div style={{ opacity: k * 0.65, fontSize: v ? 26 : 26, color: C.mist, marginTop: v ? 60 : 70 }}>{REAL_NUMBERS.footnote}</div>
    </AbsoluteFill>
  );
}

// ─── B11 credits (drawn over the graph close, or alone as its placeholder) ──────────────────
function Credits({ seg, v, alone }: { seg: Seg; v: boolean; alone: boolean }) {
  const f = useCurrentFrame();
  const start = alone ? 6 : seg.graph ? seg.graph.at + 72 + 36 : Math.round(seg.frames * 0.38); // graph close draws the lockup; these are the fine-print lines under it
  const p = easeOut(interpolate(f - start, [0, 18], [0, 1], clamp));
  const q = easeOut(interpolate(f - start - 14, [0, 18], [0, 1], clamp));
  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: alone ? "center" : "flex-end", paddingBottom: alone ? (v ? 560 : 0) : (v ? 520 : 120) }}>
      {alone && <Space seed={11} />}
      {alone && <div style={{ position: "relative", display: "flex", alignItems: "center", gap: v ? 26 : 34, opacity: p, transform: `translateY(${(1 - p) * 20}px)` }}>
        <StanLeadMark size={v ? 110 : 130} />
        <div style={{ fontWeight: 800, fontSize: v ? 110 : 130, letterSpacing: "-0.03em" }}>{PRODUCT.name}</div>
      </div>}
      {alone && <div style={{ position: "relative", opacity: p, fontSize: v ? 40 : 44, color: C.mist, marginTop: 26, textAlign: "center", padding: "0 60px" }}>{PRODUCT.tagline}</div>}
      <div style={{ position: "relative", opacity: q, fontSize: v ? 30 : 30, color: C.mint, marginTop: 40, fontWeight: 600 }}>{PRODUCT.builtFor}</div>
      <div style={{ position: "relative", opacity: q * 0.8, fontSize: v ? 28 : 28, color: C.mist, marginTop: 18 }}>{PRODUCT.team} · {PRODUCT.repo}</div>
      <div style={{ position: "relative", opacity: q * 0.7, fontSize: 24, color: C.mist, marginTop: 28 }}>{EXAMPLE_LABEL} · {PRODUCT.music}</div>
    </AbsoluteFill>
  );
}

/** a quick dip-from-dark + scale push into a beat (covers a messy hand-off) */
function PushIn({ frames, children }: { frames: number; children: React.ReactNode }) {
  const f = useCurrentFrame();
  if (!frames || f >= frames) return <AbsoluteFill>{children}</AbsoluteFill>;
  const p = easeOut(interpolate(f, [0, frames], [0, 1], clamp));
  return <AbsoluteFill style={{ opacity: p, transform: `scale(${1.05 - 0.05 * p})` }}>{children}</AbsoluteFill>;
}

function SlowPush({ frames, children }: { frames: number; children: React.ReactNode }) {
  const f = useCurrentFrame();
  const s = 1 + 0.05 * easeOut(interpolate(f, [0, frames], [0, 1], clamp));
  return <AbsoluteFill style={{ transform: `scale(${s})` }}>{children}</AbsoluteFill>;
}

/** 16:9 graph scenes in 9:16: scaled so ~75 % of their width shows (their type is centre-weighted) */
const VK = 0.75;

// ─── One beat ───────────────────────────────────────────────────────────────────────────────
function BeatView({ seg, v }: { seg: Seg; v: boolean }) {
  const G = GRAPH[seg.beat.id];
  if (seg.beat.id === "B07") return UI_STAT ? <StatCardBeat v={v} /> : <RealNumbers seg={seg} v={v} />;
  if (!G) {
    if (seg.beat.id === "B11") return <Credits seg={seg} v={v} alone />;
    if (seg.beat.id === "B10") return v ? <VouchPhone seg={seg} v={v} /> : <VouchPathCard seg={seg} />;
    return <Placeholder seg={seg} v={v} />;
  }
  // The scene time-stretches to `dur`; a range shows part of it (offset into the stretched clock).
  const [a, b] = seg.range;
  const fullDur = seg.frames / FPS / (b - a);
  const layers = layersFor(seg);
  // the graph engine frames itself for 9:16 too; the UI overlays are 16:9 designs, scaled in
  const graph = seg.graph ? (
    <Sequence from={seg.graph.at - Math.round(seg.graph.clock * FPS)} layout="none">
      <G fallbackUI={layers.graphUI} type={layers.graphType ?? true} />
    </Sequence>
  ) : (
    <Sequence from={-Math.round(a * fullDur * FPS)} layout="none">
      <G dur={fullDur} fallbackUI={layers.graphUI} type={layers.graphType ?? true} />
    </Sequence>
  );
  const framed = v ? (
    <AbsoluteFill style={{ background: C.ink, overflow: "hidden" }}>
      {graph}
      {layers.overlays && <div style={{ position: "absolute", left: (1080 - 1920 * VK) / 2, top: 250, width: 1920, height: 1080, transform: `scale(${VK})`, transformOrigin: "0 0" }}>{layers.overlays}</div>}
    </AbsoluteFill>
  ) : seg.beat.id === "B11"
    ? <SlowPush frames={seg.frames}>{graph}{layers.overlays}</SlowPush> // the long lockup hold keeps moving
    : <AbsoluteFill>{graph}{layers.overlays}</AbsoluteFill>;
  // isolate: the graph's z-indexed labels (300000+) must stay inside the beat, under inserts/captions
  return (
    <AbsoluteFill style={{ isolation: "isolate", background: C.ink }}>
      <PushIn frames={seg.pushIn ?? 0}>{framed}</PushIn>
      {seg.beat.id === "B11" && seg.range[0] <= 0.3 && <Credits seg={seg} v={v} alone={false} />}
    </AbsoluteFill>
  );
}

// ─── Captions ───────────────────────────────────────────────────────────────────────────────
function V2Captions({ seg, v }: { seg: Seg; v: boolean }) {
  const f = useCurrentFrame();
  const pages = useMemo(() => [
    ...paginate(seg.words, v ? 28 : 62).map((p) => ({ ...p, vouch: false })), // hero: one line, so the band stays at y ≥ 960
    ...(v ? paginate(seg.vouchWords, 28).map((p) => ({ ...p, vouch: true })) : []), // the hero's PhonePathCard captions the vouch itself
  ].sort((a, b) => a.start - b.start), [seg.words, seg.vouchWords, v]);
  const t = f / FPS;
  const page = pages.find((p) => t >= p.start && t < p.end);
  if (!page) return null;
  // hero: hide where the gate's page card / chips own the bottom band (film 42.3–47.5)
  if (!v && seg.beat.id === "B06") { const g = seg.from / FPS + t; if (g >= 42.3 && g < 47.5) return null; }
  // 9:16: the gate's verdict pill and rule chips own the lower frame (graph clock 2.9–7.0); they carry the words
  let gateTop = false;
  if (v && seg.beat.id === "B06") {
    const clock = (seg.range[0] + (f / seg.frames) * (seg.range[1] - seg.range[0])) * seg.beat.plan;
    if (clock >= 2.9 && clock < 5.2) return null;
    // the live insert carries its own label: no caption over it
    const ins = (INSERTS[seg.key.split("-")[0]] ?? []).find((d) => d.beat === "B06");
    if (ins) { const a0 = Math.round(seg.frames * ins.at); if (f >= a0 && f < a0 + Math.round(ins.dur * FPS)) return null; }
    gateTop = true; // the page card, verdict and chips own the lower frame: the caption sits above them
  }
  const fin = interpolate(f, [Math.round(page.start * FPS), Math.round(page.start * FPS) + 4], [0, 1], clamp);
  const side = false;
  return (
    <div style={{ position: "absolute", ...(side ? { left: 200, width: 700, top: 600 } : { left: v ? 72 : 0, right: v ? 150 : 0, ...(v ? { top: gateTop ? 330 : 1370, height: 150 } : { bottom: 28 }) }), display: "flex", justifyContent: side ? "flex-start" : "center", alignItems: v ? "center" : side ? "flex-start" : "flex-end", pointerEvents: "none" }}>
      <div style={{ maxWidth: v ? 858 : 1700, whiteSpace: v ? undefined : "nowrap", fontFamily: FONT, fontWeight: 600, fontSize: v ? 46 : 40, lineHeight: 1.28, color: "#fff", textAlign: side ? "left" : "center", background: "rgba(6,10,34,.78)", padding: v ? "14px 26px" : "12px 28px", borderRadius: 20, opacity: 0.35 + 0.65 * fin }}>
        {page.vouch && !v && <div style={{ opacity: fin, fontSize: v ? 22 : 20, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: "#30FFB4", marginBottom: 4 }}>Jordan · example voice</div>}
        {page.lines.map((l, i) => <div key={i} style={{ opacity: fin, fontStyle: page.vouch ? "italic" : undefined }}>{l}</div>)}
      </div>
    </div>
  );
}

// ─── Audio ──────────────────────────────────────────────────────────────────────────────────
function useMusicGains(built: BuiltV2, locked: boolean) {
  return useMemo(() => {
    const n = built.frames, g = new Float32Array(n).fill(locked ? 0.8 : 0.32);
    const duck = (locked ? 0.8 : 0.32) * Math.pow(10, -17 / 20); // −17 dB under VO (tighter LRA)
    for (const s of built.segs) {
      for (const p of s.pieces) for (let f = Math.max(0, s.from + p.at - 6); f < Math.min(n, s.from + p.at + p.frames + 14); f++) g[f] = p.kind === "vouch" && !locked ? 0.03 : duck;
      if (s.beat.music === "pull" && !locked) for (let f = s.from; f < Math.min(n, s.from + s.frames); f++) g[f] = Math.min(g[f], 0.04);
      if (s.beat.music === "swell" && !locked) for (let f = s.from; f < Math.min(n, s.from + s.frames); f++) if (g[f] > duck) g[f] = 0.5;
    }
    // smooth (one-pole both ways) so every change is a fade
    for (let f = 1; f < n; f++) g[f] = g[f - 1] + (g[f] - g[f - 1]) * 0.18;
    for (let f = n - 2; f >= 0; f--) g[f] = g[f + 1] + (g[f] - g[f + 1]) * 0.18;
    for (let f = 0; f < Math.min(15, n); f++) g[f] *= f / 15;
    for (let f = Math.max(0, n - 30); f < n; f++) g[f] *= (n - f) / 30;
    return g;
  }, [built, locked]);
}

/** seconds into the music edit each vertical cut starts (hit at 44.0 lands on its shatter) */
const MUSIC_OFFSET: Record<string, number> = { BIP60V2: 33.6, Teaser15V2: 39.85 };

function AudioLayer({ built }: { built: BuiltV2 }) {
  // HeroV2 plays the music edit as cut (its pull-back under the vouch is built in, so it's
  // "locked"); the vertical cuts take the no-duck edit from an offset that puts its hit on B06's shatter.
  const locked = built.cut.id === "HeroV2" && !!V2.cuesRaw?.duration;
  const gains = useMusicGains(built, locked);
  const music = locked
    ? V2.music.find((m) => m.name === "v2-bed_edit.wav") ?? V2.music[0]
    : V2.music.find((m) => /noduck/i.test(m.name)) ?? V2.music[0];
  const offset = locked ? 0 : MUSIC_OFFSET[built.cut.id] ?? 0;
  const cues = useMemo(() => SFX_CUES.flatMap((c) => {
    const seg = built.segs.find((s) => s.beat.id === c.beat);
    const fx = V2.sfx.find((x) => x.name.replace(/\.\w+$/, "") === c.sfx);
    if (!seg || !fx) return [];
    const frac = c.t / seg.beat.plan;
    if (frac < seg.range[0] || frac > seg.range[1]) return [];
    const at = seg.from + Math.round(((frac - seg.range[0]) / (seg.range[1] - seg.range[0])) * seg.frames) - Math.round(fx.sync * FPS);
    return [{ at: Math.max(0, at), fx, gain: Math.pow(10, (c.gainDb ?? fx.gainDb) / 20) * 1.6 }];
  }).concat(built.cut.vertical ? [] : built.segs.flatMap((seg) => uiSfx(seg).flatMap((u) => {
    const fx = V2.sfx.find((x) => x.name.replace(/\.\w+$/, "") === u.sfx);
    if (!fx || u.f < 0 || u.f > seg.frames) return [];
    return [{ at: Math.max(0, seg.from + u.f - Math.round(fx.sync * FPS)), fx, gain: Math.pow(10, fx.gainDb / 20) * 1.6 }];
  }))), [built]);
  return (
    <>
      {built.segs.flatMap((s) => s.pieces.filter((p) => p.kind !== "vouch" || built.cut.vertical).map((p, i) => (
        <Sequence key={`${s.key}-vo${i}`} from={s.from + p.at} durationInFrames={Math.max(1, p.frames)} layout="none">
          <Audio src={staticFile(p.file)} trimBefore={p.trimBefore} />
        </Sequence>
      )))}
      {music && <Audio src={staticFile(music.file)} trimBefore={Math.round(offset * FPS)} volume={(f) => gains[Math.min(gains.length - 1, f)]} />}
      {/* the edit opens on 1.46 s of silence: lay a soft pad from its first bars under the head */}
      {music && locked && (
        <Sequence from={0} durationInFrames={60} layout="none">
          <Audio src={staticFile(music.file)} trimBefore={Math.round(2.0 * FPS)} volume={(f) => 0.55 * Math.min(f / 6, 1) * Math.max(0, Math.min(1, (60 - f) / 22))} />
        </Sequence>
      )}
      {cues.map((c, i) => (
        <Sequence key={`sfx${i}`} from={c.at} durationInFrames={Math.max(1, Math.round((c.fx.duration ?? 1) * FPS))} layout="none">
          <Audio src={staticFile(c.fx.file)} volume={Math.min(1, c.gain)} />
        </Sequence>
      ))}
    </>
  );
}

// ─── The film ───────────────────────────────────────────────────────────────────────────────
export function Film({ cutId }: { cutId: string }) {
  const built = useMemo(() => buildV2(cutId), [cutId]);
  const v = built.cut.vertical;
  return (
    <AbsoluteFill style={{ background: C.ink, fontFamily: FONT }}>
      {built.segs.map((s) => (
        <Sequence key={s.key} from={s.from} durationInFrames={s.frames} name={`${s.beat.id} · ${s.beat.name}`}>
          <BeatView seg={s} v={v} />
        </Sequence>
      ))}
      <InsertsLayer built={built} />
      {/* B11's line is the lockup itself, on screen: no caption under it */}
      {built.segs.filter((s) => (s.words.length || s.vouchWords.length) && s.beat.id !== "B11").map((s) => (
        <Sequence key={`${s.key}-cap`} from={s.from} durationInFrames={s.frames} layout="none">
          <AbsoluteFill><V2Captions seg={s} v={v} /></AbsoluteFill>
        </Sequence>
      ))}
      {/* the film is an example: say so on the first frame of every cut */}
      <Sequence from={0} durationInFrames={built.frames} layout="none">
        <ExampleTag v={v} first={built.segs[0].beat.id !== "B01"} hide={built.segs.filter((x) => x.beat.live).map((x) => [x.from, x.from + x.frames] as [number, number])} />
      </Sequence>
      <AudioLayer built={built} />
    </AbsoluteFill>
  );
}

function ExampleTag({ v, first, hide }: { v: boolean; first: boolean; hide: [number, number][] }) {
  const f = useCurrentFrame();
  if (!first) return null; // B01 says it in its own type
  if (hide.some(([a, b]) => f >= a && f < b)) return null; // never on the real-numbers card
  // cuts that don't open on B01 (the teaser): a small persistent corner tag
  return <div style={{ position: "absolute", left: v ? 72 : 48, top: v ? 110 : 40, fontFamily: FONT, fontSize: v ? 26 : 24, color: C.mist, opacity: 0.7 }}>{EXAMPLE_LABEL}</div>;
}

export const v2Frames = (cutId: string) => buildV2(cutId).frames;
void CREATOR;
