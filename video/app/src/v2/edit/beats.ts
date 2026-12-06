// v2 edit: the beat sheet (PLAN-v2) and the cut builder. One table drives HeroV2, BIP60V2 and
// Teaser15V2. Beat lengths come from the plan, stretched to fit the VO (audio/v2/vo/Bnn.wav +
// timing.json) and snapped to music cues (audio/v2/music/cues.json) when those exist.
import assetsJson from "../../generated/assets.json";

export const FPS = 30;
export const HERO_GUARD = 112; // Devpost limit is 2:00; v2 target 1:40–1:50

// ─── v2 asset shapes (scan.mjs → generated/assets.json .v2) ─────────────────────────────────
export interface Word { text: string; start: number; end: number }
export interface V2Vo { file: string; duration: number | null; in: number | null; out: number | null; scriptIn?: number | null; text: string | null; words: Word[]; sentences: { text: string; start: number; end: number }[] }
export interface V2Sfx { file: string; name: string; duration: number | null; sync: number; gainDb: number; description: string }
export interface V2Insert { file: string; masked: boolean; duration: number | null; width: number | null; height: number | null; in: number | null; out: number | null; label: string | null; beat: string | null; live: boolean; note: string | null }
export interface V2Assets {
  vo: Record<string, V2Vo>;
  vouch: { file: string; duration: number | null; words: Word[]; text: string | null } | null;
  music: { file: string; name: string; duration: number | null; lufs?: number | null }[];
  cues: { t: number; label: string; kind?: string | null }[];
  cuesRaw?: { duration?: number; hit?: number; lift?: number; resolve?: number; vouch_pullback?: [number, number]; downbeats?: number[]; file?: string } | null;
  sfx: V2Sfx[];
  footage: Record<string, V2Insert>;
}
const empty: V2Assets = { vo: {}, vouch: null, music: [], cues: [], sfx: [], footage: {} };
export const V2: V2Assets = { ...empty, ...((assetsJson as unknown as { v2?: V2Assets }).v2 ?? {}) };

// ─── The beat sheet ─────────────────────────────────────────────────────────────────────────
export type BeatId = "B01" | "B02" | "B03" | "B04" | "B05" | "B06" | "B07" | "B08" | "B09" | "B10" | "B11";
export interface BeatDef {
  id: BeatId;
  name: string;
  plan: number; // seconds in the plan's hero
  vo?: string; // script line (captions + estimate when the file's missing)
  voAt?: number; // seconds into the beat the VO starts
  type?: string[]; // on-screen kinetic type (placeholder + vertical layouts)
  label?: string; // chapter label
  live?: boolean; // shows real numbers: hard cuts on both sides
  music?: "duck" | "swell" | "pull"; // "pull": music pulled right back (the vouch)
}
export const BEATS: Record<BeatId, BeatDef> = {
  B01: { id: "B01", name: "Cold open", plan: 7, type: ["An example. Names are fictional.", "You want a brand deal."] },
  B02: { id: "B02", name: "The gap", plan: 6, vo: "Cold DMs get ignored. Deals go to creators someone vouched for.", voAt: 0.4, type: ["Cold DMs get ignored."] },
  B03: { id: "B03", name: "Title", plan: 6, vo: "StanLead finds that someone.", voAt: 0.5, type: ["StanLead", "Reach anyone through people you already know."], music: "swell" },
  B04: { id: "B04", name: "Research their side", plan: 15, vo: "Paste your Stan Store link and a goal. It reads their side of the web, and finds who can say yes.", voAt: 0.6, label: "1 · who can say yes", type: ["stan.store/kaybeauty", "Who can say yes"] },
  B05: { id: "B05", name: "Stale catch", plan: 6, vo: "If someone's moved on, it notices.", voAt: 0.8, type: ["Moved on"] },
  B06: { id: "B06", name: "The honesty gate", plan: 13, vo: "Every link must prove itself. Quote not on the page? Thrown out, and shown to you.", voAt: 0.6, type: ["quote not on the page", "quote on the page · both names · the company"] },
  B07: { id: "B07", name: "Real numbers", plan: 5, vo: "In live runs, it threw out twenty-nine of thirty-eight.", voAt: 0.3, live: true, type: ["Across 4 live runs", "29 of 38 thrown out"] },
  B08: { id: "B08", name: "Recognition", plan: 9, vo: "You don't remember your network. You recognise it.", voAt: 0.8, label: "2 · who can introduce you", type: ["You recognise it."] },
  B09: { id: "B09", name: "The path", plan: 14, vo: "Then the path, proof on every hop, and the ask in your voice. You send it yourself.", voAt: 0.6, label: "3 · what to say", type: ["You → Jordan → Maya"] },
  B10: { id: "B10", name: "The vouch", plan: 12, vo: "A friend vouches by voice. The brand books a call on your Stan page.", voAt: 0.5, music: "pull", type: ["Book a call with Kay"] },
  B11: { id: "B11", name: "Close", plan: 12, vo: "StanLead. Reach anyone through people you already know.", voAt: 1.2, music: "swell", type: ["StanLead"] },
};

// ─── Cuts ───────────────────────────────────────────────────────────────────────────────────
export interface CutBeat { beat: BeatId; scale?: number; min?: number; range?: [number, number]; vo?: boolean }
export interface V2CutDef { id: string; width: number; height: number; vertical: boolean; beats: CutBeat[]; max: number }
export const V2CUTS: Record<string, V2CutDef> = {
  HeroV2: {
    id: "HeroV2", width: 1920, height: 1080, vertical: false, max: HERO_GUARD,
    beats: (["B01", "B02", "B03", "B04", "B05", "B06", "B07", "B08", "B09", "B10", "B11"] as BeatId[]).map((beat) => ({
      beat,
      // B09's first 1.5 s are empty; B11 opens on "Text it, too" over the close from t = 3.0
      ...(beat === "B09" ? { range: [1.5 / 14, 1] as [number, number] } : beat === "B11" ? { range: [0.25, 1] as [number, number] } : {}),
    })),
  },
  BIP60V2: {
    id: "BIP60V2", width: 1080, height: 1920, vertical: true, max: 59.5,
    beats: [
      { beat: "B01", scale: 0.55 }, { beat: "B03", scale: 0.65 }, { beat: "B06", scale: 0.65 }, { beat: "B07", scale: 1 },
      { beat: "B08", scale: 0.6 }, { beat: "B09", scale: 0.6 }, { beat: "B10", scale: 0.6 }, { beat: "B11", range: [0.25, 1], scale: 0.75 },
    ],
  },
  Teaser15V2: {
    id: "Teaser15V2", width: 1080, height: 1920, vertical: true, max: 17,
    beats: [
      { beat: "B06", range: [0.225, 0.62], scale: 1 }, // frame 0: the quote card + red ✕ (verdict), then shatter → rule chips
      { beat: "B07", scale: 1 },
      { beat: "B11", range: [0.42, 0.75], scale: 0.6, vo: false },
    ],
  },
};

// ─── Builder ────────────────────────────────────────────────────────────────────────────────
export interface VoPiece { file: string; at: number; frames: number; trimBefore: number; kind: "vo" | "vouch" }
export interface Seg {
  key: string; beat: BeatDef; from: number; frames: number;
  /** part of the beat's choreography shown (fractions of its plan clock) */
  range: [number, number];
  /** first VO piece (kept for ducking/back-compat) */
  vo: { file: string; at: number; frames: number } | null;
  pieces: VoPiece[];
  words: Word[]; // seconds, relative to the segment
  vouchWords: Word[]; // the example vouch's words (captioned as "example voice")
  vouch: { at: number; frames: number } | null;
  /** explicit graph placement: starts at frame `at` of the segment, from clock second `clock`, at rate 1 */
  graph?: { at: number; clock: number };
  /** a short dip/push into this beat (frames) */
  pushIn?: number;
}

// ─── Proof inserts (footage/v2: the real app on the example fixtures) ──────────────────────
export interface InsertDef {
  beat: BeatId; at: number; // fraction into the beat
  dur: number; // seconds on screen
  clip: string; fallback?: string; // footage/v2 id (P1-orbit …) | v1 clip id (S16) when the v2 one's missing
  from: number; to: number; // source seconds (played to fit `dur`)
  label: string; live?: boolean;
  crop?: [number, number, number, number]; // source rect (push-in on the relevant UI; for the fallback it also drops the old top bar)
  vcrop?: [number, number, number, number]; // source rect in the 9:16 cuts
  blur?: [number, number, number, number][];
}
export const INSERTS: Record<string, InsertDef[]> = {
  HeroV2: [
    { beat: "B04", at: 0.37, dur: 2.6, clip: "P1-orbit", from: 4.6, to: 7.2, label: "the real app · example data", crop: [0.1, 0.2, 0.8, 0.74], vcrop: [0.12, 0.2, 0.5, 0.74] }, // "Tap anyone you know" in frame
    { beat: "B06", at: 0.72, dur: 2.2, clip: "P6-live", fallback: "S16", from: 40, to: 57.6, label: "Live run · names blurred", live: true,
      crop: [0.1, 0.165, 0.82, 0.8], blur: [[0.3, 0.72, 0.18, 0.1], [0.655, 0.582, 0.235, 0.058]] },
  ],
  BIP60V2: [
    { beat: "B06", at: 0.55, dur: 2.0, clip: "P6-live", fallback: "S16", from: 44, to: 57.6, label: "Live run · names blurred", live: true,
      crop: [0.1, 0.165, 0.82, 0.8], blur: [[0.3, 0.72, 0.18, 0.1], [0.655, 0.582, 0.235, 0.058]] },
    { beat: "B09", at: 0.4, dur: 2.4, clip: "P3-results", from: 12.3, to: 14.7, label: "the real app · example data", crop: [0.08, 0.1, 0.84, 0.5], vcrop: [0.08, 0.1, 0.36, 0.5] },
  ],
  Teaser15V2: [],
};
export interface BuiltV2 { cut: V2CutDef; segs: Seg[]; frames: number; seconds: number }

const sec = (s: number) => Math.round(s * FPS);
function estimate(text: string, a: number, b: number): Word[] {
  const ws = text.split(/\s+/).filter(Boolean);
  const w = (x: string) => x.length + 2 + (/[.!?]$/.test(x) ? 6 : /[,:;]$/.test(x) ? 3 : 0);
  const tot = ws.reduce((s, x) => s + w(x), 0) || 1;
  let t = a;
  return ws.map((x) => { const d = ((b - a) * w(x)) / tot; const r = { text: x, start: t, end: t + d * 0.85 }; t += d; return r; });
}

export function buildV2(cutId: string): BuiltV2 {
  const cut = V2CUTS[cutId];
  const segs: Seg[] = [];
  let cursor = 0;
  cut.beats.forEach((cb, i) => {
    const beat = BEATS[cb.beat];
    const range = cb.range ?? [0, 1];
    const useVo = cb.vo !== false && !!beat.vo;
    const vo = useVo ? V2.vo[beat.id] : undefined;
    const voLen = vo?.duration ?? (useVo && beat.vo ? beat.vo.split(/\s+/).length / 2.5 : 0);
    const at = useVo ? (beat.voAt ?? 0.4) * (cb.scale ?? 1) + 0.15 : 0;
    let seconds = beat.plan * (range[1] - range[0]) * (cb.scale ?? 1);
    if (useVo) seconds = Math.max(seconds, at + voLen + 0.55);
    if (cb.min) seconds = Math.max(seconds, cb.min);
    let words = !useVo ? [] : vo?.words.length
      ? vo.words.map((w) => ({ text: w.text, start: at + w.start, end: at + w.end }))
      : estimate(beat.vo!, at, at + voLen);
    let pieces: VoPiece[] = vo ? [{ file: vo.file, at: sec(at), frames: sec(vo.duration ?? voLen), trimBefore: 0, kind: "vo" }] : [];
    let vouchWords: Word[] = [];
    let vouch: Seg["vouch"] = null;
    // B10: line one → the example vouch (music pulled back) → line two
    if (beat.id === "B10" && vo && V2.vouch?.duration && vo.sentences.length >= 2) {
      const s0 = vo.sentences[0], s1 = vo.sentences[1];
      const vAt = at + s0.end + 0.35;
      const s1At = vAt + V2.vouch.duration + 0.45;
      pieces = [
        { file: vo.file, at: sec(at), frames: sec(s0.end + 0.08), trimBefore: 0, kind: "vo" },
        { file: V2.vouch.file, at: sec(vAt), frames: sec(V2.vouch.duration), trimBefore: 0, kind: "vouch" },
        { file: vo.file, at: sec(s1At), frames: sec((vo.duration ?? 0) - s1.start + 0.05), trimBefore: sec(Math.max(0, s1.start - 0.05)), kind: "vo" },
      ];
      words = vo.words.map((w) => (w.start < s1.start - 0.01
        ? { text: w.text, start: at + w.start, end: at + w.end }
        : { text: w.text, start: s1At + (w.start - s1.start), end: s1At + (w.end - s1.start) }));
      vouchWords = V2.vouch.words.map((w) => ({ text: w.text, start: vAt + w.start, end: vAt + w.end }));
      vouch = { at: sec(vAt), frames: sec(V2.vouch.duration) };
      seconds = Math.max(seconds, s1At + ((vo.duration ?? 0) - s1.start) + 1.2);
    }
    segs.push({
      key: `${cutId}-${i}-${beat.id}`, beat, from: cursor, frames: sec(seconds), range,
      vo: pieces[0] ? { file: pieces[0].file, at: pieces[0].at, frames: pieces[0].frames } : null, pieces, words, vouchWords, vouch,
    });
    cursor += sec(seconds);
  });
  // HeroV2 is cut to the music edit (audio/v2/music/cues.json + the VO's script_in placements):
  // every beat starts where its line sits on the music, the vouch sits in the pull-back, B11's
  // lockup lands on the resolve, and the film ends with the edit.
  const cr = V2.cuesRaw;
  if (cutId === "HeroV2" && cr?.duration && segs.every((s) => !s.beat.vo || V2.vo[s.beat.id]?.scriptIn != null)) {
    // B10 holds the whole PhonePathCard (vouch in the pull-back → Book tap → Stan page, 528 f);
    // B11 follows: "No app? Text it." thread, then the graph lockup after the thread's doneAt.
    // B03 loses its last 0.5 s (the lockup exit overlapping B04's paste card); B04 pushes in there.
    const B10_LEN = 528;
    const startOf = (s: Seg): number => {
      if (s.beat.id === "B01") return 0;
      if (s.beat.id === "B04") return V2.vo.B04!.scriptIn! - 0.5;
      if (s.beat.id === "B11") return V2.vo.B10!.scriptIn! + B10_LEN / FPS;
      return V2.vo[s.beat.id]!.scriptIn!;
    };
    segs.forEach((s, k) => {
      const start = sec(startOf(s));
      const next = segs[k + 1];
      // the close: lockup at ~3.4 s, then a 4 s hold (film ends ≈ 99.5 s; music fades under the last second)
      if (s.beat.id === "B11") s.graph = { at: 130, clock: 3.0 }; // lockup (clock 5.4) lands at frame 202, after doneAt 190
      if (s.beat.id === "B04") s.pushIn = 7;
      const end = next ? sec(startOf(next)) : start + 345;
      const vo = V2.vo[s.beat.id];
      s.from = start; s.frames = end - start;
      if (!vo) return;
      const at = Math.max(0, sec(vo.scriptIn! - startOf(s)));
      const shiftF = at - (s.pieces[0]?.at ?? 0);
      s.pieces = [{ file: vo.file, at, frames: sec(vo.duration ?? 0), trimBefore: 0, kind: "vo" }];
      s.vo = { file: vo.file, at, frames: sec(vo.duration ?? 0) };
      void shiftF;
      if (s.beat.id === "B11") {
        // the line lands with the graph lockup (t = 5.4 on its 12 s clock), not at the script time
        const lock = s.graph ? s.graph.at + Math.round((5.4 - s.graph.clock) * FPS) + 8 : Math.round(((5.4 / s.beat.plan - s.range[0]) / (s.range[1] - s.range[0])) * s.frames) + 8;
        s.pieces[0].at = lock; s.vo.at = lock;
      }
      const at2 = s.pieces[0].at;
      s.words = vo.words.map((w) => ({ text: w.text, start: at2 / FPS + w.start, end: at2 / FPS + w.end }));
      if (s.beat.id === "B10" && V2.vouch?.duration) {
        const vAt = sec((cr.vouch_pullback?.[0] ?? 81) + 0.2) - start;
        s.pieces.push({ file: V2.vouch.file, at: vAt, frames: sec(V2.vouch.duration), trimBefore: 0, kind: "vouch" });
        s.vouch = { at: vAt, frames: sec(V2.vouch.duration) };
        s.vouchWords = V2.vouch.words.map((w) => ({ text: w.text, start: vAt / FPS + w.start, end: vAt / FPS + w.end }));
      }
    });
  }
  const last = segs[segs.length - 1];
  const frames = last.from + last.frames;
  const built = { cut, segs, frames, seconds: frames / FPS };
  if (built.seconds > cut.max) throw new Error(`${cutId} runs ${built.seconds.toFixed(1)} s, over its ${cut.max} s guard.`);
  return built;
}

export const sfxByName = (re: RegExp) => V2.sfx.find((s) => re.test(s.name)) ?? null;

// ─── Sound design: events on each beat's choreographed clock (seconds of its plan length) ───
// Played at the file's sync point (index.json `sync`) and suggested gain. Retimed with the beat.
export interface SfxCue { beat: BeatId; t: number; sfx: string; gainDb?: number }
export const SFX_CUES: SfxCue[] = [
  // graph beats' key moments (their clocks, from the graph agent): B03 lockup 1.5, B05 stamp 2.5,
  // B06 verdict 3.0 / shatter 4.0 / rule chips 5.4–6.8, B08 tap 4.6, B09 lock 4.15 / receipt 6.2, B11 lockup 5.4
  { beat: "B01", t: 2.2, sfx: "node_ping" },
  { beat: "B02", t: 1.2, sfx: "message_pop" },
  { beat: "B03", t: 0.3, sfx: "thread_zip" },
  { beat: "B03", t: 1.5, sfx: "lockup_swell" },
  { beat: "B04", t: 2.0, sfx: "glass_whoosh" }, { beat: "B04", t: 3.1, sfx: "glass_whoosh_short" },
  { beat: "B04", t: 4.3, sfx: "glass_whoosh" }, { beat: "B04", t: 5.6, sfx: "glass_whoosh_short" },
  { beat: "B06", t: 1.2, sfx: "thread_zip" },
  { beat: "B06", t: 3.0, sfx: "impact_low", gainDb: -16 },
  { beat: "B06", t: 4.0, sfx: "shatter" }, // 44.0 s in the hero: the music's hit
  { beat: "B06", t: 5.4, sfx: "node_ping" }, { beat: "B06", t: 6.1, sfx: "node_ping_2" }, { beat: "B06", t: 6.8, sfx: "node_ping_3" },
  { beat: "B08", t: 3.8, sfx: "node_ping_3" }, { beat: "B08", t: 4.6, sfx: "tap" },
  { beat: "B09", t: 2.6, sfx: "thread_zip" }, { beat: "B09", t: 4.15, sfx: "path_lock" }, { beat: "B09", t: 6.2, sfx: "glass_whoosh_short" },
  { beat: "B11", t: 5.4, sfx: "lockup_swell" },
];
