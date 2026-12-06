// Renders any cut from src/timeline.ts: segments (with their transition in), captions, VO, the
// ducked music bed and SFX.
import React, { useMemo } from "react";
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame } from "remotion";
import { Captions } from "../components/Captions";
import { ChapterCard, EndCard, Opener, StatCard, TeaserHook } from "../components/Cards";
import { BrowserShot, PhoneShot } from "../components/Footage";
import { ProblemScene } from "../components/ProblemScene";
import { C, EASE_OUT, FONT } from "../theme";
import { BuiltCut, buildCut, FPS, musicPlan, Segment, sfxFile } from "../timeline";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

function SegmentView({ seg }: { seg: Segment }) {
  const v = seg.shot.visual;
  switch (v.kind) {
    case "opener": return <Opener seg={seg} />;
    case "problem": return <ProblemScene seg={seg} />;
    case "chapter": return <ChapterCard n={v.n} kicker={v.kicker} title={v.title} v={seg.layout === "v"} />;
    case "stat": return <StatCard seg={seg} />;
    case "end": return <EndCard seg={seg} compact={v.compact} />;
    case "teaserHook": return <TeaserHook lines={v.lines} seg={seg} />;
    case "browser": return <BrowserShot seg={seg} />;
    case "phone": return <PhoneShot seg={seg} />;
  }
}

/** Dissolve (opacity) or push (opacity + scale-down + blur) into a segment. Nothing spins. */
function TransitionIn({ seg, children }: { seg: Segment; children: React.ReactNode }) {
  const f = useCurrentFrame();
  const n = seg.transitionFrames;
  if (!n || f >= n) return <AbsoluteFill>{children}</AbsoluteFill>;
  const p = interpolate(f, [0, n], [0, 1], { ...clamp, easing: EASE_OUT });
  const style: React.CSSProperties = seg.transitionIn === "push"
    ? { opacity: p, transform: `scale(${1.06 - 0.06 * p})`, filter: `blur(${(1 - p) * 14}px)` }
    : { opacity: p };
  return <AbsoluteFill style={style}>{children}</AbsoluteFill>;
}

// ─── Audio ──────────────────────────────────────────────────────────────────────────────────
function musicGains(built: BuiltCut, gain: { noVo: number; underVo: number; swell: number }): Float32Array {
  const n = built.frames;
  const g = new Float32Array(n);
  // duck under every VO piece (6-frame attack before, 14-frame release after)
  const duck = new Float32Array(n);
  for (const s of built.segments) {
    for (const p of s.vo?.pieces ?? []) {
      const a = s.from + p.at, b = a + Math.round((p.srcEnd - p.srcStart) * FPS);
      for (let f = Math.max(0, a - 6); f < Math.min(n, b + 14); f++) {
        const k = f < a ? (f - (a - 6)) / 6 : f > b ? 1 - (f - b) / 14 : 1;
        duck[f] = Math.max(duck[f], k);
      }
    }
  }
  for (let f = 0; f < n; f++) g[f] = gain.noVo + (gain.underVo - gain.noVo) * duck[f];
  // swell on chapter cards and the end (8-frame ramps); the end card has VO, so it swells between words only partly
  for (const s of built.segments) {
    if (s.shot.music !== "swell") continue;
    const a = s.from, b = s.from + s.frames;
    for (let f = Math.max(0, a - 8); f < Math.min(n, b + 8); f++) {
      const k = Math.max(0, Math.min(1, f < a ? (f - (a - 8)) / 8 : f >= b ? 1 - (f - b) / 8 : 1));
      const target = s.vo ? Math.max(g[f], (gain.underVo + gain.swell) / 2) : gain.swell;
      g[f] = g[f] + (target - g[f]) * k;
    }
  }
  // fade in 12 frames, fade out the last 1.5 s
  for (let f = 0; f < Math.min(12, n); f++) g[f] *= f / 12;
  for (let f = Math.max(0, n - 30); f < n; f++) g[f] *= (n - f) / 30;
  return g;
}

function AudioTracks({ built }: { built: BuiltCut }) {
  const music = useMemo(() => musicPlan(built), [built]);
  const gains = useMemo(() => (music ? musicGains(built, music.gain) : null), [built, music]);
  const whoosh = sfxFile(/whoosh|swoosh|swish|transition/i);
  const swell = sfxFile(/chapter|swell/i);
  const click = sfxFile(/click-soft|soft/i) ?? sfxFile(/click|tap|press/i);
  const riser = sfxFile(/riser/i);
  return (
    <>
      {built.segments.map((s) =>
        s.vo?.pieces.map((p, i) => (
          <Sequence key={`${s.key}-vo-${i}`} from={s.from + p.at} durationInFrames={Math.max(1, Math.round((p.srcEnd - p.srcStart) * FPS))} layout="none">
            <Audio src={staticFile(s.vo!.file)} trimBefore={Math.round(p.srcStart * FPS)} />
          </Sequence>
        )),
      )}
      {music && gains && (
        <Sequence from={music.startAt} layout="none">
          <Audio src={staticFile(music.file)} trimBefore={music.trimBefore} loop={music.loop}
            volume={(f) => gains[Math.min(gains.length - 1, Math.max(0, f + music.startAt))]} />
        </Sequence>
      )}
      {whoosh && built.segments.filter((s) => s.shot.sfx === "whoosh").map((s) => (
        <Sequence key={`${s.key}-wh`} from={Math.max(0, s.from - 4)} durationInFrames={45} layout="none">
          <Audio src={staticFile(whoosh)} volume={0.25} />
        </Sequence>
      ))}
      {swell && built.segments.filter((s) => s.shot.visual.kind === "chapter").map((s) => (
        // chapter-swell.wav's thump sits at 1.0 s: land it on the card's reveal (~4 frames in)
        <Sequence key={`${s.key}-sw`} from={Math.max(0, s.from + 4 - FPS)} durationInFrames={60} layout="none">
          <Audio src={staticFile(swell)} volume={0.4} />
        </Sequence>
      ))}
      {click && built.segments.flatMap((s) => s.clips.flatMap((c) => c.moments.filter((m) => m.type === "click").map((m, i) => (
        <Sequence key={`${s.key}-${c.def.id}-click-${i}`} from={s.from + m.f} durationInFrames={20} layout="none">
          <Audio src={staticFile(click)} volume={0.35} />
        </Sequence>
      ))))}
      {riser && built.segments.filter((s) => s.shot.visual.kind === "end" && !s.shot.visual.compact).map((s) => (
        <Sequence key={`${s.key}-riser`} from={Math.max(0, s.from - 36)} durationInFrames={45} layout="none">
          <Audio src={staticFile(riser)} volume={0.3} />
        </Sequence>
      ))}
    </>
  );
}

export function Cut({ cutId }: { cutId: string }) {
  const built = useMemo(() => buildCut(cutId), [cutId]);
  return (
    <AbsoluteFill style={{ background: C.navy, fontFamily: FONT }}>
      {built.segments.map((s) => (
        <Sequence key={s.key} from={s.from} durationInFrames={s.frames} name={`${s.shot.id} · ${s.shot.name}`} premountFor={30}>
          <TransitionIn seg={s}><SegmentView seg={s} /></TransitionIn>
        </Sequence>
      ))}
      {/* captions above every picture layer, so a dissolve never dims them */}
      {built.segments.filter((s) => s.captions).map((s) => (
        <Sequence key={`${s.key}-cap`} from={s.from} durationInFrames={s.frames} layout="none">
          <AbsoluteFill><Captions seg={s} /></AbsoluteFill>
        </Sequence>
      ))}
      <AudioTracks built={built} />
    </AbsoluteFill>
  );
}

export function cutFrames(cutId: string) {
  return buildCut(cutId).frames;
}
