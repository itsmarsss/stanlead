// v2 edit: which UI product shots sit over which graph beats (coordinator's mapping, 10:00).
// Frames are relative to the beat's segment. The graph draws everything else; `graphUI` says
// whether its own fallback UI stays on (off where a UI component replaces it, so no idea shows twice).
import React from "react";
import { AbsoluteFill, interpolate, Sequence, staticFile, useCurrentFrame } from "remotion";
import { TargetCards } from "../ui/TargetCards";
import { MessageType } from "../ui/MessageType";
import { PhonePathCard } from "../ui/PhonePathCard";
import { TextThread, textThreadEvents } from "../ui/TextThread";
import { StatCard } from "../ui/StatCard";
import { V2, type BeatId, type Seg } from "./beats";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Fade a layer in/out over its window (frames, segment-relative). */
function Window({ from, to, children, fadeIn = 8, fadeOut = 10 }: { from: number; to: number; children: React.ReactNode; fadeIn?: number; fadeOut?: number }) {
  return (
    <Sequence from={from} durationInFrames={Math.max(1, to - from)} layout="none">
      <Fader len={to - from} fadeIn={fadeIn} fadeOut={fadeOut}>{children}</Fader>
    </Sequence>
  );
}
function Fader({ len, fadeIn, fadeOut, children }: { len: number; fadeIn: number; fadeOut: number; children: React.ReactNode }) {
  const f = useCurrentFrame();
  const fi = fadeIn ? interpolate(f, [0, fadeIn], [0, 1], clamp) : 1;
  const fo = fadeOut ? interpolate(f, [len - fadeOut, len], [1, 0], clamp) : 1;
  const o = Math.min(fi, fo);
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
}

/** TargetCards' stale post card runs past the right edge at its own framing: scale the shot to 82 % from the left-centre. */
function Fit({ children }: { children: React.ReactNode }) {
  return <AbsoluteFill style={{ transform: "scale(0.82)", transformOrigin: "2% 50%" }}>{children}</AbsoluteFill>;
}

export interface BeatLayers { graphUI: boolean; graphType?: boolean; overlays: React.ReactNode; replace?: React.ReactNode }

// B04: cards rise where the graph's own 3D cards would (its t = 9.7 s on a 15 s clock)
const B04_RISE = 330; // after the "1 · Who can say yes" title has moved to its corner (t 9.4 + 1.45)
// B05: the stale beat, cards already up
const B05_STALE = 18;
// B09: the ask types in your voice after the path locks
const B09_MSG = 132; // after the receipt (t 6.2 on the graph clock ≈ frame 97 here)
// B11: "Text it, too", skipping the thread's empty first second
const B11_TEXT_AT = -48, B11_TEXT_END = 96;

export function layersFor(seg: Seg): BeatLayers {
  const id: BeatId = seg.beat.id;
  const n = seg.frames;
  switch (id) {
    case "B04":
      return { graphUI: false, overlays: <Window from={B04_RISE - 4} to={n} fadeOut={0}><Fit><TargetCards staleAt={null} riseAt={4} /></Fit></Window> };
    case "B05":
      // riseAt just before the cut keeps the component's camera where the B04 cards left it
      return { graphUI: false, graphType: false, overlays: <Window from={0} to={n} fadeIn={0}><Fit><TargetCards staleAt={B05_STALE} riseAt={-24} barsSettled /></Fit></Window> };
    case "B09":
      return { graphUI: false, overlays: <Window from={B09_MSG} to={Math.min(n - 52, B09_MSG + 96)}><MessageType at={0} sentencesShown={1} /></Window> };
    case "B11":
      if (!seg.graph) return { graphUI: true, overlays: null }; // vertical cuts: lockup only
      // the thread plays whole ("No app? Text it." title included) and dissolves only after doneAt
      return { graphUI: false, overlays: <Window from={0} to={textThreadEvents(0).doneAt + 14} fadeIn={0} fadeOut={14}><TextThread at={0} /></Window> };
    default:
      return { graphUI: true, overlays: null };
  }
}

/** B10 is the UI phone (it plays the example vouch itself, at the music's pull-back). */
export function VouchPathCard({ seg }: { seg: Seg }) {
  const voiceAt = seg.vouch?.at ?? 168;
  return (
    <AbsoluteFill style={{ background: "radial-gradient(110% 80% at 50% 45%, #1B2A7A 0%, #0B1340 55%, #060A22 100%)" }}>
      <PhonePathCard at={0} voiceAt={voiceAt} audioSrc={staticFile(V2.vouch?.file ?? "audio/v2/vouch-example.wav")} playAudio />
    </AbsoluteFill>
  );
}

/** The real numbers: values blur in sharp (no rolling digits). 9:16 shows the 16:9 card scaled to the width. */
export function StatCardBeat({ v = false }: { v?: boolean }) {
  if (!v) return <AbsoluteFill style={{ background: "#131F60" }}><StatCard at={0} /></AbsoluteFill>;
  const k = 1080 / 1920;
  return (
    <AbsoluteFill style={{ background: "#131F60", overflow: "hidden" }}>
      <div style={{ position: "absolute", left: 0, top: 640 - (1080 * k) / 2, width: 1920, height: 1080, transform: `scale(${k})`, transformOrigin: "0 0" }}><StatCard at={0} /></div>
    </AbsoluteFill>
  );
}

/** Segment-relative sound events from the UI components (frames), merged with SFX_CUES. */
export function uiSfx(seg: Seg): { f: number; sfx: string }[] {
  switch (seg.beat.id) {
    case "B04": return [{ f: B04_RISE + 4, sfx: "glass_whoosh" }];
    case "B05": return [{ f: B05_STALE, sfx: "glass_whoosh_short" }, { f: B05_STALE + 54, sfx: "stamp_thunk" }];
    case "B09": return [{ f: B09_MSG, sfx: "glass_whoosh_short" }];
    case "B10": { const v = seg.vouch?.at ?? 168; return [{ f: 0, sfx: "phone_rotate" }, { f: 70, sfx: "node_ping" }, { f: v, sfx: "tap" }, { f: v + 302, sfx: "tap" }, { f: v + 310, sfx: "glass_whoosh_short" }]; }
    case "B11": { if (!seg.graph) return []; const e = textThreadEvents(0); return [{ f: e.firstBubble, sfx: "message_pop" }, ...e.replies.map((r: number) => ({ f: r, sfx: "message_pop" }))]; }
    case "B07": return [{ f: 8, sfx: "node_ping" }];
    default: return [];
  }
}
