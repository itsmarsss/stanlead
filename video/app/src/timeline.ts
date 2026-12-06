// The single source of truth for every cut. Shots (from video/script.md v2), the cut lists, and the
// builder that turns them into frame-accurate segments using the real assets when they exist:
//
//   src/generated/assets.json  ← scripts/scan.mjs ← video/footage/manifest.json, footage/S??.mp4,
//                                                    video/audio/vo/S??.wav + timing.json, music/, sfx/
//
// Rules: a shot's length is its VO length + padding when the VO file exists, else the script's
// target. Footage is trimmed / sped up to fit its slot; any speed-up gets a badge automatically.

import assetsJson from "./generated/assets.json";

export const FPS = 30;

// ─── Credits & URLs: change these in one place ──────────────────────────────────────────────
export const CREDITS = {
  team: "Kenny · Timothy",
  repo: "github.com/itsmarsss/hackaistan3.0",
  /** No confirmed hosted URL yet. Set it (e.g. "bridge-xyz.up.railway.app") to show the APP URL
   *  line on the end card and in the browser frame's address bar. */
  appUrl: "",
  /** CC BY 4.0 attribution, shown in the end card's fine print. */
  music: "Music: “With These Hands” by Scott Buckley (CC BY 4.0)",
};

// ─── Music bed ──────────────────────────────────────────────────────────────────────────────
export const MUSIC = {
  match: /with-these-hands_edit/i, // preferred file in video/audio/music (falls back to any)
  swellAt: 72, // the edit builds from ~1:12 and peaks to ~1:45; we end-align it so this lands late
  lufsNoVo: -24, // bed level between lines
  lufsUnderVo: -32, // ducked under VO (VO is mastered at -16 LUFS)
  lufsSwell: -20, // chapter cards and the end card
  endPad: 2.5, // the edit fades out over its last ~5 s: end it this long after the cut, fade under the final second
};
export const ADDRESS_BAR_HOST = CREDITS.appUrl || "bridge.app";

// ─── Pacing ─────────────────────────────────────────────────────────────────────────────────
export const PAD = {
  lead: 0.15, // silence before VO starts in a shot
  tail: 0.35, // after VO ends (cards) → ~0.5 s between lines
  tailFootage: 0.45, // footage shots → ~0.6 s between lines
  pieceGap: 0.2, // between non-contiguous VO pieces when a cut trims sentences
};
export const TRANSITION_FRAMES = { push: 9, dissolve: 8, cut: 0 } as const;
export const HERO_GUARD_SECONDS = 115; // Devpost hard limit is 2:00; we refuse to render past 1:55
export const HERO_TARGET = [95, 112] as const; // warn outside this; never stretched to fill

// ─── Asset types (shape of src/generated/assets.json) ───────────────────────────────────────
export type Rect = [number, number, number, number]; // x, y, w, h, normalised 0..1
export interface Moment {
  t: number; label: string; type: string;
  x?: number; y?: number; rect?: Rect; zoom?: number; hold?: number; noZoom?: boolean;
  ripple?: boolean; // false = coordinates came from the timeline; the footage has its own click overlay
}
export interface ClipAsset {
  file: string | null; duration: number | null; width: number | null; height: number | null;
  fps: number | null; in: number | null; out: number | null; rate: number | null;
  chrome: boolean | null; moments: Moment[]; note: string | null; extra: Record<string, unknown>;
}
export interface Word { text: string; start: number; end: number }
export interface VoAsset {
  file: string; duration: number | null; in: number | null; out: number | null;
  text: string | null; words: Word[];
  sentences?: { text: string; start: number; end: number }[];
}
export interface AudioAsset { file: string; name: string; duration: number | null; lufs?: number | null }
export interface Assets {
  clips: Record<string, ClipAsset>; vo: Record<string, VoAsset>; music: AudioAsset[]; sfx: AudioAsset[];
}
export const assets = assetsJson as unknown as Assets;

// ─── Shot definitions ───────────────────────────────────────────────────────────────────────
export interface ClipDef {
  id: string; // footage id: footage/<id>.mp4 + manifest[<id>]
  label: string; // placeholder text
  slot?: number; // seconds of the shot this clip fills (others share the rest)
  fit?: "trim" | "speed"; // too long for the slot: cut the end (default) or speed up (badged)
  rate?: number; // force a playback rate
  fromMoment?: string; // start at this manifest key moment (label regex), minus `lead` (0.4 s)
  lead?: number;
  untilMoment?: string; // end at this key moment plus `tail` (2 s)
  tail?: number;
  fromEnd?: number; // or: use only the last N source seconds
  holdEnd?: number; // seconds to hold the clip's last frame at the end of its slot (never play past untilMoment)
  /** Camera targets for manifest key moments (the manifest has times, not coordinates). */
  zooms?: ZoomDef[];
  /** Start this clip where VO sentence N starts (minus 0.3 s), so picture matches the line. */
  startAtSentence?: number;
  /** Privacy: heavy feathered blur over these source-frame rects for the whole clip. */
  blurRects?: Rect[];
  /** Show this clip as a floating panel (no browser window) at this scale of its pixel size. */
  float?: number;
  /** With `float`: show only this source rect (normalised), edges in whitespace so nothing is cut. */
  crop?: Rect;
  /** Fade the top of the viewport to white (fraction of its height): hides a top bubble on phone threads. */
  maskTop?: number;
  /** Use this clip instead when the footage for `id` doesn't exist. */
  fallback?: ClipDef;
}
export interface ZoomDef {
  moment: string; // manifest key-moment label regex
  rect?: Rect; // push in to fit this rect (normalised)...
  x?: number; y?: number; zoom?: number; // ...or centre on a point at this zoom
  hold?: number; // seconds to hold before easing out (default 1.5)
  offset?: number; // seconds relative to the moment (default 0)
}
export interface CalloutDef {
  text: string;
  clip?: number; // index into clips (default 0)
  moment?: string; // manifest key-moment label regex: takes its x/y and time when present
  x: number; y: number; // fallback point, normalised in the footage frame
  at: number; // fallback time, seconds from the clip's start in the shot
  dur?: number;
  wholeClip?: boolean; // on screen for the whole clip, from its first frame
  len?: number; // leader length in px (default 92)
  side?: "left" | "right" | "above" | "below";
}
export type Visual =
  | { kind: "opener" } // Bridge mark + tagline → hook card (S01)
  | { kind: "problem" }
  | { kind: "chapter"; n: number; kicker: string; title: string }
  | { kind: "stat" }
  | { kind: "end"; compact?: boolean }
  | { kind: "teaserHook"; lines: string[] }
  | { kind: "browser"; clips: ClipDef[] }
  | { kind: "phone"; clips: ClipDef[] };

export type TransitionIn = "cut" | "push" | "dissolve";
export interface ShotDef {
  id: string;
  name: string;
  visual: Visual;
  vo?: string; // the script line (used for captions and for timing estimates)
  voFrom?: string; // VO file id if different from id
  target: number; // seconds, used when the VO file is absent
  min?: number; // never shorter than this
  max?: number; // never longer than this (VO permitting)
  tail?: number; // seconds of picture after the VO ends (overrides PAD)
  captions?: boolean; // default true when there is VO
  mock?: boolean; // UI footage with mock data → badge
  sim?: string; // simulated-phone label
  overlay?: string; // on-screen line shown during the shot
  callouts?: CalloutDef[];
  chapter?: string; // "1 · Pick who you want to reach" (shown as a kicker in vertical cuts)
  transitionIn?: TransitionIn;
  music?: "swell";
  sfx?: "whoosh";
  /** Shows live numbers (215/9/29, 38/29, 3 of 4): never dissolves with UI footage (mock names). */
  live?: boolean;
  /** Real live-run footage: this badge instead of "Mock data"; never dissolves with mock footage. */
  liveFootage?: string;
  /** Burned-in caption for a shot without VO. */
  caption?: string;
  /** Skip the shot in every cut unless this footage id exists. */
  requires?: string;
}

const CH1 = "1 · Pick who you want to reach";
const CH2 = "2 · See who can introduce you";
const CH3 = "3 · Get things to talk about";

export const SHOTS: Record<string, ShotDef> = {
  S01: {
    id: "S01", name: "Mark → hook card", visual: { kind: "opener" },
    vo: "Bridge helps creators reach anyone through people they already know. Our own AI proposed these connections. We threw out three of every four.",
    target: 9, min: 7.5, captions: false, live: true, // the cards carry the words
  },
  S02: {
    id: "S02", name: "Problem", visual: { kind: "problem" },
    vo: "Cold DMs to brands get ignored. Deals go to creators someone vouched for.",
    target: 6, min: 5.5, transitionIn: "dissolve",
  },
  C1: {
    id: "C1", name: "Chapter 1", visual: { kind: "chapter", n: 1, kicker: "The target", title: "Pick who you want to reach" },
    target: 1.2, transitionIn: "push", music: "swell", sfx: "whoosh",
  },
  S05: {
    id: "S05", name: "Input → targets", chapter: CH1, mock: true,
    visual: {
      kind: "browser",
      clips: [
        {
          // the tail of the typing: paste the Stan link → Find who can say yes
          id: "S05", label: "Stan link → Find who can say yes", slot: 5, fromMoment: "paste-stan-link", lead: 1.6, untilMoment: "click-find", tail: 0.5,
          zooms: [{ moment: "paste-stan-link", rect: [0.24, 0.42, 0.52, 0.3], hold: 2.0 }],
        },
        {
          // the loading screens, compressed (≥ 0.5 s of "Reading about you…" at 4×)
          id: "S05", label: "Reading about you… (loading, sped up)", slot: 1.4, fit: "speed", fromMoment: "reading-your-page", lead: 0.5, untilMoment: "first-target", tail: -0.25,
        },
        {
          // land on the three target tabs and hold there: never into the orbit (S08 restarts it)
          id: "S05", label: "three target tabs", fromMoment: "first-target", lead: 0.15, untilMoment: "targets-visible", tail: 0.35,
          zooms: [{ moment: "first-target", x: 0.5, y: 0.3, zoom: 1.2, hold: 8 }],
        },
      ],
    },
    vo: "Paste your Stan Store link and a goal. Bridge reads who you are off your page, and finds the people at the brand who can say yes, each with a public source.",
    target: 11, tail: 1.5, // VO reads fast (204 wpm): give the picture room
    callouts: [{ text: "your Stan Store", moment: "paste-stan-link", x: 0.425, y: 0.605, at: 0.8, dur: 2.2, side: "right", len: 46 }], // right of the URL, leader ends at its end
  },
  C2: {
    id: "C2", name: "Chapter 2", visual: { kind: "chapter", n: 2, kicker: "The path", title: "See who can introduce you" },
    target: 1.2, transitionIn: "push", music: "swell", sfx: "whoosh",
  },
  S08: {
    id: "S08", name: "Orbit → quote → rejected", chapter: CH2, mock: true,
    visual: {
      kind: "browser",
      clips: [
        {
          id: "S07", label: "orbit filling", slot: 4, fit: "speed", fromMoment: "first-orbit-chip", lead: 0.2, untilMoment: "glow-legend", tail: 3,
          zooms: [{ moment: "first-orbit-chip", x: 0.5, y: 0.8, zoom: 1.22, hold: 10 }], // orbit + counter card; tabs and edges in whitespace
        },
        {
          // straight to the source chip + quote tooltip (the full popover is S10's)
          // just the quote tooltip + source chips, as a floating card (the popover itself is first seen in S10)
          id: "S08", label: "source chip → quote", fromMoment: "hover-source-chip", lead: 0.3, untilMoment: "^quote-visible", tail: 3,
          float: 1.3, crop: [0.355, 0.596, 0.29, 0.14],
        },
        {
          // the rejected list, on screen for "Links that fail are thrown out, and shown to you."
          id: "S08c", label: "rejected list (tight crop)", startAtSentence: 1, fromMoment: "list-open|click-rejected|^start", lead: -0.3, float: 1.6, // populated from frame 1
          fallback: {
            id: "S08b", label: "rejected list", fromMoment: "list-open", lead: 0.3,
            zooms: [{ moment: "list-open", x: 0.77, y: 0.79, zoom: 2.3, hold: 10 }], // counters + goal bar out of frame
          },
        },
      ],
    },
    vo: "Then it maps who's around them, and every link has to prove itself in code: the quote must be on the page, with both names beside it. Links that fail are thrown out, and shown to you.",
    target: 14, min: 14,
  },
  S09: {
    id: "S09", name: "Stat card (live numbers)", visual: { kind: "stat" },
    vo: "Across four live runs: two hundred fifteen pages read, nine links kept, twenty-nine rejected.",
    target: 7, captions: false, live: true, transitionIn: "dissolve", tail: 0.3,
  },
  S16: {
    // the one live run: only if the footage exists; never next to mock footage in one frame
    id: "S16", name: "Live run (names blurred)", requires: "S16", liveFootage: "Live run · names blurred",
    visual: {
      kind: "browser",
      clips: [{
        // ~22 → 58 s at 8×, ending on the final counters (before the layout moves at research-done)
        id: "S16", label: "live run", fit: "speed", fromMoment: "first-orbit-chip", lead: 3.7, untilMoment: "research-done", tail: -0.1, holdEnd: 0.3,
        blurRects: [
          [0.3, 0.72, 0.18, 0.1], // the centre target's name + title under the photo
          [0.655, 0.582, 0.235, 0.058], // the per-run counters (would read as clashing with the 4-run totals)
        ],
      }],
    },
    caption: "This one's live: real pages, names blurred.",
    target: 4.8, sfx: "whoosh",
  },
  S10: {
    id: "S10", name: "Know well → Find my path", chapter: CH2, mock: true,
    visual: {
      kind: "browser",
      clips: [
        {
          id: "S10", label: "Jordan: chip → Know well → Done", slot: 6.2, fromMoment: "click-chip", lead: 0.6, untilMoment: "click-done", tail: 0.6,
          // one framing for the whole beat: chip + popover, the right panel (and its label change) out of frame
          zooms: [{ moment: "click-chip", offset: -0.6, x: 0.35, y: 0.457, zoom: 1.65, hold: 12 }],
        },
        {
          // the other taps, 4×, cropped to the orbit + "You know N" card (tab switch out of frame)
          id: "S10", label: "Priya, Sam → Find my path · 3 tapped", rate: 4, fromMoment: "click-done", lead: -0.6, untilMoment: "click-find-path", tail: 0.8,
          zooms: [{ moment: "click-done", offset: 0.6, x: 0.5, y: 0.6, zoom: 1.25, hold: 10 }], // orbit + "You know N" card; tabs out of frame
        },
      ],
    },
    vo: "You don't remember your network. You recognise it. Tap who you know.",
    target: 6, min: 9.4, // Jordan at 1×, the flurry at 4× (badged), land on Find my path
    callouts: [{ text: "+ tap everyone you know", clip: 1, x: 0.77, y: 0.325, at: 0.15, dur: 2.4, side: "above", len: 44 }], // above the panel, in whitespace
  },
  C3: {
    id: "C3", name: "Chapter 3", visual: { kind: "chapter", n: 3, kicker: "The conversation", title: "Get things to talk about" },
    target: 1.2, transitionIn: "push", music: "swell", sfx: "whoosh",
  },
  S12: {
    id: "S12", name: "Path · talk points · your voice", chapter: CH3, mock: true,
    visual: {
      kind: "browser",
      clips: [
        {
          id: "S12", label: "path · things to talk about", slot: 6.9, fit: "speed", fromMoment: "results-visible", lead: 0.2, untilMoment: "click-things-to-talk-about", tail: 2.6,
          zooms: [
            { moment: "results-visible", rect: [0.1, 0.2, 0.34, 0.44], hold: 2.4 }, // path card with a receipt on each hop
            { moment: "click-things-to-talk-about", x: 0.69, y: 0.47, zoom: 1.95, hold: 2.6 }, // left edge in the gutter between the panels
          ],
        },
        {
          id: "S12b", label: "Your voice / Generic flip", fit: "speed", fromMoment: "click-generic", lead: 0.6, untilMoment: "click-your-voice", tail: 2.4,
          zooms: [{ moment: "click-generic", x: 0.69, y: 0.47, zoom: 1.95, hold: 10 }], // the toggle + the message box; left edge in the gutter
        },
      ],
    },
    vo: "You get the path, with proof on every step, something real you share, and the ask in your own voice. You send it. Bridge never sends anything.",
    target: 12, min: 14.5,
    callouts: [{ text: "learned from your own writing", clip: 1, x: 0.752, y: 0.27, at: 0, wholeClip: true, side: "left", len: 26 }], // in the gap left of the toggle; leader stops at its edge
  },
  S13: {
    id: "S13", name: "Path Card on a phone", chapter: CH3, mock: true,
    visual: {
      kind: "phone",
      clips: [
        {
          // Intro → recording; ends on the countdown ring (before the "0:00" player appears)
          id: "S13a", label: "Path Card → Intro → voice vouch", slot: 5, fit: "speed", fromMoment: "tap-intro", lead: 0.5, untilMoment: "tap-stop", tail: 0.3,

        },
        {
          id: "S13b", label: "target view → Book a call", fit: "speed", fromMoment: "tap-book", lead: 1.5, untilMoment: "booked", tail: 0.9,

        },
      ],
    },
    vo: "Your friend vouches by voice on a Path Card, and the brand books a call right on your Stan page.",
    target: 9, min: 9, tail: 1.8, // 232 wpm: picture room after the line
    callouts: [{ text: "stan.store/kaybeauty", clip: 1, moment: "tap-book", x: 0.02, y: 0.945, at: 1.5, dur: 2.2, side: "left", len: 70 }], // dot on the button's left edge, pill outside the phone
  },
  S14: {
    id: "S14", name: "Text Bridge (sim)", chapter: CH3, mock: true,
    visual: {
      kind: "phone",
      clips: [{
        // the thread up to "Finding your best path…", sped up
        id: "S14", label: "Text Bridge thread", slot: 3.2, fit: "speed", fromMoment: "list-arrived", lead: 1.6, untilMoment: "text-numbers", tail: 1.4,
      }, {
        // jump past the scroll to the finished thread: path reply + Path Card link landed, no typing dots;
        // the top of the thread (an awkward test-world line) is faded out
        id: "S14", label: "path + Path Card link", fromMoment: "thread-complete", lead: -0.05, tail: 0.4, untilMoment: "thread-complete",
        maskTop: 0.36,
      }],
    },
    vo: "No app? Just text it.",
    target: 5, min: 5, max: 5.5,
    sim: "Text Bridge · simulated phone, real pipeline, replayed run", // no time claims on screen
  },
  S15: {
    id: "S15", name: "End card", visual: { kind: "end" },
    vo: "Bridge. A source for every link, and someone who knows you, vouching for you.",
    target: 6, captions: false, transitionIn: "dissolve", music: "swell",
  },
  // Teaser-only beats
  T00: {
    id: "T00", name: "Teaser hook", visual: { kind: "teaserHook", lines: ["Our AI proposed 38 links.", "29 failed the check."] },
    target: 2.2, live: true,
  },
  T99: {
    id: "T99", name: "End mark", visual: { kind: "end", compact: true }, target: 2.0, transitionIn: "dissolve", music: "swell",
  },
};

// ─── Cuts ───────────────────────────────────────────────────────────────────────────────────
export type Layout = "h" | "v";
export interface CutItem {
  shot: string;
  sentences?: number[]; // keep only these VO sentences (0-based)
  clips?: ClipDef[]; // override the shot's footage clips
  target?: number;
  min?: number;
  captions?: boolean;
  transitionIn?: TransitionIn;
}
export interface CutDef {
  id: string; width: number; height: number; layout: Layout;
  items: (string | CutItem)[];
  maxSeconds?: number; // throws above this
  /** If the cut comes in shorter than this, footage shots get extra hold (≤ 3 s each) to reach it. */
  fillTo?: number;
}

export const CUTS: Record<string, CutDef> = {
  Hero: {
    id: "Hero", width: 1920, height: 1080, layout: "h", maxSeconds: HERO_GUARD_SECONDS,
    items: ["S01", "S02", "C1", "S05", "C2", "S08", "S09", "S16", "S10", "C3", "S12", "S13", "S14", "S15"], // S16 only if its footage exists
  },
  BIP60: {
    id: "BIP60", width: 1920, height: 1080, layout: "h", maxSeconds: 59.5,
    items: ["S01", "S08", "S09", "S10", "S12", { shot: "S15", sentences: [0], target: 3.5, min: 3.5 }],
  },
  BIP60Vertical: {
    id: "BIP60Vertical", width: 1080, height: 1920, layout: "v", maxSeconds: 59.5,
    items: ["S01", "S08", "S09", "S10", "S12", { shot: "S15", sentences: [0], target: 3.5, min: 3.5 }],
  },
  Teaser15: {
    id: "Teaser15", width: 1080, height: 1920, layout: "v", maxSeconds: 18,
    items: [
      "T00",
      {
        shot: "S08", sentences: [1], target: 4.5, min: 3.8,
        clips: [{
          id: "S08c", label: "rejected list (tight crop)", fromMoment: "list-open|click-rejected|^start", lead: -0.3, float: 1.6,
          fallback: {
            id: "S08b", label: "rejected list", fromMoment: "list-open", lead: 0.3,
            zooms: [{ moment: "list-open", x: 0.77, y: 0.79, zoom: 2.3, hold: 10 }],
          },
        }],
      },
      { shot: "S09", min: 5.5, target: 6 },
      "T99",
    ],
  },
};

// ─── Built timeline types ───────────────────────────────────────────────────────────────────
export interface ResolvedMoment extends Moment { f: number } // frame within the segment
export interface ResolvedClip {
  def: ClipDef; asset: ClipAsset | null;
  file: string | null; // relative to public/, e.g. "footage/S07.mp4"
  from: number; frames: number; // placement within the segment
  srcIn: number; srcOut: number | null; rate: number;
  playFrames: number; // frames of real playback; the rest holds the last frame
  width: number; height: number;
  moments: ResolvedMoment[];
}
export interface ResolvedCallout { text: string; f: number; frames: number; x: number; y: number; clip: number; side?: CalloutDef["side"]; len?: number }
export interface VoPiece { srcStart: number; srcEnd: number; at: number /* frame in segment */ }
export interface Segment {
  key: string; shot: ShotDef; layout: Layout;
  from: number; frames: number; transitionIn: TransitionIn; transitionFrames: number;
  vo: { file: string; pieces: VoPiece[] } | null;
  voEstimated: boolean; // captions timed by estimate (no timing.json words)
  words: Word[]; // segment-relative seconds, for captions + beats
  sentenceStarts: number[]; // segment-relative seconds of each kept sentence
  captions: boolean;
  clips: ResolvedClip[];
  callouts: ResolvedCallout[];
}
export interface BuiltCut { cut: CutDef; segments: Segment[]; frames: number; seconds: number }

// ─── Builder ────────────────────────────────────────────────────────────────────────────────
export const splitSentences = (t: string) => t.split(/(?<=[.!?])\s+/).filter(Boolean);
const tokens = (t: string) => t.split(/\s+/).filter(Boolean);

/** Spread a line's words over [a, b] seconds, weighted by length, with pauses after punctuation. */
function estimateWords(text: string, a: number, b: number): Word[] {
  const ws = tokens(text);
  const weight = (w: string) => w.length + 2 + (/[.!?]$/.test(w) ? 6 : /[,:;]$/.test(w) ? 3 : 0);
  const total = ws.reduce((s, w) => s + weight(w), 0) || 1;
  let t = a;
  return ws.map((w) => {
    const d = ((b - a) * weight(w)) / total;
    const word = { text: w, start: t, end: t + d * 0.85 };
    t += d;
    return word;
  });
}

/** Which timing words belong to which script sentence (by proportional word index). */
function sentenceWordRanges(text: string, nWords: number): [number, number][] {
  const counts = splitSentences(text).map((s) => tokens(s).length);
  const total = counts.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return counts.map((c) => {
    const s = Math.round((acc / total) * nWords);
    acc += c;
    return [s, Math.round((acc / total) * nWords)];
  });
}

/** Attach timeline camera targets to manifest key moments (matched by label). */
function withZooms(ms: Moment[], zooms?: ZoomDef[]): Moment[] {
  const out: Moment[] = ms.map((m) => ({ ...m }));
  for (const z of zooms ?? []) {
    const m = findMoment(ms, z.moment);
    if (!m) continue;
    const target = { rect: z.rect, x: z.x, y: z.y, zoom: z.zoom, hold: z.hold ?? 1.5, ripple: false };
    if (z.offset) out.push({ ...m, ...target, t: m.t + z.offset, label: `${m.label}+zoom`, type: "zoom" });
    else Object.assign(out.find((o) => o.t === m.t && o.label === m.label)!, target);
  }
  return out.sort((a, b) => a.t - b.t);
}

const NICE_RATES = [1, 1.25, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32];
const niceRate = (need: number) => NICE_RATES.find((r) => r >= need - 1e-3) ?? Math.ceil(need);
const findMoment = (ms: Moment[], re?: string) => (re ? ms.find((m) => new RegExp(re, "i").test(m.label)) : undefined);
const sec = (s: number) => Math.round(s * FPS);

function resolveClips(defsIn: ClipDef[], frames: number, phone: boolean, sentenceStarts: number[]): ResolvedClip[] {
  const defs = defsIn.map((d) => (d.fallback && !assets.clips[d.id]?.file ? { ...d.fallback, startAtSentence: d.startAtSentence } : d));
  // Groups split at sentence-anchored clips; each group shares its span between fixed + flexible slots.
  const anchors = defs.map((d) => (d.startAtSentence != null && sentenceStarts[d.startAtSentence] != null
    ? Math.min(frames - FPS, Math.max(FPS, sec(sentenceStarts[d.startAtSentence] - 0.3))) : null));
  const slots: number[] = new Array(defs.length).fill(0);
  let g0 = 0;
  for (let g = 0; g <= defs.length; g++) {
    if (g === defs.length || (g > g0 && anchors[g] != null)) {
      const start = anchors[g0] ?? (g0 === 0 ? 0 : null) ?? 0;
      const end = g === defs.length ? frames : anchors[g]!;
      const span = Math.max(FPS / 2, end - start);
      const grp = defs.slice(g0, g);
      const fixed = grp.reduce((a, d) => a + (d.slot ? sec(d.slot) : 0), 0);
      const flex = grp.filter((d) => !d.slot).length;
      const rest = Math.max(0, span - Math.min(fixed, span - FPS / 2));
      let used = 0;
      grp.forEach((d, k) => {
        let sl = d.slot ? Math.min(sec(d.slot), span - FPS / 2) : Math.floor(rest / Math.max(1, flex));
        if (k === grp.length - 1) sl = span - used;
        slots[g0 + k] = Math.max(1, sl);
        used += sl;
      });
      g0 = g;
    }
  }
  let cursor = 0;
  return defs.map((def, i) => {
    const slot = i === defs.length - 1 ? frames - cursor : slots[i];
    const a = assets.clips[def.id] ?? null;
    const file = a?.file ?? null;
    let srcIn = a?.in ?? 0;
    let srcOut = file ? (a?.out ?? a?.duration ?? null) : null;
    const allMoments = withZooms(a?.moments ?? [], def.zooms);
    const m = findMoment(a?.moments ?? [], def.fromMoment); // manifest moments only (not zoom-offset ones)
    if (m) srcIn = Math.max(0, m.t - (def.lead ?? 0.4));
    else if (def.fromEnd && srcOut != null) srcIn = Math.max(srcIn, srcOut - def.fromEnd);
    const u = findMoment(a?.moments ?? [], def.untilMoment);
    if (u && srcOut != null) srcOut = Math.min(srcOut, u.t + (def.tail ?? 2));
    let rate = def.rate ?? a?.rate ?? 1;
    const playSlot = Math.max(FPS / 2, slot - sec(def.holdEnd ?? 0));
    if (def.fit === "speed" && srcOut != null && !def.rate && !a?.rate) {
      const need = (srcOut - srcIn) / (playSlot / FPS);
      if (need > rate) rate = niceRate(need * 0.96); // round down a hair; the end trims
    }
    let playFrames = slot;
    if (srcOut != null) {
      const play = sec((srcOut - srcIn) / rate);
      if (play > playSlot) srcOut = srcIn + (playSlot / FPS) * rate; // too long: trim the end
      playFrames = Math.min(playSlot, play);
    }
    const moments: ResolvedMoment[] = allMoments
      .filter((mm) => mm.t >= srcIn - 0.05 && (srcOut == null || mm.t <= srcOut + 0.05))
      .map((mm) => ({ ...mm, f: cursor + Math.round(((mm.t - srcIn) / rate) * FPS) }));
    const rc: ResolvedClip = {
      def, asset: a, file, from: cursor, frames: slot, srcIn, srcOut, rate, playFrames,
      width: a?.width ?? (phone ? 1179 : 1920), height: a?.height ?? (phone ? 2556 : 1080),
      moments,
    };
    cursor += slot;
    return rc;
  });
}

const MAX_FILL = 4.5; // seconds of extra hold per footage shot

export function buildCut(cutId: string): BuiltCut {
  const cut = CUTS[cutId];
  if (!cut) throw new Error(`Unknown cut ${cutId}`);
  let built = buildPass(cut, {});
  if (cut.fillTo && built.seconds < cut.fillTo) {
    // Let the UI breathe: spread the shortfall over footage shots, weighted by their length.
    const deficit = cut.fillTo - built.seconds;
    const eligible = built.segments.filter((s) => (s.shot.visual.kind === "browser" || s.shot.visual.kind === "phone") && !s.shot.max);
    const total = eligible.reduce((a, s) => a + s.frames, 0) || 1;
    const extra: Record<string, number> = {};
    for (const s of eligible) extra[s.key] = Math.min(MAX_FILL, (deficit * s.frames) / total);
    built = buildPass(cut, extra);
  }
  if (cut.maxSeconds && built.seconds > cut.maxSeconds) {
    throw new Error(
      `${cutId} runs ${built.seconds.toFixed(1)} s, over its ${cut.maxSeconds} s guard. ` +
      `Trim VO sentences (CutItem.sentences) or lower targets in src/timeline.ts.`,
    );
  }
  if (cutId === "Hero" && (built.seconds < HERO_TARGET[0] || built.seconds > HERO_TARGET[1])) {
    console.warn(`[timeline] Hero is ${built.seconds.toFixed(1)} s; target ${HERO_TARGET[0]}–${HERO_TARGET[1]} s.`);
  }
  return built;
}

function buildPass(cut: CutDef, extra: Record<string, number>): BuiltCut {
  const cutId = cut.id;
  const segments: Segment[] = [];
  let cursor = 0;

  cut.items.forEach((raw, idx) => {
    const item: CutItem = typeof raw === "string" ? { shot: raw } : raw;
    const base = SHOTS[item.shot];
    if (!base) throw new Error(`Cut ${cutId}: unknown shot ${item.shot}`);
    if (base.requires && !assets.clips[base.requires]?.file) return; // optional shot, footage not here
    const shot: ShotDef = item.clips && (base.visual.kind === "browser" || base.visual.kind === "phone")
      ? { ...base, visual: { ...base.visual, clips: item.clips } }
      : base;

    // VO
    const voA = shot.vo ? assets.vo[shot.voFrom ?? shot.id] ?? null : null;
    const sentences = shot.vo ? splitSentences(shot.vo) : [];
    const keep = item.sentences ?? sentences.map((_, i) => i);
    const keptText = keep.map((i) => sentences[i]).filter(Boolean).join(" ");
    const tailPad = shot.tail ?? (shot.visual.kind === "browser" || shot.visual.kind === "phone" ? PAD.tailFootage : PAD.tail);

    let vo: Segment["vo"] = null;
    let words: Word[] = [];
    let sentenceStarts: number[] = [];
    let voEstimated = true;
    let seconds: number;

    if (voA && voA.duration) {
      const fileIn = voA.in ?? 0;
      const fileOut = voA.out ?? voA.duration;
      // Source-time words for the whole file (real when timing.json has them).
      const srcWords = voA.words.length ? voA.words : estimateWords(shot.vo!, fileIn + 0.05, fileOut - 0.1);
      voEstimated = !voA.words.length;
      const ranges = voA.words.length && voA.sentences?.length === sentences.length
        ? voA.sentences.map((st, i, all) => {
            const a = srcWords.findIndex((w) => w.start >= st.start - 0.02);
            const nextStart = all[i + 1]?.start ?? Infinity;
            const b = srcWords.findIndex((w) => w.start >= nextStart - 0.02);
            return [a < 0 ? srcWords.length : a, b < 0 ? srcWords.length : b] as [number, number];
          })
        : sentenceWordRanges(shot.vo!, srcWords.length);
      // Group kept sentences into contiguous runs → audio pieces.
      const runs: number[][] = [];
      for (const i of keep) {
        const last = runs[runs.length - 1];
        if (last && last[last.length - 1] === i - 1) last.push(i); else runs.push([i]);
      }
      const allKept = keep.length === sentences.length;
      const pieces: VoPiece[] = [];
      let at = PAD.lead;
      for (const run of runs) {
        const [w0] = ranges[run[0]];
        const [, w1] = ranges[run[run.length - 1]];
        const first = srcWords[w0], lastW = srcWords[Math.max(w0, w1 - 1)];
        const srcStart = allKept ? fileIn : Math.max(fileIn, (first?.start ?? fileIn) - 0.06);
        const srcEnd = allKept ? fileOut : Math.min(fileOut, (lastW?.end ?? fileOut) + 0.15);
        pieces.push({ srcStart, srcEnd, at: sec(at) });
        for (const si of run) {
          const [a, b] = ranges[si];
          const ws = srcWords.slice(a, b);
          if (ws.length) sentenceStarts.push(at + ws[0].start - srcStart);
          for (const w of ws) words.push({ text: w.text, start: at + w.start - srcStart, end: at + w.end - srcStart });
        }
        at += srcEnd - srcStart + PAD.pieceGap;
      }
      at -= PAD.pieceGap;
      vo = { file: voA.file, pieces };
      seconds = at + tailPad;
      seconds = Math.max(seconds, item.min ?? shot.min ?? 0);
      if (shot.max) seconds = Math.min(Math.max(shot.max, at + 0.2), seconds);
    } else if (shot.caption) {
      seconds = item.target ?? shot.target;
      words = estimateWords(shot.caption, 0.2, seconds - 0.3);
      sentenceStarts = [0.2];
    } else {
      seconds = item.target ?? shot.target;
      seconds = Math.max(seconds, item.min ?? 0);
      if (keptText) {
        words = estimateWords(keptText, PAD.lead, seconds - tailPad);
        // sentence starts from the estimate
        let wi = 0;
        for (const s of keptText.split(/(?<=[.!?])\s+/)) { sentenceStarts.push(words[wi]?.start ?? 0); wi += tokens(s).length; }
      }
    }

    seconds += extra[`${cutId}-${idx}-${shot.id}`] ?? 0;
    const frames = sec(seconds);
    let transitionIn: TransitionIn = idx === 0 ? "cut" : item.transitionIn ?? shot.transitionIn ?? "cut";
    // Honesty: a frame must never mix live numbers with mock-data UI, so those joins hard-cut.
    const prev = segments[segments.length - 1]?.shot;
    const isUi = (x?: ShotDef) => x?.visual.kind === "browser" || x?.visual.kind === "phone";
    if ((shot.live && isUi(prev)) || (prev?.live && isUi(shot))) transitionIn = "cut";
    if ((shot.liveFootage && prev?.mock) || (prev?.liveFootage && shot.mock)) transitionIn = "cut"; // live ≠ mock in one frame
    const transitionFrames = TRANSITION_FRAMES[transitionIn];
    const from = Math.max(0, cursor - transitionFrames);

    const clips = shot.visual.kind === "browser" || shot.visual.kind === "phone" ? resolveClips(shot.visual.clips, frames, shot.visual.kind === "phone", sentenceStarts) : [];
    const callouts: ResolvedCallout[] = (shot.callouts ?? [])
      .filter(() => !item.clips) // callouts are tied to the shot's own clip layout
      .map((c) => {
        const clip = clips[c.clip ?? 0];
        const m = clip ? findMoment(clip.asset?.moments ?? [], c.moment) : undefined;
        const mr = m && clip?.moments.find((x) => x.t === m.t);
        const hasPt = m && m.x != null && m.y != null;
        return {
          text: c.text, clip: c.clip ?? 0, side: c.side, len: c.len,
          f: c.wholeClip ? clip?.from ?? 0 : mr ? mr.f + 6 : (clip?.from ?? 0) + sec(c.at),
          frames: c.wholeClip ? clip?.frames ?? sec(3) : sec(c.dur ?? 3),
          x: hasPt ? m!.x! : c.x, y: hasPt ? m!.y! : c.y,
        };
      });

    segments.push({
      key: `${cutId}-${idx}-${shot.id}`, shot, layout: cut.layout, from, frames,
      transitionIn, transitionFrames, vo, voEstimated, words, sentenceStarts,
      captions: (item.captions ?? shot.captions ?? true) && words.length > 0,
      clips, callouts,
    });
    cursor = from + frames;
  });

  return { cut, segments, frames: cursor, seconds: cursor / FPS };
}

/** Find the segment-relative time of the first word matching re (after `after` seconds). */
export function wordTime(words: Word[], re: RegExp, after = -1): number | null {
  const w = words.find((x) => x.start > after && re.test(x.text.toLowerCase().replace(/[^a-z0-9'-]/g, "")));
  return w ? w.start : null;
}

/** Pick an sfx file by name. */
export function sfxFile(re: RegExp): string | null {
  return assets.sfx.find((s) => re.test(s.name))?.file ?? null;
}
/**
 * Where the bed sits in a cut: end-aligned, so the track's own ending lands on the end card and
 * its swell (MUSIC.swellAt) lands in the last stretch. Returns frames: `startAt` in the cut and
 * `trimBefore` into the file.
 */
export function musicPlan(built: BuiltCut) {
  const pick = assets.music.find((m) => MUSIC.match.test(m.name)) ?? musicFile(built.seconds);
  if (!pick) return null;
  const dur = pick.duration ?? built.seconds;
  const offset = dur - built.seconds - MUSIC.endPad; // > 0: skip the file's head; < 0: start the bed later
  const trimBefore = Math.max(0, Math.round(offset * FPS));
  const startAt = Math.max(0, Math.round(-offset * FPS));
  const swellFrame = startAt + Math.round((MUSIC.swellAt - Math.max(0, offset)) * FPS);
  const lufs = pick.lufs ?? -16;
  const g = (target: number) => Math.pow(10, (target - lufs) / 20);
  return {
    file: pick.file, trimBefore, startAt, swellFrame, loop: dur < built.seconds - 1,
    gain: { noVo: g(MUSIC.lufsNoVo), underVo: g(MUSIC.lufsUnderVo), swell: g(MUSIC.lufsSwell) },
  };
}

/** The bed: the shortest "_edit" (else any) track that covers the cut; else the longest (looped). */
export function musicFile(seconds = 0): AudioAsset | null {
  const ok = assets.music.filter((m) => (m.duration ?? 0) >= seconds - 2).sort((a, b) => (a.duration ?? 0) - (b.duration ?? 0));
  const pick = ok.find((m) => /edit|bed/i.test(m.name)) ?? ok[0];
  return pick ?? [...assets.music].sort((a, b) => (b.duration ?? 0) - (a.duration ?? 0))[0] ?? null;
}
