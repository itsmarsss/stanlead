// The pitch deck walked through with voiceover (submission cut, Dec 6 3 PM). The capture is the
// picture (full frame, nothing drawn over it but captions); each step's VO sits at its schedule
// time + 0.25 s; a quiet music bed; 0.5 s fades from/to black.
//
// Inputs (scripts/scan.mjs → generated/assets.json .deck):
//   footage/deck/deck-walk.mp4 + schedule.json [{deck, step, t}]
//   audio/deck/steps.json [{deck, step, file, text, dur}] + timing.json (v1 schema, word timings)
import React, { useMemo } from "react";
import { AbsoluteFill, Audio, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from "remotion";
import assetsJson from "../generated/assets.json";
import { paginate } from "../components/Captions";
import { FONT } from "../theme";

export const DECK_FPS = 30;
export const DECK_MAX_SECONDS = 118; // Devpost: under 2:00

interface Word { text: string; start: number; end: number }
interface DeckAssets {
  video: { file: string; duration: number | null; width: number | null; height: number | null } | null;
  schedule: { deck: number; step: number; t: number }[];
  steps: { deck: number; step: number; file: string; text: string; duration: number | null; words: Word[] }[];
}
const DECK: DeckAssets = (assetsJson as unknown as { deck?: DeckAssets }).deck ?? { video: null, schedule: [], steps: [] };
const MUSIC = "audio/v2/music/v2-bed_edit_noduck.wav";
const MUSIC_LUFS = -16.5; // the bed's integrated loudness (scan)
const LEAD = 0.25;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Placeholder schedule/steps so the composition renders before the real files land. */
const PLACEHOLDER = !DECK.video;
const SLIDES = [1, 2, 3, 4, 5, 6, 8, 9, 14];

interface Placed { deck: number; step: number; at: number; file: string | null; frames: number; words: Word[] }
export function deckPlan() {
  const seconds = DECK.video?.duration ?? 110;
  const frames = Math.round(seconds * DECK_FPS);
  const placed: Placed[] = [];
  // placeholder schedule (no capture yet): the steps back to back with 0.6 s gaps
  let cursor = 0.5;
  const sched = DECK.schedule.length ? DECK.schedule : DECK.steps.map((st) => { const t = cursor; cursor += (st.duration ?? 3) + 0.6; return { deck: st.deck, step: st.step, t }; });
  for (const st of DECK.steps) {
    const s = sched.find((x) => x.deck === st.deck && x.step === st.step);
    if (!s) continue;
    const at = s.t + LEAD;
    const dur = st.duration ?? 3;
    const words = st.words.length ? st.words : estimate(st.text, 0.05, dur - 0.1);
    placed.push({ deck: st.deck, step: st.step, at: Math.round(at * DECK_FPS), file: st.file, frames: Math.round(dur * DECK_FPS), words: words.map((w) => ({ text: w.text, start: at + w.start, end: at + w.end })) });
  }
  if (seconds > DECK_MAX_SECONDS) throw new Error(`DeckFilm is ${seconds.toFixed(1)} s, over the ${DECK_MAX_SECONDS} s guard.`);
  return { frames, seconds, placed };
}
function estimate(text: string, a: number, b: number): Word[] {
  const ws = text.split(/\s+/).filter(Boolean);
  const tot = ws.reduce((s, w) => s + w.length + 2, 0) || 1;
  let t = a;
  return ws.map((w) => { const d = ((b - a) * (w.length + 2)) / tot; const r = { text: w, start: t, end: t + d * 0.85 }; t += d; return r; });
}

// Pages are built per step, so one caption never carries words from two steps or slides.
function Captions({ groups }: { groups: Word[][] }) {
  const f = useCurrentFrame();
  const pages = useMemo(() => groups.flatMap((g) => paginate(g, 58)), [groups]);
  const t = f / DECK_FPS;
  const page = pages.find((p) => t >= p.start && t < p.end);
  if (!page) return null;
  const fin = interpolate(f, [Math.round(page.start * DECK_FPS), Math.round(page.start * DECK_FPS) + 4], [0, 1], clamp);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 16, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
      <div style={{ maxWidth: 1700, fontFamily: FONT, fontWeight: 600, fontSize: 34, lineHeight: 1.25, color: "#fff", textAlign: "center", background: "rgb(19,28,88)", padding: "9px 24px", borderRadius: 18, boxShadow: "0 8px 24px rgba(5,10,40,.25)", opacity: 0.35 + 0.65 * fin }}>
        {page.lines.map((l, i) => <div key={i} style={{ opacity: fin }}>{l}</div>)}
      </div>
    </div>
  );
}

function Placeholder() {
  const f = useCurrentFrame();
  const i = Math.min(SLIDES.length - 1, Math.floor((f / DECK_FPS / 110) * SLIDES.length));
  return (
    <AbsoluteFill style={{ background: "#131F60", color: "#fff", fontFamily: FONT, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 64, fontWeight: 800 }}>
      deck slide {SLIDES[i]} · capture pending
    </AbsoluteFill>
  );
}

export const DeckFilm: React.FC = () => {
  const plan = useMemo(deckPlan, []);
  const f = useCurrentFrame();
  const n = plan.frames;
  const fade = Math.min(interpolate(f, [0, 15], [0, 1], clamp), interpolate(f, [n - 15, n], [1, 0], clamp));
  // music: ~−30 LUFS under VO, a little up between lines, out over the last 1.5 s
  const gains = useMemo(() => {
    const g = new Float32Array(n);
    const base = Math.pow(10, (-26 - MUSIC_LUFS) / 20), duck = Math.pow(10, (-30 - MUSIC_LUFS) / 20);
    g.fill(base);
    for (const p of plan.placed) for (let x = Math.max(0, p.at - 8); x < Math.min(n, p.at + p.frames + 12); x++) g[x] = duck;
    for (let x = 1; x < n; x++) g[x] = g[x - 1] + (g[x] - g[x - 1]) * 0.15;
    for (let x = n - 2; x >= 0; x--) g[x] = g[x + 1] + (g[x] - g[x + 1]) * 0.15;
    for (let x = 0; x < Math.min(15, n); x++) g[x] *= x / 15;
    for (let x = Math.max(0, n - 45); x < n; x++) g[x] *= (n - x) / 45;
    return g;
  }, [plan, n]);
  const groups = useMemo(() => plan.placed.map((p) => p.words).filter((w) => w.length), [plan]);
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <AbsoluteFill style={{ opacity: fade }}>
        {DECK.video ? <OffthreadVideo src={staticFile(DECK.video.file)} muted style={{ width: 1920, height: 1080 }} /> : <Placeholder />}
        <Captions groups={groups} />
      </AbsoluteFill>
      {plan.placed.filter((p) => p.file).map((p, i) => (
        <Sequence key={i} from={p.at} durationInFrames={Math.max(1, p.frames)} layout="none"><Audio src={staticFile(p.file!)} /></Sequence>
      ))}
      <Audio src={staticFile(MUSIC)} volume={(x) => gains[Math.min(n - 1, x)]} />
    </AbsoluteFill>
  );
};

export const deckFrames = () => deckPlan().frames;
export const DECK_PLACEHOLDER = PLACEHOLDER;
