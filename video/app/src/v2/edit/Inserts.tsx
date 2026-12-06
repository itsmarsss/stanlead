// v2 edit: proof inserts (the real StanLead app on the example fixtures) as floating browser
// windows, and the B10 phone (P5 Path Card) carrying the example vouch.
import React from "react";
import { AbsoluteFill, Freeze, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { useAudioData, visualizeAudio } from "@remotion/media-utils";
import assetsJson from "../../generated/assets.json";
import { FONT } from "../../theme";
import { BuiltV2, FPS, INSERTS, InsertDef, Seg, V2 } from "./beats";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const MINT = "#30FFB4", INK = "#060A22";
type V1Clip = { file: string | null; width: number | null; height: number | null };
const V1 = (assetsJson as unknown as { clips: Record<string, V1Clip> }).clips;

interface Src { file: string; w: number; h: number; crop: [number, number, number, number]; clock: boolean; blur: InsertDef["blur"] }
function resolve(d: InsertDef, v: boolean): Src | null {
  const v2 = V2.footage[d.clip];
  // a v2 live clip (P6) would be uncropped; the mock inserts push in on their crop
  if (v2) return { file: v2.file, w: v2.width ?? 2560, h: v2.height ?? 1440, crop: d.live ? [0, 0, 1, 1] : (v ? d.vcrop : undefined) ?? d.crop ?? [0, 0, 1, 1], clock: false, blur: undefined };
  const fb = d.fallback ? V1[d.fallback] : null;
  if (fb?.file) return { file: fb.file, w: fb.width ?? 2560, h: fb.height ?? 1440, crop: d.crop ?? [0, 0, 1, 1], clock: !!d.crop, blur: d.blur };
  return null;
}

/** A source rect of a video, scaled to fill w×h (the rect's own aspect). */
function Cropped({ src, w, h, rect, from, rate, blur }: { src: Src; w: number; h: number; rect: [number, number, number, number]; from: number; rate: number; blur?: InsertDef["blur"] }) {
  const sx = w / (rect[2] * src.w), sy = h / (rect[3] * src.h);
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      <div style={{ position: "absolute", left: -rect[0] * src.w * sx, top: -rect[1] * src.h * sy, width: src.w, height: src.h, transform: `scale(${sx}, ${sy})`, transformOrigin: "0 0" }}>
        <OffthreadVideo src={staticFile(src.file)} trimBefore={Math.round(from * FPS)} playbackRate={rate} muted style={{ width: src.w, height: src.h }} />
        {(blur ?? []).map(([x, y, bw, bh], i) => (
          <div key={i} style={{ position: "absolute", left: x * src.w, top: y * src.h, width: bw * src.w, height: bh * src.h, borderRadius: 999, backdropFilter: "blur(40px)", WebkitBackdropFilter: "blur(40px)", background: "rgba(255,255,255,.5)" }} />
        ))}
      </div>
    </div>
  );
}

function Window({ d, src, frames, v }: { d: InsertDef; src: Src; frames: number; v: boolean }) {
  const f = useCurrentFrame();
  // the live run never shares a frame with mock UI or graph labels: hard cuts, opaque backdrop
  const inP = d.live ? 1 : easeOut(interpolate(f, [0, 12], [0, 1], clamp));
  const outP = d.live ? 0 : interpolate(f, [frames - 9, frames], [0, 1], clamp);
  const aspect = (src.crop[2] * src.w) / (src.crop[3] * src.h);
  // ≥ 70 % of the frame width, capped so it never runs into the captions
  let W = v ? 1080 - 96 : 1420, H = Math.round(W / aspect); // 9:16: full width with a 48 px gutter
  const maxH = v ? 760 : 800;
  if (H > maxH) { H = maxH; W = Math.round(H * aspect); }
  const chrome = 36;
  const cx = v ? 540 : 960, cy = v ? 640 : 480;
  const rate = (d.to - d.from) / d.dur;
  const label = rate > 1.2 ? `${d.label} · ${Math.round(rate)}× speed` : d.label;
  return (
    <AbsoluteFill style={{ background: d.live ? `radial-gradient(110% 80% at 50% 45%, #1B2A7A 0%, ${INK} 100%)` : `rgba(6,10,34,${0.55 * inP * (1 - outP)})` }}>
      <div style={{
        position: "absolute", left: cx - W / 2, top: cy - (H + chrome) / 2, width: W, height: H + chrome,
        opacity: inP * (1 - outP), transform: `perspective(1600px) translateY(${(1 - inP) * 40}px) scale(${0.94 + 0.06 * inP}) rotateX(${(1 - inP) * 8}deg)`,
        borderRadius: 16, overflow: "hidden", background: "#fff", boxShadow: "0 60px 160px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.12)",
      }}>
        <div style={{ height: chrome, background: "#F4F5F8", borderBottom: "1px solid #E4E6EC", display: "flex", alignItems: "center", gap: 7, padding: "0 14px" }}>
          {[0, 1, 2].map((i) => <div key={i} style={{ width: 11, height: 11, borderRadius: 9, background: "#D5D8E0" }} />)}
        </div>
        <div style={{ position: "relative", width: W, height: H }}>
          <Cropped src={src} w={W} h={H} rect={src.crop} from={d.from} rate={rate} blur={src.blur} />
          {src.clock && (
            // the live run's own clock overlay, composited back from its corner (the crop removes the top bar)
            <div style={{ position: "absolute", right: 10, top: 10, width: 0.115 * src.w * (W / (src.crop[2] * src.w)), height: 0.035 * src.h * (H / (src.crop[3] * src.h)), borderRadius: 6, overflow: "hidden", boxShadow: "0 4px 14px rgba(0,0,0,.25)" }}>
              <Cropped src={src} w={0.115 * src.w * (W / (src.crop[2] * src.w))} h={0.035 * src.h * (H / (src.crop[3] * src.h))} rect={[0.877, 0.006, 0.115, 0.035]} from={d.from} rate={rate} />
            </div>
          )}
        </div>
      </div>
      <div style={{ position: "absolute", left: cx - W / 2, top: cy - (H + chrome) / 2 - 52, opacity: inP * (1 - outP), display: "flex", gap: 10 }}>
        <div style={{ fontFamily: FONT, fontWeight: 600, fontSize: v ? 26 : 24, color: d.live ? INK : "#fff", background: d.live ? MINT : "rgba(255,255,255,.12)", border: "1px solid rgba(255,255,255,.2)", padding: "8px 16px", borderRadius: 999 }}>{label}</div>
      </div>
    </AbsoluteFill>
  );
}

export function InsertsLayer({ built }: { built: BuiltV2 }) {
  const defs = INSERTS[built.cut.id] ?? [];
  return (
    <>
      {defs.map((d, i) => {
        const seg = built.segs.find((s) => s.beat.id === d.beat);
        const src = resolve(d, built.cut.vertical);
        if (!seg || !src) return null;
        const from = seg.from + Math.round(seg.frames * d.at);
        const frames = Math.round(d.dur * FPS);
        return (
          <Sequence key={i} from={from} durationInFrames={frames} name={`insert ${d.clip}`}>
            <Window d={d} src={src} frames={frames} v={built.cut.vertical} />
          </Sequence>
        );
      })}
    </>
  );
}

// ─── B10: the Path Card on a phone (P5), with the example vouch ─────────────────────────────
export function VouchPhone({ seg, v }: { seg: Seg; v: boolean }) {
  const f = useCurrentFrame();
  const p5 = V2.footage["P5-card"];
  const tapPlay = 6.0, end = 10.2;
  const vAt = seg.vouch?.at ?? Math.round(seg.frames * 0.2);
  const srcStart = Math.max(0, tapPlay - vAt / FPS); // real time up to the play tap, which lands as the vouch starts
  const vEnd = vAt + (seg.vouch?.frames ?? 120);
  // source time for this frame: real time to the tap, then the player's progress spans the vouch
  const srcT = f <= vAt ? srcStart + f / FPS : tapPlay + ((end - tapPlay) * Math.min(1, (f - vAt) / Math.max(1, vEnd - vAt)));
  const enter = easeOut(interpolate(f, [0, 24], [0, 1], clamp));
  const push = 1 + 0.07 * interpolate(f, [0, seg.frames], [0, 1], clamp); // slow push on the whole shot
  const book = seg.vouch ? interpolate(f, [vAt - 75, vAt - 60, vAt - 8, vAt], [0, 1, 1, 0], clamp) : 0;
  const H = v ? 1000 : 900, Wp = Math.round(H * (1170 / 2532)), bez = 14;
  const cx = v ? 540 : 1180, top = v ? 260 : (1080 - H - bez * 2) / 2;
  const vouchOn = seg.vouch ? interpolate(f, [seg.vouch.at - 6, seg.vouch.at + 6, seg.vouch.at + seg.vouch.frames, seg.vouch.at + seg.vouch.frames + 10], [0, 1, 1, 0], clamp) : 0;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(110% 80% at 60% 45%, #1B2A7A 0%, #0B1340 55%, ${INK} 100%)` }}>
      <div style={{ position: "absolute", left: cx - Wp / 2 - bez, top: top + (1 - enter) * 60, width: Wp + bez * 2, height: H + bez * 2, borderRadius: 64, padding: bez,
        background: "linear-gradient(145deg,#2A2F4E,#10132A 40%,#0A0C1E)", boxShadow: "0 80px 160px rgba(0,0,0,.6), inset 0 0 0 2px rgba(255,255,255,.08)",
        transform: `perspective(1800px) rotateY(${(1 - enter) * -28 + Math.sin(f / 90) * 2.5}deg) rotateX(${(1 - enter) * 6}deg) scale(${push})`, opacity: enter }}>
        <div style={{ position: "relative", width: Wp, height: H, borderRadius: 50, overflow: "hidden", background: "#fff" }}>
          {p5 && (
            <Freeze frame={Math.round(srcT * FPS)}>
              <OffthreadVideo src={staticFile(p5.file)} muted style={{ width: Wp, height: H }} />
            </Freeze>
          )}
        </div>
      </div>
      {/* the payoff line: the brand books on your Stan page */}
      {book > 0 && (
        <div style={{ position: "absolute", left: v ? 84 : 200, top: v ? 1300 : 380, opacity: book, transform: `translateX(${(1 - book) * -30}px)`, fontFamily: FONT, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 18 }}>
          <div style={{ padding: "18px 30px", borderRadius: 999, background: "#D61F69", color: "#fff", fontSize: v ? 40 : 38, fontWeight: 700, boxShadow: "0 20px 50px rgba(214,31,105,.4)" }}>Book a call with Kay</div>
          <div style={{ fontSize: v ? 34 : 34, color: MINT, fontWeight: 600 }}>→ stan.store/kaybeauty</div>
        </div>
      )}
      {/* left column: who's speaking, and that it's an example voice */}
      <div style={{ position: "absolute", left: v ? 84 : 200, top: v ? 1300 : 380, opacity: vouchOn, fontFamily: FONT, color: "#fff" }}>
        <div style={{ fontSize: v ? 26 : 26, fontWeight: 600, letterSpacing: "0.14em", textTransform: "uppercase", color: MINT }}>Jordan vouches</div>
        <Wave f={f - (seg.vouch?.at ?? 0)} on={vouchOn} v={v} />
        <div style={{ fontSize: v ? 24 : 22, color: "rgba(242,244,248,.7)", marginTop: 16 }}>example voice · names are fictional</div>
      </div>
    </AbsoluteFill>
  );
}
/** The vouch's real waveform (its audio, visualised), mirrored around the centre bar. */
function Wave({ f, on, v }: { f: number; on: number; v: boolean }) {
  const n = 28;
  const { fps } = useVideoConfig();
  const data = useAudioData(V2.vouch ? staticFile(V2.vouch.file) : staticFile("audio/v2/vo/B10.wav"));
  const bins = data && f >= 0 ? visualizeAudio({ fps, frame: f, audioData: data, numberOfSamples: 32, optimizeFor: "speed" }) : null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, height: 90, marginTop: 18 }}>
      {Array.from({ length: n }, (_, i) => {
        const k = Math.abs(i - n / 2) * 2 / n; // 0 centre … 1 edge
        const a = bins ? Math.min(1, (bins[Math.floor(k * 12)] ?? 0) * 6) : 0;
        return <div key={i} style={{ width: v ? 9 : 8, height: 10 + 70 * a * on, borderRadius: 6, background: i % 5 === 0 ? MINT : "rgba(242,244,248,.8)" }} />;
      })}
    </div>
  );
}
